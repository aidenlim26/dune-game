import { signedAngle } from '../combat/geometry.ts'
import { copyActor, PoseTrack } from '../play/pose.ts'
import { STEP, type Actor, type CombatEvent, type Input, type Match } from '../shared.ts'
import { neutral, pack, pressMask, type Seat, type Frame } from './protocol.ts'

export interface DuelInfo {
  round: number
  score: string
  ping: number
  message: string
  closed?: string
}

type Send = (message: { type: 'input'; round: number; controls: number[] }) => void

/** The camera reacts locally. Only the server can move a fighter, award a point
 * or end a round. Both views keep the local rider at id zero. */
export class RemoteMatch implements Match {
  readonly online: DuelInfo
  readonly actors: Actor[]
  readonly player: Actor
  readonly wave = 1
  readonly waves = 1
  get waveTime() { return this.time }
  time = 0
  kills = 0
  status: Match['status'] = 'playing'
  events: CombatEvent[] = []
  private tracks: PoseTrack[]
  private target: Actor[]
  private pending: CombatEvent[] = []
  private latest?: Frame
  private blend = 1
  private interval = STEP
  private lastTick = 0
  private countdown = -1
  private previous: number[] = []
  private silence = 0
  private suspended = ''

  constructor(private seat: Seat, spawn: Frame, round: number, private send: Send) {
    this.online = { round, score: this.score(spawn), ping: 0, message: 'Waiting for your friend' }
    this.actors = this.view(spawn)
    this.player = this.actors[0]
    this.target = this.actors
    this.tracks = this.actors.map(a => new PoseTrack(a))
  }

  private view(frame: Frame) {
    return [this.seat, 1 - this.seat].map((i, id) => ({ ...frame.actors[i], id, rival: !!id }))
  }

  private score(frame: Frame) {
    return frame.score[this.seat] + ' – ' + frame.score[1 - this.seat]
  }

  interrupt(reason: string) {
    if (reason === this.suspended) return
    this.suspended = reason
    if (reason) this.countdown = -1
    this.previous = []
    this.banner()
  }

  private banner() {
    this.online.message = this.suspended || (this.countdown < 0 ? 'Waiting for your friend' :
      this.countdown > 0 ? 'Blades ready  ·  ' + Math.ceil(this.countdown) : '')
  }

  receive(frame: Frame) {
    if (frame.round !== this.online.round || frame.tick < this.lastTick) return
    this.latest = frame
    for (const event of frame.events) this.pending.push({ ...event, source: event.source ^ this.seat,
      target: event.target === undefined ? undefined : event.target ^ this.seat })
    // Never queue seconds of animation while a tab is backgrounded.
    if (this.pending.length > 32) this.pending.splice(0, this.pending.length - 32)
  }

  release() { this.transmit(neutral(this.player.yaw), true) }

  private transmit(input: Input, force = false) {
    if (this.online.message || this.status !== 'playing') return
    const bits = pack(input)
    const controls = [input.right, input.forward, signedAngle(input.yaw), bits]
    const [x, z, yaw, old] = this.previous
    const urgent = x !== input.right || z !== input.forward || old !== bits || (bits & pressMask)
    if (!force && !urgent && this.silence < (yaw === controls[2] ? .12 : 1 / 60)) return
    this.send({ type: 'input', round: this.online.round, controls })
    this.silence = 0
    this.previous = controls
  }

  step(dt: number, input: Input) {
    const frame = this.latest
    this.events = this.pending
    this.pending = []
    if (frame) {
      this.latest = undefined
      this.countdown = frame.countdown
      this.banner()
      this.online.score = this.score(frame)
      this.time = frame.time
      if (frame.result !== null) {
        this.status = frame.result === 'draw' ? 'draw' : frame.result === this.seat ? 'victory' : 'defeat'
        this.kills = Number(this.status === 'victory' && frame.actors[1 - this.seat].hp === 0)
      }
      this.interval = Math.min(1 / 30, Math.max(STEP, (frame.tick - this.lastTick) * STEP))
      this.lastTick = frame.tick
      this.blend = 0
      this.target = this.view(frame)
      this.tracks.forEach((track, i) => track.capture(this.actors[i]))
    }
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.interval)
      this.tracks.forEach((track, i) => copyActor(this.actors[i], track.sample(this.target[i], this.blend)))
    }
    this.silence += dt
    this.transmit(input)
  }
}
