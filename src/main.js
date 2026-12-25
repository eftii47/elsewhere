import './style.css'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Ban,
  BookOpen,
  Check,
  Coffee,
  Flag,
  Globe2,
  Heart,
  MapPin,
  Mic,
  MessageCircle,
  Moon,
  Music2,
  Paperclip,
  Reply,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Waves,
  X,
  createElement,
} from 'lucide'
import { createLiveClient } from './live.js'

const app = document.querySelector('#app')
const maxAttachmentBytes = 5 * 1024 * 1024
const allowedAttachmentTypes = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/webm',
  'video/mp4', 'video/webm', 'video/quicktime',
  'application/pdf', 'text/plain',
])
const reactionChoices = ['👍', '❤️', '😂', '👀']
const topics = [
  { name: 'Music', icon: Music2 },
  { name: 'Books', icon: BookOpen },
  { name: 'Food', icon: Coffee },
  { name: 'The outdoors', icon: Waves },
  { name: 'Everyday life', icon: Heart },
]

const state = {
  view: 'home',
  theme: localStorage.getItem('elsewhere-theme') || 'light',
  region: 'anywhere',
  interests: new Set(),
  messages: [],
  roomId: null,
  connected: false,
  shouldJoinOnConnect: false,
  skipArmed: false,
  skipTimer: null,
  lastFocus: null,
  endingMessage: 'This conversation ended.',
  replyingTo: null,
  mediaRecorder: null,
  recordingInterval: null,
  recordingTimeout: null,
  discardRecording: false,
  swipeStart: null,
}
let live

function icon(Icon, size = 20, className = '') {
  return createElement(Icon, {
    class: `icon ${className}`.trim(),
    width: size,
    height: size,
    'aria-hidden': 'true',
    focusable: 'false',
  }).outerHTML
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character])
}

function announce(message) {
  const region = document.querySelector('#announcer')
  if (region) region.textContent = message
}

function renderShell() {
  document.body.dataset.theme = state.theme
  app.innerHTML = `
    <header class="topbar">
      <button class="brand" type="button" data-action="go-home" aria-label="Elsewhere home">
        <span class="brand-mark">${icon(MessageCircle, 21)}</span>
        <span>Elsewhere</span>
      </button>
      <nav class="main-nav" aria-label="Main navigation">
        <a href="#how" data-action="go-home-how">The idea</a>
        <a href="#safety" data-action="go-home-safety">Safety</a>
      </nav>
      <div class="topbar-tools">
        <span class="preview-label" id="connection-status" role="status"><span class="preview-dot"></span>Connecting to test server</span>
        <button class="theme-toggle icon-button" type="button" data-action="toggle-theme" aria-label="Switch to dark theme" title="Switch theme">
          ${icon(Moon, 19)}
        </button>
      </div>
    </header>
    <main id="main-content" tabindex="-1"></main>
    <div class="modal-layer" id="modal-layer" aria-live="polite"></div>
    <div class="sr-only" id="announcer" aria-live="polite" aria-atomic="true"></div>
  `
  renderView()
}

