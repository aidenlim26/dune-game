import { STEP } from '../shared.ts'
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

// A live Actor can be a Fighter with callbacks into its Encounter. Copy only
// the public pose, reusing each ring slot's objects after the first lap.
function copyActor(to: Actor, from: Actor) {
  to.id = from.id
  to.kind = from.kind
  to.x = from.x
  to.z = from.z
  to.vx = from.vx
  to.vz = from.vz
  to.yaw = from.yaw
  to.hp = from.hp
  to.maxHp = from.maxHp
  to.stamina = from.stamina
  to.maxStamina = from.maxStamina
  to.action = from.action
  to.elapsed = from.elapsed
  to.progress = from.progress
  to.attack = from.attack
  to.phase = from.phase
  to.phaseT = from.phaseT
  to.moveYaw = from.moveYaw
  to.hitYaw = from.hitYaw
  to.hitAge = from.hitAge
  to.hitPower = from.hitPower
  if (from.hitAttack) to.hitAttack = from.hitAttack
  else if (to.hitAttack) delete to.hitAttack
  if (from.fallMotion) {
    to.fallMotion = Object.assign(to.fallMotion ?? {}, from.fallMotion)
  } else if (to.fallMotion) {
    delete to.fallMotion
  }
  to.sprinting = from.sprinting
  to.sandCooldown = from.sandCooldown
  to.riposte = from.riposte
  if (from.bladeClash) {
    to.bladeClash = Object.assign(to.bladeClash ?? {}, from.bladeClash)
  } else if (to.bladeClash) {
    delete to.bladeClash
  }
  if (from.guardIntercept) {
    to.guardIntercept = Object.assign(to.guardIntercept ?? {}, from.guardIntercept)
  } else if (to.guardIntercept) {
    delete to.guardIntercept
  }
}

class Frame implements Match {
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
    const death = final.events.findLast(e => e.type === 'death')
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
