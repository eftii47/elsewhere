import { io } from 'socket.io-client'

export function createLiveClient(handlers) {
  const socket = io({
    autoConnect: true,
    reconnection: true,
    timeout: 5000,
    path: '/socket.io',
  })

  socket.on('connect', () => handlers.onConnection(true))
  socket.on('disconnect', () => handlers.onConnection(false))
  socket.on('connect_error', () => handlers.onConnection(false))
  socket.on('queue-status', (status) => handlers.onQueueStatus(status))
  socket.on('match-found', (match) => handlers.onMatch(match))
  socket.on('message-received', (message) => handlers.onMessage(message))
  socket.on('message-reaction', (reaction) => handlers.onReaction(reaction))
  socket.on('match-ended', (result) => handlers.onMatchEnded(result))

  return {
    get connected() {
      return socket.connected
    },
    connect() {
      if (!socket.connected) socket.connect()
    },
    join(preferences) {
      socket.emit('join-queue', preferences)
    },
    next(preferences) {
      socket.emit('next-match', preferences)
    },
    cancel() {
      socket.emit('cancel-queue')
    },
    leave() {
      socket.emit('leave-match')
    },
    end() {
      socket.emit('end-match')
    },
    block() {
      socket.emit('block-match')
    },
    report(reason) {
      socket.emit('report-match', reason)
    },
    send(text, acknowledge) {
      socket.emit('chat-message', text, acknowledge)
    },
    react(reaction) {
      socket.emit('message-reaction', reaction)
    },
  }
}