function renderHome() {
  const topicButtons = topics.map(({ name, icon: TopicIcon }) => `
    <button class="topic-chip ${state.interests.has(name) ? 'is-selected' : ''}" type="button" data-interest="${name}" aria-pressed="${state.interests.has(name)}">
      ${icon(TopicIcon, 16)}<span>${name}</span>
    </button>
  `).join('')

  return `
    <div class="home-view">
      <section class="hero" aria-labelledby="hero-title">
        <div class="hero-copy">
          <p class="eyebrow"><span class="eyebrow-line"></span> A little less scrolling</p>
          <h1 id="hero-title">Make room for a conversation you <em>didn’t plan.</em></h1>
          <p class="hero-description">One person at a time. No profiles to browse. Just a small hello, and see where it goes.</p>
          <div class="hero-actions">
            <button class="button button-primary" type="button" data-action="start">
              Start a conversation ${icon(ArrowUpRight, 19)}
            </button>
            <span class="action-note">Free · no account needed</span>
          </div>
          <p class="preview-disclaimer">Live test room. Anyone on this Wi-Fi with the link may be matched with you.</p>
          <div class="hero-facts" aria-label="Product basics">
            <span>${icon(ShieldCheck, 17)} Adults only</span>
            <span>${icon(MessageCircle, 17)} Text first</span>
            <span>${icon(X, 17)} Leave any time</span>
          </div>
        </div>
        <figure class="hero-photo">
          <img src="https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1400&q=85" alt="Friends sharing a relaxed conversation outdoors" width="1400" height="1700" fetchpriority="high">
          <figcaption>
            <span class="photo-caption-label">A note to begin with</span>
            <span class="photo-caption-copy">“What’s a small thing you’ve enjoyed lately?”</span>
            <span class="photo-caption-mark">${icon(ArrowRight, 18)}</span>
          </figcaption>
          <span class="photo-index">01 / 03</span>
        </figure>
      </section>

      <section class="preferences" aria-labelledby="preferences-title">
        <div class="preferences-heading">
          <div>
            <p class="eyebrow">Before you go</p>
            <h2 id="preferences-title">Set the mood, or leave it open.</h2>
          </div>
          <p>Match with another connected device. Shared interests are optional; “Same Wi-Fi” uses this test server’s local network.</p>
        </div>
        <div class="preference-grid">
          <fieldset class="preference-group">
            <legend>Who would you like to meet?</legend>
            <div class="segmented-control" role="group" aria-label="Choose a matching region">
              <button type="button" class="segment ${state.region === 'anywhere' ? 'is-active' : ''}" data-region="anywhere" aria-pressed="${state.region === 'anywhere'}">
                ${icon(Globe2, 17)} Anywhere
              </button>
              <button type="button" class="segment ${state.region === 'nearby' ? 'is-active' : ''}" data-region="nearby" aria-pressed="${state.region === 'nearby'}">
                ${icon(MapPin, 17)} Same Wi-Fi
              </button>
            </div>
          </fieldset>
          <fieldset class="preference-group topic-group">
            <legend>Anything you’re into? <span>Optional</span></legend>
            <div class="topic-list">${topicButtons}</div>
            <p class="preference-footnote" id="interest-count">${state.interests.size ? `${state.interests.size} topic${state.interests.size === 1 ? '' : 's'} selected` : 'Pick a few, or skip this part.'}</p>
          </fieldset>
        </div>
      </section>

      <section class="how-section" id="how" aria-labelledby="how-title">
        <div class="how-intro">
          <p class="eyebrow">A simpler way to meet</p>
          <h2 id="how-title">No feed. No performance. Just a person.</h2>
        </div>
        <div class="how-steps">
          <article class="how-step">
            <span class="step-number">01</span>
            <h3>Choose your corner</h3>
            <p>Go anywhere, stay nearby, or add a couple of shared interests.</p>
          </article>
          <article class="how-step">
            <span class="step-number">02</span>
            <h3>Start with a hello</h3>
            <p>Meet one person at a time. Skip the small talk when it feels right.</p>
          </article>
          <article class="how-step" id="safety">
            <span class="step-number">03</span>
            <h3>Keep it comfortable</h3>
            <p>Leave whenever you like. Report or block is always within reach.</p>
          </article>
        </div>
      </section>

      <footer class="site-footer">
        <span>Elsewhere <span class="footer-dot">·</span> A small hello goes a long way.</span>
        <span class="footer-note">Test build only. No moderation or report review. Don’t share sensitive information.</span>
      </footer>
    </div>
  `
}

function renderMatching() {
  return `
    <section class="matching-view" aria-labelledby="matching-title">
      <button class="back-link" type="button" data-action="cancel-matching">${icon(ArrowLeft, 17)} Back to preferences</button>
      <div class="matching-center">
        <div class="orbit-mark" aria-hidden="true"><span></span><span></span><span></span></div>
        <p class="eyebrow">Live test room</p>
        <h1 id="matching-title">Looking for another person.</h1>
        <p>Keep this page open. You’ll be paired when another device joins with compatible preferences.</p>
        <div class="matching-status" role="status"><span class="matching-spinner"></span><span id="matching-message">Connecting to the local chat server…</span></div>
        <button class="text-button" type="button" data-action="cancel-matching">Cancel</button>
      </div>
    </section>
  `
}

function formatBytes(bytes) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function renderAttachment(message) {
  const source = escapeHtml(message.dataUrl)
  const name = escapeHtml(message.name)
  if (message.mime.startsWith('image/')) {
    return `<a class="attachment-image" href="${source}" target="_blank" rel="noopener" aria-label="Open image ${name}"><img src="${source}" alt="${name}" loading="lazy"></a>`
  }
  if (message.mime.startsWith('audio/')) {
    return `<div class="attachment-audio"><span>${icon(Mic, 17)}</span><div><strong>${name}</strong><small>${formatBytes(message.size || 0)}</small></div><audio controls preload="none" src="${source}" aria-label="Play ${name}"></audio></div>`
  }
  if (message.mime.startsWith('video/')) {
    return `<video class="attachment-video" controls preload="metadata" playsinline aria-label="Play ${name}" src="${source}"></video><span class="attachment-name">${name} · ${formatBytes(message.size || 0)}</span>`
  }
  return `<a class="attachment-file" href="${source}" download="${name}">${icon(Paperclip, 17)}<span><strong>${name}</strong><small>${formatBytes(message.size || 0)} · Download</small></span></a>`
}

