import type { Army, CombatEvent, Difficulty, Input, Lesson, Match } from '../shared.ts'
import { resolve, separate } from './contact.ts'
import { Controller } from './controller.ts'
import { Fighter } from './fighter.ts'
import { substeps } from './steps.ts'

/** The coach repeats one readable cue. No synthetic hits or separate timing
 * windows. Progress requires the same blade test as a live duel. */
export class Training implements Match {
  readonly lesson: Lesson = { stage: 1, passed: 0, attempt: 0, feedback: '' }
  readonly events: CombatEvent[] = []
  readonly waves = 1
  readonly wave = 1
  readonly kills = 0
  actors!: Fighter[]
  time = 0
  waveTime = 0
  status: Match['status'] = 'playing'
  private controller!: Controller
  private resetIn = 0
  private launched = false
  private answered = false

  constructor(private army: Army, private difficulty: Difficulty) { this.setup() }
  get player() { return this.actors[0] }

  private readonly emit = (e: CombatEvent) => { this.events.push(e) }

  private setup() {
    this.actors = [
      new Fighter(0, 'rider', 0, 4, 0, this.difficulty, this.emit),
      new Fighter(1, this.army, 0, 2.55, Math.PI, this.difficulty, this.emit),
    ]
    this.controller = new Controller(this.emit)
    this.waveTime = this.resetIn = 0
    this.launched = this.answered = false
    this.lesson.stage = this.lesson.passed === 0 ? 1 : this.lesson.passed === 1 ? 2 : 3
    this.lesson.feedback = ''
    this.lesson.attempt++
  }

  private verdict(feedback: string, passed = false) {
    this.lesson.feedback = feedback
    if (passed) this.lesson.passed++
    if (this.lesson.passed === 3) {
      const { id, x, z, yaw } = this.player
      this.status = 'victory'
      this.emit({ type: 'victory', source: id, x, z, yaw })
    } else this.resetIn = 1.25
  }

  private judge(from: number) {
    const stage = this.lesson.stage
    for (let i = from; i < this.events.length; i++) {
      const e = this.events[i]
      if (e.target === 0) {
        if (e.type === 'hit') return this.verdict('Too late · guard as the blade drops')
        if (e.type !== 'parry' && e.type !== 'block') continue
        if (stage === 1) {
          if (e.type === 'parry') return this.verdict('Clean parry', true)
          return this.verdict('Too early · wait for the downswing')
        }
        this.answered = true
      } else if (e.target === 1) {
        if (stage === 2 && e.type === 'hit' && e.riposte) return this.verdict('Riposte landed', true)
        if (stage === 3) {
          if (e.opening) return this.verdict('Opening created', true)
          if (e.attack === 'overhead' || e.attack === 'cut') return this.verdict('Too late · press Q during the lift')
          return this.verdict('Show the overhead before Q')
        }
        return this.verdict('Defend before you strike')
      }
    }
    if (this.answered && !this.player.riposte && !this.player.counter) {
      this.verdict('Opening closed · cut right after contact')
    } else if (stage === 3 && this.player.phase === 'recover') {
      this.verdict('Out of reach · face your opponent')
    } else if (stage !== 3 && this.waveTime > 3.3) this.verdict('Stay in reach and face the blade')
  }

  private readonly tick = (dt: number, input: Input) => {
    if (this.status === 'playing') this.time += dt
    const live = !this.lesson.feedback
    const from = this.events.length
    for (const a of this.actors) a.begin(dt, live && a === this.player && input.holdCut, live)
    if (live) {
      this.waveTime += dt
      const p = this.player, coach = this.actors[1]
      this.controller.tick(dt, input, p, this.actors)
      if (this.lesson.stage === 3) {
        if (coach.ready && !coach.highGuard && ((p.phase === 'windup' && p.elapsed >= .08 &&
            (p.attack === 'overhead' || p.attack === 'cut')) || p.bait > 0)) coach.coverHigh(p, false)
      } else if (!this.launched && this.waveTime >= 1.2 && coach.ready) {
        coach.strike('overhead')
        this.launched = true
      }
    }
    for (const a of this.actors) a.integrate(dt)
    separate(this.actors)
    for (const a of this.actors) a.measure(dt)
    if (live) {
      resolve(this.actors, this.emit)
      this.judge(from)
    } else if (this.status === 'playing' && (this.resetIn -= dt) <= 0) this.setup()
  }

  step(dt: number, input: Input) {
    this.events.length = 0
    substeps(dt, input, this.tick)
  }
}
