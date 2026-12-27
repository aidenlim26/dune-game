import { randomBytes } from 'node:crypto'
import { CODE, ROUND, unpack, type Notice, type Seat } from '../src/online/protocol.ts'
import { STEP } from '../src/shared.ts'
import { COUNTDOWN, Duel, FALL } from './duel.ts'

type Reason = Extract<Notice, { type: 'error' }>['reason']
export interface Peer {
  send(message: Notice): void
  end(reason: Reason): void
}

const GRACE = 10
// Leave time for a full fight and a reconnect before the hosting deadline.
const LIFETIME = 275
const ROUND_BUDGET = ROUND + COUNTDOWN + FALL + GRACE
const sides = [0, 1] as const
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function invite() {
  return Array.from(randomBytes(8), n => alphabet[n % alphabet.length]).join('')
}

type Place = { peer?: Peer; token: string; ready: boolean; absentUntil: number }
const place = (): Place => ({ token: randomBytes(24).toString('hex'), ready: false, absentUntil: 0 })

class Room {
  readonly seats = [place(), place()]
  private score = [0, 0]
  private round = 0
  private duel = new Duel()
  private last: number
  private nextFrame = 0
  private nextNotice = 0
  private carry = 0
  private countdown = 0
  private readonly expires: number
  constructor(readonly code: string, now: number) {
    this.last = now
    this.expires = now + LIFETIME
  }

  private broadcast(message: Notice) {
    for (const seat of this.seats) seat.peer?.send(message)
  }

  private get interrupted() { return this.seats.some(p => p.absentUntil > 0) }

  status(now: number) {
    this.nextNotice = now + 1
    this.broadcast({ type: 'room', players: this.seats.filter(p => p.peer).length,
      ready: this.seats.map(p => p.ready), startsLeft: Math.max(0, Math.ceil(this.expires - now - ROUND_BUDGET)),
      round: this.round, interrupted: this.interrupted })
  }

  private frame(now: number) {
    this.nextFrame = now + 1 / 30
    this.broadcast({ type: 'frame', round: this.round, countdown: this.countdown,
      score: [...this.score], ...this.duel.snapshot() })
  }

  attach(i: Seat, peer: Peer, now: number) {
    const seat = this.seats[i]
    const resuming = !!seat.absentUntil
    seat.peer = peer
    seat.absentUntil = 0
    if (resuming && this.round && this.duel.result === null && !this.interrupted) {
      this.countdown = COUNTDOWN
      this.last = now
    }
    peer.send({ type: 'seat', seat: i, token: seat.token, code: this.code })
    this.status(now)
    this.frame(now)
  }

  drop(i: Seat, now: number) {
    this.seats[i].peer = undefined
    this.seats[i].absentUntil = now + GRACE
    for (const side of sides) this.duel.stop(side)
    this.status(now)
  }

  action(i: Seat, msg: Record<string, unknown>, now: number): Reason | void {
    if (msg.type === 'leave') return 'left'
    if (msg.type === 'ping' && typeof msg.stamp === 'number' && Number.isFinite(msg.stamp)) {
      this.seats[i].peer?.send({ type: 'pong', stamp: msg.stamp })
      return
    }
    if (msg.round !== this.round || !this.seats.every(p => p.peer)) return
    if (msg.type === 'ready') {
      if (this.round && this.duel.result === null) return
      if (now >= this.expires - ROUND_BUDGET) return 'expired'
      this.seats[i].ready = true
      if (this.seats.every(p => p.ready)) {
        this.round++
        this.duel = new Duel()
        this.countdown = COUNTDOWN
        this.last = now
        this.carry = 0
        for (const seat of this.seats) seat.ready = false
        this.frame(now)
      }
      this.status(now)
    } else if (msg.type === 'input' && this.round && !this.countdown) {
      const controls = unpack(msg.controls)
      if (controls) this.duel.input(i, controls)
    }
  }

  expired(now: number): Reason | undefined {
    if (now >= this.expires || (!this.round && now >= this.expires - ROUND_BUDGET)) return 'expired'
    if (this.seats.some(p => p.absentUntil && p.absentUntil <= now)) return 'timeout'
  }

  pump(now: number) {
    const delta = Math.min(.25, Math.max(now - this.last, 0))
    this.last = now
    if (now >= this.nextNotice) this.status(now)
    if (!this.round || this.interrupted || this.duel.settled) return
    const waiting = this.countdown > 0
    if (waiting) this.countdown = Math.max(0, this.countdown - delta)
    else this.carry += delta
    const result = this.duel.result
    while (this.carry >= STEP) {
      this.duel.step()
      this.carry -= STEP
    }
    const decided = result !== this.duel.result
    if (decided && typeof this.duel.result === 'number') this.score[this.duel.result]++
    if (decided || this.duel.settled || (waiting && !this.countdown) || now >= this.nextFrame) this.frame(now)
  }
}

/** One socket owns at most one seat. Unexpected loss reserves it for the
 * original tab. The invite alone can never replace a disconnected fighter. */
export class Rooms {
  private rooms = new Map<string, Room>()
  private owners = new Map<Peer, { room: Room; side: Seat }>()
  get size() { return this.rooms.size }
  seated(peer: Peer) { return this.owners.has(peer) }

  private close(room: Room, reason: Reason) {
    this.rooms.delete(room.code)
    for (const { peer } of room.seats) if (peer) {
      this.owners.delete(peer)
      peer.end(reason)
    }
  }

  receive(peer: Peer, raw: unknown, now: number) {
    const owner = this.owners.get(peer)
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return
    const msg = raw as Record<string, unknown>
    if (owner) {
      const reason = owner.room.expired(now) ?? owner.room.action(owner.side, msg, now)
      if (reason) this.close(owner.room, reason)
      return
    }
    let side: Seat = 0
    let room: Room
    if (msg.type === 'host') {
      if (this.rooms.size >= 32) return peer.end('busy')
      let code = invite()
      while (this.rooms.has(code)) code = invite()
      room = new Room(code, now)
      this.rooms.set(code, room)
    } else if (msg.type === 'join' && typeof msg.code === 'string' && CODE.test(msg.code)) {
      const found = this.rooms.get(msg.code)
      if (!found) return peer.end('missing')
      room = found
      const reason = room.expired(now)
      if (reason) {
        this.close(room, reason)
        return peer.end(reason)
      }
      if (msg.token !== undefined) {
        const seat = sides.find(i => room.seats[i].token === msg.token && room.seats[i].absentUntil)
        if (seat === undefined) return peer.end('full')
        side = seat
      } else {
        if (room.seats[1].peer || room.seats[1].absentUntil || !room.seats[0].peer) return peer.end('full')
        side = 1
      }
    } else return peer.end('invalid')
    this.owners.set(peer, { room, side })
    room.attach(side, peer, now)
  }

  disconnect(peer: Peer, now: number) {
    const owner = this.owners.get(peer)
    if (owner) {
      this.owners.delete(peer)
      owner.room.drop(owner.side, now)
    }
  }

  pump(now: number) {
    for (const room of this.rooms.values()) {
      const reason = room.expired(now)
      if (reason) this.close(room, reason)
      else room.pump(now)
    }
  }
}