function renderReactions(message) {
  const reactions = Object.entries(message.reactions || {}).filter(([, value]) => value.you || value.guest)
  if (!reactions.length) return ''
  return `<span class="message-reactions">${reactions.map(([emoji, value]) => `
    <button class="reaction-count ${value.you ? 'is-mine' : ''}" type="button" data-action="react-message" data-message-id="${escapeHtml(message.id)}" data-reaction="${emoji}" aria-pressed="${Boolean(value.you)}" aria-label="${emoji} reaction, ${Number(value.you) + Number(value.guest)} total">
      <span>${emoji}</span><span>${Number(value.you) + Number(value.guest)}</span>
    </button>
  `).join('')}</span>`
}

function renderMessageActions(message) {
  const choices = ['👍', '❤️', '😂', '👀']
  return `<div class="message-tools">
    <button class="message-tool" type="button" data-action="reply-message" data-message-id="${escapeHtml(message.id)}" aria-label="Reply to message" title="Reply">${icon(Reply, 15)}<span>Reply</span></button>
    <span class="reaction-picker" aria-label="React to message">${choices.map((emoji) => `
      <button class="reaction-choice" type="button" data-action="react-message" data-message-id="${escapeHtml(message.id)}" data-reaction="${emoji}" aria-label="React with ${emoji}" title="React with ${emoji}">${emoji}</button>
    `).join('')}</span>
  </div>`
}

function renderChat() {
  const messageMarkup = state.messages.map((message) => `
    <div class="message-row ${message.from === 'you' ? 'from-you' : message.from === 'system' ? 'from-system' : 'from-guest'}" ${message.id ? `data-message-id="${escapeHtml(message.id)}"` : ''}>
      ${message.from === 'system'
        ? `<p class="system-message">${escapeHtml(message.text)}</p>`
        : `<div class="message-group">
            <div class="message-content ${message.type === 'attachment' ? 'has-attachment' : ''}">
              <div class="message-bubble" data-message-id="${escapeHtml(message.id)}">
                ${message.replyTo ? `<div class="reply-quote"><span>Replying to</span><p>${escapeHtml(message.replyTo.text)}</p></div>` : ''}
                ${message.type === 'attachment' ? renderAttachment(message) : `<p>${escapeHtml(message.text).replace(/\n/g, '<br>')}</p>`}
              </div>
              ${renderReactions(message)}
            </div>
            <div class="message-meta"><time>${message.time}</time>${message.status ? `<span class="delivery-status">${escapeHtml(message.status)}</span>` : ''}</div>
          </div>
          ${renderMessageActions(message)}`}
    </div>
  `).join('')
  const replyMarkup = state.replyingTo ? `
    <div class="reply-composer" id="reply-composer">
      <span class="reply-composer-mark">${icon(Reply, 16)}</span>
      <div><small>Replying to ${state.replyingTo.from === 'you' ? 'your message' : 'stranger'}</small><p>${escapeHtml(state.replyingTo.text)}</p></div>
      <button class="icon-button" type="button" data-action="clear-reply" aria-label="Cancel reply">${icon(X, 16)}</button>
    </div>
  ` : ''

  return `
    <section class="chat-view" aria-labelledby="chat-title">
      <div class="chat-topline">
        <button class="back-link" type="button" data-action="go-home">${icon(ArrowLeft, 17)} Leave conversation</button>
        <span class="chat-demo-pill"><span class="preview-dot"></span> Live · local network</span>
      </div>
      <div class="chat-layout">
        <aside class="chat-aside">
          <p class="eyebrow">A fresh start</p>
          <h1>Somewhere between hello and who knows.</h1>
          <div class="prompt-note">
            <span class="prompt-note-icon">${icon(Sparkles, 18)}</span>
            <p class="prompt-kicker">A question to borrow</p>
            <p class="prompt-question">What’s something you’ve been curious about lately?</p>
            <button class="prompt-use" type="button" data-suggestion="What’s something you’ve been curious about lately?">Use this opener ${icon(ArrowRight, 16)}</button>
          </div>
          <p class="aside-safety">${icon(ShieldCheck, 18)} Don’t share contact details. You can end this conversation at any time.</p>
        </aside>
        <section class="chat-panel" aria-label="Live conversation">
          <header class="chat-header">
            <div class="guest-identity">
              <div class="guest-avatar" aria-hidden="true">?</div>
              <div><h2 id="chat-title">Stranger</h2><p>${icon(Globe2, 14)} No profile · live match</p></div>
            </div>
            <div class="chat-actions">
              <button class="quiet-action" type="button" data-action="report">${icon(Flag, 17)} <span>Report</span></button>
              <button class="quiet-action danger-action" type="button" data-action="block">${icon(Ban, 17)} <span>Block</span></button>
              <button class="end-button" type="button" data-action="end">End</button>
            </div>
          </header>
          <div class="chat-transcript" id="chat-transcript" role="log" aria-label="Conversation messages" aria-live="polite" aria-relevant="additions text">
            <div class="conversation-date"><span>Today</span></div>
            ${messageMarkup}
          </div>
          <form class="composer" id="message-form">
            ${replyMarkup}
            <div class="composer-controls">
              <div class="composer-tools">
                <button class="skip-button ${state.skipArmed ? 'is-armed' : ''}" type="button" data-action="skip" aria-pressed="${state.skipArmed}" aria-label="${state.skipArmed ? 'Confirm skip by tapping again' : 'Skip this person'}" title="Tap once to arm, then tap again to skip"><span class="skip-symbol">${icon(ArrowRight, 17)}</span><span class="skip-label">${state.skipArmed ? 'Tap again' : 'Skip'}</span></button>
                <button class="composer-tool" type="button" data-action="attach-file" aria-label="Attach image, audio, video, PDF, or text file" title="Attach media or file">${icon(Paperclip, 19)}</button>
                <button class="composer-tool voice-tool" type="button" data-action="voice-note" aria-label="Record voice note" title="Record voice note">${icon(Mic, 19)}</button>
                <input id="attachment-input" class="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/gif,audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm,video/mp4,video/webm,video/quicktime,application/pdf,text/plain">
              </div>
              <label class="sr-only" for="message-input">Write a message</label>
              <input id="message-input" name="message" maxlength="500" autocomplete="off" placeholder="Write something kind…" aria-describedby="composer-note">
              <button class="send-button" type="submit" aria-label="Send message">${icon(Send, 19)}</button>
            </div>
            <div class="recording-status" id="recording-status" hidden role="status"><span class="recording-dot"></span><span>Recording</span><time>00:00</time><span>Tap mic to send</span></div>
          </form>
          <p class="composer-note" id="composer-note">Not end-to-end encrypted. Media is relayed live and not saved. Max attachment: 5 MB.</p>
        </section>
      </div>
    </section>
  `
}

