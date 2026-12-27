import type { Notice } from './protocol.ts'

const failures = {
  missing: 'Room not found. Check the code or ask for a new invite.',
  full: 'Both places are taken. Ask your friend to create a new room.',
  expired: 'This room has expired. Create a new one to play again.',
  left: 'Your friend left the duel.',
  timeout: 'Your friend lost connection. Start a new duel to play again.',
  invalid: 'Check the eight characters in the invite.',
  busy: 'The duel server is busy. Try again shortly.',
}

/** Own the socket and timers together. A cancelled attempt cannot mutate the
 * next lobby. The seat credential only lives here, never in the invite. */
export class Connection {
  private socket?: WebSocket
  private retry?: number
  private heartbeat?: number
  private token?: string
  private code: string
  private attempts = 0
  private opened = 0
  private lastPacket = 0

  constructor(code: string, private notice: (m: Notice) => void,
    private status: (message: string) => void, private failed: (message: string) => void) {
    this.code = code
  }

  connect() {
    const url = new URL('/api/duel', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    this.opened = this.lastPacket = performance.now()
    const socket = this.socket = new WebSocket(url)
    socket.onopen = () => {
      if (socket !== this.socket) return
      this.send(this.code ? { type: 'join', code: this.code, token: this.token } : { type: 'host' })
    }
    this.heartbeat = window.setInterval(() => {
      if (socket !== this.socket) return
      const stamp = performance.now()
      if (stamp - this.lastPacket > 5500 || (!this.token && stamp - this.opened > 9000)) this.tryAgain()
      else this.send({ type: 'ping', stamp })
    }, 1500)
    socket.onmessage = e => {
      if (socket !== this.socket) return
      this.lastPacket = performance.now()
      let msg: Notice
      try { msg = JSON.parse(e.data) } catch { return this.stop('Invalid response from the duel server.') }
      if (msg.type === 'error') {
        // A newly opened connection can land on a different worker.
        if (msg.reason === 'missing' && this.attempts < 3) return this.tryAgain()
        return this.stop(failures[msg.reason])
      }
      if (msg.type === 'seat') {
        this.code = msg.code
        this.token = msg.token
        this.attempts = 0
      }
      this.notice(msg)
    }
    socket.onclose = () => { if (this.socket === socket) this.tryAgain() }
  }

  send(data: object) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(data))
  }

  private tryAgain() {
    this.clear()
    if (++this.attempts > (this.token ? 5 : 3)) {
      this.failed(this.token ? 'Connection lost. Create a new duel.' : 'Could not reach the duel server. Check your connection and try again.')
      return
    }
    this.status(this.token ? 'Reconnecting…' : 'Finding room…')
    this.retry = window.setTimeout(() => this.connect(), 250 * this.attempts)
  }

  private clear() {
    clearInterval(this.heartbeat)
    clearTimeout(this.retry)
    const old = this.socket
    this.socket = undefined
    old?.close()
  }

  private stop(reason: string) {
    this.clear()
    this.failed(reason)
  }

  leave() {
    this.send({ type: 'leave' })
    this.clear()
  }
}
