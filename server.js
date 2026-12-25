import os from 'node:os'
import { createServer } from 'node:http'
import { Server } from 'socket.io'

const port = Number(process.env.CHAT_PORT || 3001)
const waiting = new Set()
const rooms = new Map()
const server = createServer((request, response) => {
  if (request.url === '/health') {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ status: 'ready', waiting: waiting.size }))
    return
  }
  response.writeHead(404)
  response.end()
})

const io = new Server(server, {
  cors: {
    origin: true,
    methods: ['GET', 'POST'],
  },
  maxHttpBufferSize: 8 * 1024 * 1024,
  pingInterval: 20000,
  pingTimeout: 10000,
})

const allowedInterests = new Set(['Music', 'Books', 'Food', 'The outdoors', 'Everyday life'])
const allowedReportReasons = new Set(['spam', 'harassment', 'unsafe', 'other'])
const allowedAttachmentTypes = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/webm',
  'video/mp4', 'video/webm', 'video/quicktime',
  'application/pdf', 'text/plain',
])
const allowedReactions = new Set(['👍', '❤️', '😂', '👀'])
const maxAttachmentBytes = 5 * 1024 * 1024

function networkKey(socket) {
  const forwardedAddress = socket.handshake.headers['x-forwarded-for']?.split(',')[0]?.trim()
  const address = (forwardedAddress || socket.handshake.address || '').replace(/^::ffff:/, '')
  const ipv4Parts = address.split('.')
  if (ipv4Parts.length === 4) return ipv4Parts.slice(0, 3).join('.')
  return address.split(':').slice(0, 4).join(':')
}

function cleanPreferences(value = {}) {
  const interests = Array.isArray(value.interests)
    ? [...new Set(value.interests.filter((interest) => allowedInterests.has(interest)))].slice(0, 5)
    : []
  return {
    interests,
    region: value.region === 'nearby' ? 'nearby' : 'anywhere',
  }
}

function canMatch(first, second) {
  const firstPreferences = first.data.preferences
  const secondPreferences = second.data.preferences

  // Only check network when region is 'nearby' (Same Wi-Fi)
  // When region is 'anywhere', skip network check for global matching
  if (firstPreferences.region === 'nearby' || secondPreferences.region === 'nearby') {
    if (first.data.network !== second.data.network) return false
  }

  if (firstPreferences.interests.length && secondPreferences.interests.length) {
    return firstPreferences.interests.some((interest) => secondPreferences.interests.includes(interest))
  }
  return true
}

function removeFromQueue(socket) {
  waiting.delete(socket.id)
  socket.data.waiting = false
}

function endMatch(socket, message = 'The other person ended the conversation.') {
  const roomId = socket.data.roomId
  if (!roomId) return

  const members = rooms.get(roomId) || new Set()
  for (const memberId of members) {
    const member = io.sockets.sockets.get(memberId)
    if (!member) continue
    member.leave(roomId)
    member.data.roomId = null
    if (memberId !== socket.id) member.emit('match-ended', { message })
  }
  rooms.delete(roomId)
}

function enqueue(socket, rawPreferences = {}) {
  removeFromQueue(socket)
  if (socket.data.roomId) endMatch(socket)
  socket.data.preferences = cleanPreferences(rawPreferences)

  for (const waitingId of waiting) {
    const other = io.sockets.sockets.get(waitingId)
    if (!other) {
      waiting.delete(waitingId)
      continue
    }
    if (!canMatch(socket, other)) continue

    removeFromQueue(other)
    const roomId = crypto.randomUUID()
    const members = new Set([socket.id, other.id])
    rooms.set(roomId, members)
    socket.data.roomId = roomId
    other.data.roomId = roomId
    socket.join(roomId)
    other.join(roomId)
    const sharedInterests = socket.data.preferences.interests.filter((interest) => other.data.preferences.interests.includes(interest))
    const match = { roomId, sharedInterests }
    socket.emit('match-found', match)
    other.emit('match-found', match)
    return
  }

  socket.data.waiting = true
  waiting.add(socket.id)
  socket.emit('queue-status', { status: 'waiting' })
}

function hasContactDetails(text) {
  return /(https?:\/\/|www\.)\S+|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|(?:\+?\d[\d ()-]{7,}\d)/i.test(text)
}