function renderEnded() {
  return `
    <section class="ended-view" aria-labelledby="ended-title">
      <div class="ended-icon">${icon(Check, 24)}</div>
      <p class="eyebrow">Conversation closed</p>
      <h1 id="ended-title">That’s a wrap.</h1>
      <p>${escapeHtml(state.endingMessage)} This test server does not save chat history or review reports.</p>
      <div class="ended-actions">
        <button class="button button-primary" type="button" data-action="start">Find another person ${icon(ArrowRight, 18)}</button>
        <button class="text-button" type="button" data-action="go-home">Back to the beginning</button>
      </div>
    </section>
  `
}

function renderView() {
  const main = document.querySelector('#main-content')
  main.innerHTML = state.view === 'home'
    ? renderHome()
    : state.view === 'matching'
      ? renderMatching()
      : state.view === 'chat'
        ? renderChat()
        : renderEnded()

  if (state.view === 'chat') {
    const transcript = document.querySelector('#chat-transcript')
    transcript.scrollTop = transcript.scrollHeight
    const input = document.querySelector('#message-input')
    input.addEventListener('keydown', handleComposerKeydown)
    input.focus()
  } else if (state.view === 'matching') {
    document.querySelector('[data-action="cancel-matching"]').focus()
  } else {
    main.focus({ preventScroll: true })
  }
}

function openDialog(kind) {
  const layer = document.querySelector('#modal-layer')
  state.lastFocus = document.activeElement
  layer.innerHTML = kind === 'rules' ? rulesDialog() : kind === 'report' ? reportDialog() : kind === 'block' ? blockDialog() : endDialog()
  layer.classList.add('is-open')
  document.body.classList.add('dialog-open')
  layer.querySelector('button, input, textarea')?.focus()
}

function closeDialog() {
  const layer = document.querySelector('#modal-layer')
  layer.classList.remove('is-open')
  layer.innerHTML = ''
  document.body.classList.remove('dialog-open')
  state.lastFocus?.focus?.()
}

function rulesDialog() {
  return `
    <div class="dialog-backdrop" data-action="close-dialog">
      <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" aria-describedby="dialog-description">
        <button class="dialog-close icon-button" type="button" data-action="close-dialog" aria-label="Close">${icon(X, 19)}</button>
        <p class="eyebrow">Before we begin</p>
        <h2 id="dialog-title">A few things worth keeping in mind.</h2>
        <p id="dialog-description" class="dialog-intro">This is a live test room for people you trust. Messages pass through this computer over Wi-Fi, are not end-to-end encrypted, and are not saved.</p>
        <ul class="rule-list">
          <li>${icon(Check, 16)} You must be 18 or older.</li>
          <li>${icon(Check, 16)} Only connect with people you trust on this local network.</li>
          <li>${icon(Check, 16)} Do not share passwords, contact details, or sensitive information.</li>
          <li>${icon(Check, 16)} Reports are not saved or reviewed; leave if anything feels wrong.</li>
        </ul>
        <label class="age-check"><input id="age-confirm" type="checkbox"><span>I’m 18 or older and agree to keep it respectful.</span></label>
        <p class="dialog-error" id="dialog-error" aria-live="polite"></p>
        <button class="button button-primary dialog-primary" type="button" data-action="confirm-age">Continue to matching ${icon(ArrowRight, 18)}</button>
        <button class="dialog-secondary" type="button" data-action="close-dialog">Not now</button>
      </section>
    </div>
  `
}

