import { copyActor } from './pose.ts'
import { hostile, STEP } from '../shared.ts'
import type { Actor, CombatEvent, Match } from '../shared.ts'

const BEFORE = Math.round(3.6 / STEP)
const AFTER = Math.ceil(1.32 / STEP)
const CAPACITY = BEFORE + 1 + AFTER // Both endpoints and the lethal tick.

export interface ReplayClip {
  readonly match: Match
  readonly position: number
  readonly duration: number
  readonly impact: number
  readonly attackerId: number
  readonly victimId: number
  advance(): boolean
}

class Frame implements Match {
  harvest?: Match['harvest']
  raid?: Match['raid']
  player!: Actor
  actors: Actor[] = []
  events: CombatEvent[] = []
  time = 0
  wave = 0
  waves = 0
  waveTime = 0
  kills = 0
  status: Match['status'] = 'playing'

  copy(m: Match) {
    const h = m.harvest
    this.harvest = h && { ...h, feeds: [...h.feeds], strike: h.strike && { ...h.strike }, rocket: h.rocket && {
      ...h.rocket, start: { ...h.rocket.start }, end: { ...h.rocket.end },
    } }
    this.raid = m.raid && { ...m.raid, convoy: { ...m.raid.convoy }, riders: { ...m.raid.riders }, relay: { ...m.raid.relay } }
    this.time = m.time
    this.wave = m.wave
    this.waves = m.waves
    this.waveTime = m.waveTime
    this.kills = m.kills
    this.status = m.status
    this.actors.length = m.actors.length
    for (let i = 0; i < m.actors.length; i++) {
      const actor = this.actors[i] ??= {} as Actor
      copyActor(actor, m.actors[i])
      if (actor.id === m.player.id) this.player = actor
    }
    this.events.length = m.events.length
    for (let i = 0; i < m.events.length; i++) this.events[i] = { ...m.events[i] }
  }

  step(): never {
    throw new Error('Use advance() to play a replay')
  }
}

export class ReplayBuffer {
  private frames: Frame[] = []
  private last = -1
  private terminal = -1

  reset(initial: Match): void {
    this.frames = []
    this.last = this.terminal = -1
    this.record(initial)
  }

  record(m: Match): void {
    // The run timer freezes on the lethal tick. Count steps so extra ticks
    // in the closing render frame cannot push the opening pose off the ring.
    if (this.terminal >= 0 && this.last >= this.terminal + AFTER) return
    const index = ++this.last % CAPACITY
    const frame = this.frames[index] ??= new Frame()
    frame.copy(m)
    if (this.terminal < 0 && m.status !== 'playing') this.terminal = this.last
  }

  clip(): ReplayClip | null {
    const hit = this.terminal
    if (hit < 0) return null
    const frames = this.frames
    const final = frames[hit % CAPACITY]
    // Combat resolves all contacts, then declares the result on the same tick.
    // An ally can fall in the same tick. Follow the contact that decided the fight.
    const death = final.events.findLast(e => e.type === 'death' && (final.status === 'defeat'
      ? e.target === final.player.id
      : final.actors.some(a => a.id === e.target && hostile(a))))
    if (death?.target === undefined) return null

    let start = hit
    while (start > 0 && hit - start < BEFORE) {
      const previous = frames[(start - 1) % CAPACITY]
      if (previous.wave !== final.wave || previous.waveTime < 0) break
      start--
    }

    // Only this cursor's working copy is exposed to the presentation layer.
    const match = new Frame()
    const end = this.last
    let tick = start
    match.copy(frames[tick % CAPACITY])
    return {
      match,
      get position() { return (tick - start) * STEP },
      duration: (end - start) * STEP,
      impact: (hit - start) * STEP,
      attackerId: death.source,
      victimId: death.target,
      advance() {
        if (tick === end) return false
        match.copy(frames[++tick % CAPACITY])
        return true
      },
    }
  }
}