function cleanReply(value) {
  if (!value || typeof value.id !== 'string' || typeof value.text !== 'string') return null
  return { id: value.id.slice(0, 80), text: value.text.slice(0, 180) }
}

function validateMessage(value) {
  if (!value || typeof value !== 'object' || typeof value.id !== 'string' || !/^[\w-]{1,80}$/.test(value.id)) return null
  const replyTo = cleanReply(value.replyTo)

  if (value.type === 'text') {
    const text = typeof value.text === 'string' ? value.text.trim() : ''
    if (!text || text.length > 500) return null
    if (hasContactDetails(text)) return { error: 'contact-details' }
    return { id: value.id, type: 'text', text, replyTo }
  }

  if (value.type !== 'attachment' || !allowedAttachmentTypes.has(value.mime) || typeof value.dataUrl !== 'string') return null
  const prefix = `data:${value.mime};base64,`
  if (!value.dataUrl.startsWith(prefix)) return null
  const encoded = value.dataUrl.slice(prefix.length)
  if (!encoded || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) return null
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0
  const byteLength = Math.floor(encoded.length * 3 / 4) - padding
  if (byteLength > maxAttachmentBytes) return null

  const name = typeof value.name === 'string' ? value.name : 'attachment'
  const safeName = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 80) || 'attachment'
  return { id: value.id, type: 'attachment', mime: value.mime, name: safeName, size: byteLength, dataUrl: value.dataUrl, replyTo }
}

io.on('connection', (socket) => {
  socket.data.network = networkKey(socket)
  socket.data.sentAt = []
  socket.emit('server-ready')

  socket.on('join-queue', (preferences) => enqueue(socket, preferences))
  socket.on('next-match', (preferences) => enqueue(socket, preferences))
  socket.on('cancel-queue', () => removeFromQueue(socket))
  socket.on('leave-match', () => endMatch(socket))
  socket.on('end-match', () => endMatch(socket))
  socket.on('block-match', () => endMatch(socket, 'The other person ended the conversation.'))
  socket.on('report-match', (reason) => {
    if (!allowedReportReasons.has(reason)) return
    socket.emit('report-recorded')
    endMatch(socket, 'The other person ended the conversation.')
  })

  socket.on('chat-message', (rawMessage, acknowledge = () => {}) => {
    const respond = typeof acknowledge === 'function' ? acknowledge : () => {}
    if (!socket.data.roomId) return respond({ ok: false, reason: 'not-matched' })
    const validated = validateMessage(rawMessage)
    if (!validated) return respond({ ok: false, reason: 'invalid-message' })
    if (validated.error) return respond({ ok: false, reason: validated.error })

    const now = Date.now()
    socket.data.sentAt = socket.data.sentAt.filter((time) => now - time < 5000)
    if (socket.data.sentAt.length >= 12) return respond({ ok: false, reason: 'rate-limit' })
    socket.data.sentAt.push(now)

    const roomId = socket.data.roomId
    const members = rooms.get(roomId)
    if (!members || members.size !== 2) return respond({ ok: false, reason: 'match-ended' })

    const message = { ...validated, roomId, sentAt: now }
    for (const memberId of members) {
      if (memberId !== socket.id) io.sockets.sockets.get(memberId)?.emit('message-received', message)
    }
    respond({ ok: true })
  })

  socket.on('message-reaction', (reaction = {}) => {
    if (!socket.data.roomId || typeof reaction.messageId !== 'string' || reaction.messageId.length > 80) return
    if (!allowedReactions.has(reaction.emoji) || typeof reaction.active !== 'boolean') return
    const members = rooms.get(socket.data.roomId)
    if (!members) return
    for (const memberId of members) {
      if (memberId !== socket.id) io.sockets.sockets.get(memberId)?.emit('message-reaction', {
        roomId: socket.data.roomId,
        messageId: reaction.messageId,
        emoji: reaction.emoji,
        active: reaction.active,
      })
    }
  })

  socket.on('disconnect', () => {
    removeFromQueue(socket)
    endMatch(socket, 'The other person disconnected.')
  })
})

server.listen(port, '127.0.0.1', () => {
  console.log(`Live chat relay listening on port ${port}.`)
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.family === 'IPv4' && !address.internal) {
        console.log(`Open the app from another device at http://${address.address}:5173`)
      }
    }
  }
  console.log('For trusted local-network testing only. Messages are not stored or moderated.')
})