function reportDialog() {
  const reasons = [
    ['spam', 'Spam or promotion'],
    ['harassment', 'Harassment or hateful language'],
    ['unsafe', 'Something unsafe'],
    ['other', 'Something else'],
  ]
  return `
    <div class="dialog-backdrop" data-action="close-dialog">
      <form class="dialog" id="report-form" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <button class="dialog-close icon-button" type="button" data-action="close-dialog" aria-label="Close">${icon(X, 19)}</button>
        <p class="eyebrow">Help us understand</p>
        <h2 id="dialog-title">What’s the concern?</h2>
        <p class="dialog-intro">Choosing a reason ends the conversation. This test server does not save reports or send them for review.</p>
        <fieldset class="report-options"><legend class="sr-only">Report reason</legend>
          ${reasons.map(([value, label]) => `<label class="report-option"><input type="radio" name="reason" value="${value}"><span>${label}</span></label>`).join('')}
        </fieldset>
        <p class="dialog-error" id="dialog-error" aria-live="polite"></p>
        <button class="button button-primary dialog-primary" type="submit">Report and leave ${icon(ArrowRight, 18)}</button>
        <button class="dialog-secondary" type="button" data-action="close-dialog">Cancel</button>
      </form>
    </div>
  `
}

function blockDialog() {
  return `
    <div class="dialog-backdrop" data-action="close-dialog">
      <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <button class="dialog-close icon-button" type="button" data-action="close-dialog" aria-label="Close">${icon(X, 19)}</button>
        <p class="eyebrow">You’re in control</p>
        <h2 id="dialog-title">Block this person?</h2>
        <p class="dialog-intro">This ends the current chat. The LAN test has no accounts or persistent block list, so it cannot prevent a future match.</p>
        <button class="button button-danger dialog-primary" type="button" data-action="confirm-block">Block and leave ${icon(Ban, 18)}</button>
        <button class="dialog-secondary" type="button" data-action="close-dialog">Keep chatting</button>
      </section>
    </div>
  `
}

function endDialog() {
  return `
    <div class="dialog-backdrop" data-action="close-dialog">
      <section class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <button class="dialog-close icon-button" type="button" data-action="close-dialog" aria-label="Close">${icon(X, 19)}</button>
        <p class="eyebrow">No explanation needed</p>
        <h2 id="dialog-title">End this conversation?</h2>
        <p class="dialog-intro">You can leave whenever you like. The other device will be told the chat ended.</p>
        <button class="button button-primary dialog-primary" type="button" data-action="confirm-end">End conversation ${icon(ArrowRight, 18)}</button>
        <button class="dialog-secondary" type="button" data-action="close-dialog">Stay a little longer</button>
      </section>
    </div>
  `
}

function matchingPreferences() {
  return { region: state.region, interests: [...state.interests] }
}

function updateMatchingStatus(message) {
  const status = document.querySelector('#matching-message')
  if (status) status.textContent = message
}

function beginMatching() {
  state.view = 'matching'
  state.roomId = null
  state.messages = []
  state.shouldJoinOnConnect = true
  renderView()
  announce('Looking for another person on the live test server.')
  if (live.connected) live.join(matchingPreferences())
  else {
    updateMatchingStatus('Connecting to the local chat server…')
    live.connect()
  }
}

function findNextMatch() {
  resetSkipConfirmation()
  stopVoiceRecording(true)
  state.view = 'matching'
  state.roomId = null
  state.messages = []
  state.shouldJoinOnConnect = true
  renderView()
  announce('Looking for another person.')
  if (live.connected) live.next(matchingPreferences())
  else updateMatchingStatus('Connection lost. Reconnecting before matching…')
}

function handleMatchFound(match) {
  resetSkipConfirmation()
  state.roomId = match.roomId
  state.shouldJoinOnConnect = false
  state.messages = []
  if (match.sharedInterests?.length) {
    state.messages.push({ from: 'system', text: `You both picked: ${match.sharedInterests.join(', ')}.` })
  }
  state.view = 'chat'
  renderView()
  announce('You are connected to another person.')
}

function handleIncomingMessage(message) {
  if (state.view !== 'chat' || message.roomId !== state.roomId) return
  state.messages.push({ ...message, from: 'guest', time: timeNow(message.sentAt), reactions: {} })
  renderView()
  announce('New message received.')
}

function handleIncomingReaction(reaction) {
  if (reaction.roomId !== state.roomId) return
  applyReaction(reaction.messageId, reaction.emoji, 'guest', reaction.active)
  if (state.view === 'chat') renderView()
}

function timeNow(timestamp = Date.now()) {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(timestamp))
}

function endConversation(message) {
  resetSkipConfirmation()
  stopVoiceRecording(true)
  state.roomId = null
  state.shouldJoinOnConnect = false
  state.endingMessage = message
  state.view = 'ended'
  renderView()
  announce('Conversation ended.')
}

