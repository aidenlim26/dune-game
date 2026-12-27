import { Controller } from '../src/combat/controller.ts'
import { Fighter } from '../src/combat/fighter.ts'
import { resolve, separate } from '../src/combat/contact.ts'
import { copyActor } from '../src/play/pose.ts'
import { STEP, type Actor, type CombatEvent, type Input } from '../src/shared.ts'
import { neutral, presses, ROUND, type Result, type Seat } from '../src/online/protocol.ts'

export const COUNTDOWN = 3
export const FALL = 1.5
const sides = [0, 1] as const

/** One authoritative timeline. Both players use the normal rider controller,
 * collision pass and arsenal. Tick count never depends on input packet count. */
export class Duel {
  private events: CombatEvent[] = []
  private emit = (e: CombatEvent) => { this.events.push(e) }
  readonly actors = sides.map(i => new Fighter(i, 'rider', 0, i ? -2.7 : 2.7, i * Math.PI,
    'veteran', this.emit, undefined, 240, undefined, i === 1))
  private hands = sides.map(() => new Controller(this.emit))
  private held = sides.map(i => neutral(i * Math.PI))
  private received = [-Infinity, -Infinity]
  tick = 0
  private ended = Infinity
  result: Result = null

  get time() { return Math.min(this.tick, this.ended) * STEP }
  get settled() { return (this.tick - this.ended) * STEP >= FALL }

  stop(i: Seat) {
    this.held[i] = neutral(this.actors[i].yaw)
  }

  input(i: Seat, next: Input) {
    if (this.result !== null) return
    // A release can arrive in the same network batch as a click.
    for (const key of presses) if (this.held[i][key]) next[key] = true
    this.held[i] = next
    this.received[i] = this.tick
  }

  step() {
    if (this.settled) return
    this.tick++
    const live = this.result === null
    for (const i of sides) {
      if (this.tick - this.received[i] > .5 / STEP) this.stop(i)
      this.actors[i].begin(STEP, live && this.held[i].holdCut, live)
    }
    if (live) for (const i of sides) {
      this.hands[i].tick(STEP, this.held[i], this.actors[i], this.actors)
      for (const key of presses) this.held[i][key] = false
    }
    for (const fighter of this.actors) fighter.integrate(STEP)
    separate(this.actors)
    for (const fighter of this.actors) fighter.measure(STEP)
    if (!live) return
    resolve(this.actors, this.emit)
    const [a, b] = this.actors
    if (a.hp <= 0 || b.hp <= 0 || this.time >= ROUND) {
      this.result = a.hp === b.hp ? 'draw' : a.hp > b.hp ? 0 : 1
      this.ended = this.tick
    }
  }

  snapshot() {
    const events = this.events
    this.events = []
    const actors = this.actors.map(f => {
      const actor = {} as Actor
      copyActor(actor, f)
      return actor
    })
    return { tick: this.tick, time: this.time, actors, events, result: this.result }
  }
}
