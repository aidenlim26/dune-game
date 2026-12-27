import { Connection } from '../online/connection.ts'
import { RemoteMatch } from '../online/match.ts'
import { CODE, type Frame, type Notice, type Seat } from '../online/protocol.ts'
import { node } from './menu.ts'

const defaultNote = 'Share a private link or enter a friend’s room code.'

export function readCode(value: string) {
  const code = value.trim().split('#duel=').at(-1)!.replace(/[\s-]/g, '').toUpperCase()
  return CODE.test(code) ? code : ''
}

export class Lobby {
  private link?: Connection
  private seat?: Seat
  private spawn?: Frame
  private room?: Extract<Notice, { type: 'room' }>
  private copy = node<HTMLButtonElement>('copy-invite')
  private url = node<HTMLInputElement>('invite-link')
  private code = node<HTMLInputElement>('code')
  private state = node('room-state')
  private ready = node<HTMLButtonElement>('duel-ready')
  private host = node<HTMLButtonElement>('host')
  private current?: RemoteMatch
  private ping = 0

  constructor(private play: (match: RemoteMatch) => void, private lost: (reason: string) => void) {
    this.host.onclick = () => this.connect('')
    node('join').onsubmit = event => {
      event.preventDefault()
      const code = readCode(this.code.value)
      if (code) this.connect(code)
      else {
        this.state.textContent = 'Enter the eight-character room code or paste the invite link.'
        this.code.focus()
      }
    }
    this.copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(this.url.value)
        this.copy.querySelector('span')!.textContent = 'Copied'
      } catch {
        this.url.hidden = false
        this.url.select()
      }
    }
    this.ready.onclick = () => this.fight()
  }

  open() {
    this.reset(defaultNote)
    const offline = document.body.hasAttribute('data-offline')
    node('find-room').hidden = offline
    node('play-live').hidden = !offline
    if (offline) {
      this.state.textContent = 'Open the web game to invite a friend. Solo modes stay available offline.'
      node('play-live').focus()
      return
    }
    if (location.hash === '#online') history.replaceState(history.state, '', location.pathname + location.search)
    const invite = location.hash.startsWith('#duel=') && readCode(location.hash)
    this.code.value = invite || ''
    if (location.hash.startsWith('#duel=')) {
      history.replaceState(history.state, '', location.pathname + location.search)
      if (invite) this.connect(invite)
      else this.state.textContent = 'Invalid invite. Ask your friend for a new link.'
    }
  }

  private reset(message: string) {
    this.seat = this.current = this.spawn = this.room = this.link = undefined
    this.ping = 0
    this.state.textContent = message
    this.url.value = ''
    this.url.hidden = true
    this.copy.querySelector('span')!.textContent = 'Copy link'
    node('private-room').hidden = true
    node('find-room').hidden = false
    this.busy(false)
    this.ready.disabled = true
  }

  private busy(on: boolean) {
    this.code.disabled = this.host.disabled = node<HTMLButtonElement>('submit-code').disabled = on
  }

  private connect(code: string) {
    if (this.link) return
    this.busy(true)
    this.state.textContent = code ? 'Joining room…' : 'Creating room…'
    this.link = new Connection(code, m => this.receive(m), message => {
      this.state.textContent = message
      this.ready.disabled = true
      this.current?.interrupt(message)
    }, reason => {
      const playing = !!this.current
      this.reset(reason)
      if (playing) this.lost(reason)
      else this.host.focus()
    })
    this.link.connect()
  }

  private receive(m: Notice) {
    if (m.type === 'seat') {
      this.seat = m.seat
      node('room-code').textContent = m.code
      this.url.value = location.origin + location.pathname + '#duel=' + m.code
      node('private-room').hidden = false
      node('find-room').hidden = true
      if (!this.current) this.copy.focus()
    } else if (m.type === 'room') {
      this.room = m
      const left = Math.floor(m.startsLeft / 60) + ':' + String(m.startsLeft % 60).padStart(2, '0')
      node('invite-time').textContent = 'Time to start   ·   ' + left
      const wasDisabled = this.ready.disabled
      this.ready.disabled = m.interrupted || m.players !== 2 || !this.spawn
      const other = this.seat === 0 ? 1 : 0
      const waiting = m.interrupted ? 'Waiting for your friend to reconnect…' : ''
      this.state.textContent = waiting || (m.players === 1 ?
        'Send the link or code to one friend. Keep this tab open.' :
        m.ready[other] ? 'Your friend is ready. Enter the arena to begin.' : 'Friend connected. Both players must be ready.')
      if (this.current) {
        if (!m.startsLeft && this.current.status !== 'playing') {
          this.current.online.closed = 'Room closing. Create a new room to duel again.'
          node('retry').textContent = 'New room'
        }
        this.current.interrupt(waiting)
        if (!this.ready.disabled && this.current.online.round === m.round + 1 && !m.ready[1-other]) {
          this.link?.send({ type: 'ready', round: m.round })
        }
      } else if (wasDisabled && !this.ready.disabled) this.ready.focus()
    } else if (m.type === 'frame') {
      if (!m.round) {
        this.spawn = m
        if (this.room?.players === 2 && !this.room.interrupted && this.ready.disabled) {
          this.ready.disabled = false
          this.ready.focus()
        }
      }
      this.current?.receive(m)
    } else if (m.type === 'pong') {
      this.ping = Math.round(performance.now() - m.stamp)
      if (this.current) this.current.online.ping = this.ping
    }
  }

  get connected() { return !!this.link }

  fight() {
    const { link, seat, spawn, room } = this
    if (!link || seat === undefined || !spawn || !room || this.ready.disabled) return
    if (this.current && this.current.status === 'playing') return
    const match = new RemoteMatch(seat, spawn, room.round + 1, msg => link.send(msg))
    match.online.ping = this.ping
    if (this.current) match.online.score = this.current.online.score
    this.current = match
    this.play(match)
    link.send({ type: 'ready', round: room.round })
  }

  release() { this.current?.release() }

  leave() {
    this.link?.leave()
    this.reset(defaultNote)
  }
}