function stopVoiceRecording(discard = false) {
  if (state.mediaRecorder?.state !== 'recording') return
  state.discardRecording = discard
  state.mediaRecorder.stop()
}

function resetSkipConfirmation() {
  window.clearTimeout(state.skipTimer)
  state.skipTimer = null
  state.skipArmed = false
  const button = document.querySelector('.skip-button')
  if (!button) return
  button.classList.remove('is-armed')
  button.setAttribute('aria-pressed', 'false')
  button.setAttribute('aria-label', 'Skip this person')
  const label = button.querySelector('.skip-label')
  if (label) label.textContent = 'Skip'
}

function handleSkip() {
  if (state.skipArmed) {
    findNextMatch()
    return
  }
  state.skipArmed = true
  const button = document.querySelector('.skip-button')
  if (button) {
    button.classList.add('is-armed')
    button.setAttribute('aria-pressed', 'true')
    button.setAttribute('aria-label', 'Confirm skip by tapping again within three seconds')
    const label = button.querySelector('.skip-label')
    if (label) label.textContent = 'Tap again'
  }
  announce('Skip is armed. Tap again within three seconds to move to another person.')
  state.skipTimer = window.setTimeout(resetSkipConfirmation, 3000)
}

function containsContactDetails(message) {
  return /(https?:\/\/|www\.)\S+|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|(?:\+?\d[\d ()-]{7,}\d)/i.test(message)
}

function createMessageId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function currentReply() {
  return state.replyingTo ? { id: state.replyingTo.id, text: state.replyingTo.text } : null
}

function sendLiveMessage(payload) {
  if (!live.connected || !state.roomId) {
    announce('You are not connected to a chat. Reconnect or find another person.')
    return false
  }

  const outgoing = { ...payload, from: 'you', time: timeNow(), reactions: {}, status: 'Sending…' }
  state.messages.push(outgoing)
  state.replyingTo = null
  renderView()
  live.send(payload, (result) => {
    outgoing.status = result?.ok ? '' : 'Not sent'
    if (!result?.ok) announce(result?.reason === 'contact-details'
      ? 'The server blocked contact details.'
      : 'Message not sent. Check the connection and try again.')
    if (state.view === 'chat') renderView()
  })
  return true
}

function sendMessage(event) {
  event.preventDefault()
  const input = document.querySelector('#message-input')
  const text = input.value.trim()
  if (!text) return

  if (containsContactDetails(text)) {
    announce('Contact details are blocked in this test room. Remove the number, link, or email and try again.')
    input.setCustomValidity('Contact details are blocked in this test room. Remove the number, link, or email.')
    input.reportValidity()
    input.setCustomValidity('')
    return
  }

  sendLiveMessage({ id: createMessageId(), type: 'text', text, replyTo: currentReply() })
}

function handleComposerKeydown(event) {
  if (event.key !== 'Enter' || event.shiftKey) return
  event.preventDefault()
  event.currentTarget.form?.requestSubmit()
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('Could not read this file.'))
    reader.readAsDataURL(file)
  })
}

async function sendAttachment(file) {
  if (!file || !allowedAttachmentTypes.has(file.type)) {
    announce('Choose an image, audio, video, PDF, or plain text file.')
    return
  }
  if (file.size > maxAttachmentBytes) {
    announce('Files must be 5 MB or smaller.')
    return
  }
  try {
    const dataUrl = await readFileAsDataUrl(file)
    sendLiveMessage({
      id: createMessageId(),
      type: 'attachment',
      name: file.name,
      mime: file.type,
      size: file.size,
      dataUrl,
      replyTo: currentReply(),
    })
  } catch (error) {
    announce(error.message || 'Could not read this file.')
  }
}

function updateVoiceControls(isRecording) {
  const button = document.querySelector('[data-action="voice-note"]')
  const status = document.querySelector('#recording-status')
  if (!button || !status) return
  button.classList.toggle('is-recording', isRecording)
  button.setAttribute('aria-label', isRecording ? 'Stop and send voice note' : 'Record voice note')
  button.title = isRecording ? 'Stop and send voice note' : 'Record voice note'
  button.innerHTML = icon(isRecording ? X : Mic, 19)
  status.hidden = !isRecording
}

async function toggleVoiceNote() {
  if (state.mediaRecorder?.state === 'recording') {
    state.mediaRecorder.stop()
    return
  }
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    announce('Voice recording requires HTTPS. On a local HTTP address, attach an existing audio file instead.')
    return
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
      .find((type) => MediaRecorder.isTypeSupported(type))
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
    const chunks = []
    state.mediaRecorder = recorder
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data.size) chunks.push(event.data)
    })
    recorder.addEventListener('stop', () => {
      window.clearInterval(state.recordingInterval)
      window.clearTimeout(state.recordingTimeout)
      stream.getTracks().forEach((track) => track.stop())
      state.mediaRecorder = null
      updateVoiceControls(false)
        const recordedType = (recorder.mimeType || 'audio/webm').split(';')[0]
        const blob = new Blob(chunks, { type: recordedType })
      if (!blob.size) {
        announce('No audio was recorded.')
        return
      }
        const discard = state.discardRecording
        state.discardRecording = false
        if (discard) return
        const extension = recordedType.includes('mp4') ? 'm4a' : recordedType.includes('ogg') ? 'ogg' : 'webm'
        void sendAttachment(new File([blob], `voice-note.${extension}`, { type: recordedType }))
    }, { once: true })
    recorder.start()
    updateVoiceControls(true)
    const startedAt = Date.now()
    state.recordingInterval = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000)
      const time = document.querySelector('#recording-status time')
      if (time) time.textContent = `00:${String(elapsed).padStart(2, '0')}`
    }, 500)
    state.recordingTimeout = window.setTimeout(() => {
      announce('Voice note reached the 45 second limit.')
      state.mediaRecorder?.stop()
    }, 45000)
  } catch {
    announce('Microphone access was not granted. You can attach an audio file instead.')
  }
}

function setReplyTarget(messageId) {
  if (state.mediaRecorder?.state === 'recording') {
    announce('Finish or discard the voice note before replying.')
    return
  }
  const message = state.messages.find((item) => item.id === messageId)
  if (!message) return
  const text = message.type === 'attachment'
    ? `${message.mime.startsWith('image/') ? 'Image' : message.mime.startsWith('audio/') ? 'Audio' : message.mime.startsWith('video/') ? 'Video' : 'File'}: ${message.name}`
    : message.text
  state.replyingTo = { id: message.id, text: text.slice(0, 180), from: message.from }
  renderView()
}

function applyReaction(messageId, emoji, actor, active) {
  const message = state.messages.find((item) => item.id === messageId)
  if (!message) return
  message.reactions ||= {}
  message.reactions[emoji] ||= { you: false, guest: false }
  message.reactions[emoji][actor] = active
  if (!message.reactions[emoji].you && !message.reactions[emoji].guest) delete message.reactions[emoji]
}

function toggleReaction(messageId, emoji) {
  const message = state.messages.find((item) => item.id === messageId)
  if (!message || !state.roomId || !live.connected) return
  const active = !message.reactions?.[emoji]?.you
  applyReaction(messageId, emoji, 'you', active)
  live.react({ messageId, emoji, active })
  renderView()
}

function updatePreferenceSelection(target, attribute, value) {
  document.querySelectorAll(`[${attribute}]`).forEach((button) => {
    const selected = button.getAttribute(attribute) === value
    button.classList.toggle('is-active', attribute === 'data-region' && selected)
    button.classList.toggle('is-selected', attribute === 'data-interest' && state.interests.has(button.getAttribute(attribute)))
    button.setAttribute('aria-pressed', String(attribute === 'data-region' ? selected : state.interests.has(button.getAttribute(attribute))))
  })
  if (attribute === 'data-interest') {
    const count = state.interests.size
    document.querySelector('#interest-count').textContent = count ? `${count} topic${count === 1 ? '' : 's'} selected` : 'Pick a few, or skip this part.'
  }
}

function handleClick(event) {
  const interestButton = event.target.closest('[data-interest]')
  if (interestButton) {
    const name = interestButton.dataset.interest
    if (state.interests.has(name)) state.interests.delete(name)
    else state.interests.add(name)
    updatePreferenceSelection(interestButton, 'data-interest', name)
    return
  }

  const regionButton = event.target.closest('[data-region]')
  if (regionButton) {
    state.region = regionButton.dataset.region
    updatePreferenceSelection(regionButton, 'data-region', state.region)
    return
  }

  const suggestion = event.target.closest('[data-suggestion]')
  if (suggestion) {
    const input = document.querySelector('#message-input')
    input.value = suggestion.dataset.suggestion
    input.focus()
    return
  }

  const messageBubble = event.target.closest('.message-bubble')
  if (messageBubble && !event.target.closest('[data-action], a, audio, video')) {
    if (event.detail > 1) toggleReaction(messageBubble.dataset.messageId, '❤️')
    else messageBubble.closest('.message-row').classList.toggle('is-tools-open')
    return
  }

  const actionButton = event.target.closest('[data-action]')
  if (!actionButton) return
  const action = actionButton.dataset.action

  if (action === 'start') openDialog('rules')
  if (action === 'close-dialog') {
    if (actionButton.classList.contains('dialog-backdrop') && event.target !== actionButton) return
    closeDialog()
  }
  if (action === 'confirm-age') {
    if (!document.querySelector('#age-confirm')?.checked) {
      document.querySelector('#dialog-error').textContent = 'Please confirm you are 18 or older to continue.'
      return
    }
    closeDialog()
    beginMatching()
  }
  if (action === 'toggle-theme') {
    state.theme = state.theme === 'light' ? 'dark' : 'light'
    localStorage.setItem('elsewhere-theme', state.theme)
    document.body.dataset.theme = state.theme
    actionButton.setAttribute('aria-label', `Switch to ${state.theme === 'light' ? 'dark' : 'light'} theme`)
    actionButton.innerHTML = icon(state.theme === 'light' ? Moon : Sun, 19)
  }
  if (action === 'cancel-matching') {
    state.shouldJoinOnConnect = false
    live.cancel()
    state.view = 'home'
    renderView()
    announce('Returned to preferences.')
  }
  if (action === 'go-home') {
    if (state.view === 'matching') live.cancel()
    if (state.view === 'chat') live.leave()
    state.shouldJoinOnConnect = false
    resetSkipConfirmation()
    stopVoiceRecording(true)
    state.roomId = null
    state.view = 'home'
    renderView()
  }
  if (action === 'go-home-how' || action === 'go-home-safety') {
    event.preventDefault()
    state.view = 'home'
    renderView()
    window.setTimeout(() => document.querySelector(action === 'go-home-how' ? '#how' : '#safety')?.scrollIntoView({ behavior: 'smooth' }), 0)
  }
  if (action === 'attach-file') document.querySelector('#attachment-input')?.click()
  if (action === 'voice-note') void toggleVoiceNote()
  if (action === 'reply-message') setReplyTarget(actionButton.dataset.messageId)
  if (action === 'clear-reply') {
    state.replyingTo = null
    renderView()
  }
  if (action === 'react-message') toggleReaction(actionButton.dataset.messageId, actionButton.dataset.reaction)
  if (action === 'skip') handleSkip()
  if (action === 'end') openDialog('end')
  if (action === 'confirm-end') {
    closeDialog()
    live.end()
    endConversation('You ended the conversation.')
  }
  if (action === 'report') openDialog('report')
  if (action === 'block') openDialog('block')
  if (action === 'confirm-block') {
    closeDialog()
    live.block()
    endConversation('You blocked this person for the current test session.')
  }
}

app.addEventListener('click', handleClick)
app.addEventListener('change', (event) => {
  if (event.target.id !== 'attachment-input') return
  const file = event.target.files?.[0]
  event.target.value = ''
  if (file) void sendAttachment(file)
})
app.addEventListener('pointerdown', (event) => {
  if (event.pointerType !== 'touch') return
  const bubble = event.target.closest('.message-bubble')
  if (!bubble || event.target.closest('button, a, audio, video')) return
  state.swipeStart = { id: bubble.dataset.messageId, x: event.clientX, y: event.clientY }
})
app.addEventListener('pointerup', (event) => {
  const start = state.swipeStart
  state.swipeStart = null
  if (!start) return
  const deltaX = event.clientX - start.x
  const deltaY = event.clientY - start.y
  if (deltaX > 58 && Math.abs(deltaY) < 38) setReplyTarget(start.id)
})
app.addEventListener('pointercancel', () => { state.swipeStart = null })
app.addEventListener('submit', (event) => {
  if (event.target.id === 'message-form') sendMessage(event)
  if (event.target.id === 'report-form') {
    event.preventDefault()
    const choice = new FormData(event.target).get('reason')
    if (!choice) {
      document.querySelector('#dialog-error').textContent = 'Choose a reason before ending this conversation.'
      return
    }
    closeDialog()
    live.report(choice)
    endConversation('You reported this conversation. The test server does not save or review reports.')
  }
})

document.addEventListener('keydown', (event) => {
  const layer = document.querySelector('#modal-layer')
  if (!layer.classList.contains('is-open')) return
  if (event.key === 'Escape') {
    closeDialog()
    return
  }
  if (event.key !== 'Tab') return
  const focusable = [...layer.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled])')]
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
})

function setConnectionStatus(connected) {
  const status = document.querySelector('#connection-status')
  if (!status) return
  status.classList.toggle('is-offline', !connected)
  status.innerHTML = `<span class="preview-dot"></span>${connected ? 'Live server ready' : 'Server offline'}`
}

live = createLiveClient({
  onConnection(connected) {
    state.connected = connected
    setConnectionStatus(connected)
    if (connected && state.view === 'matching' && state.shouldJoinOnConnect) {
      live.join(matchingPreferences())
    } else if (!connected && state.view === 'matching') {
      updateMatchingStatus('Connection lost. Reconnecting…')
    } else if (!connected && state.view === 'chat') {
      endConversation('The connection was lost.')
    }
  },
  onQueueStatus(status) {
    if (state.view === 'matching' && status.status === 'waiting') {
      updateMatchingStatus('Waiting for another person to join…')
    }
  },
  onMatch: handleMatchFound,
  onMessage: handleIncomingMessage,
  onReaction: handleIncomingReaction,
  onMatchEnded(result) {
    if (state.view === 'chat') endConversation(result.message || 'The other person ended the conversation.')
  },
})

renderShell()
setConnectionStatus(live.connected)
