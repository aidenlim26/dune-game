import type { Army, CombatEvent, Difficulty, Input, Kind, Match, Rank } from '../shared.ts'
import { hostile, STEP } from '../shared.ts'
import { resolve, separate } from './contact.ts'
import { Controller } from './controller.ts'
import { Fighter } from './fighter.ts'
import { Formation } from './formation.ts'
import { ROLE, SKILL } from './moves.ts'
import { Soldier } from './soldier.ts'

// Front rank first, then supports. Keep the rear riders off the camera axis.
type Slot = readonly [x: number, z: number, rank: Rank]
const RIDERS: readonly Slot[] = [
  [0, 5.5, 2], [-2.4, 5.8, 0], [2.4, 5.7, 1], [-4.7, 5.6, 1], [4.7, 6.0, 0],
  [-7, 6.0, 0], [7, 5.8, 0],
  [-8.1, 7.9, 1], [-5.8, 7.6, 0], [-3.5, 8.1, 0], [3.5, 7.8, 2], [5.8, 7.9, 1],
]
const ARMY: readonly Slot[] = [
  [0, -5, 2], [-2, -5.1, 0], [2, -5.1, 0], [-4, -5.1, 1], [4, -5.1, 1],
  [-6, -5.2, 0], [6, -5.2, 0],
  [-5.4, -7, 0], [-3, -7, 2], [-0.75, -7, 1], [2.9, -7, 0], [5.4, -7, 1],
]

// Desired damage as a fraction of the move's base damage, before difficulty.
// Divide out the duel role multiplier once. Contact applies it on every hit.
const TROOPS = {
  rider:   { hp: 40, damage: 0.34 },
  guard:   { hp: 124, damage: 0.32 },
  heavy:   { hp: 132, damage: 0.29 },
  captain: { hp: 114, damage: 0.24 },
}
const RANKS = [
  { hp: 1, damage: 1 },
  { hp: 1.22, damage: 1.12 },
  { hp: 1.5, damage: 1.25 },
]

function stats(kind: Kind, rank: Rank, difficulty: Difficulty) {
  const troop = TROOPS[kind]
  // Both lines scale together. Contact already applies difficulty to enemies.
  const skill = SKILL[difficulty]
  const scale = kind === 'rider' ? skill.damage : 1
  return {
    rank,
    hp: Math.round(troop.hp * RANKS[rank].hp * skill.hp),
    force: troop.damage * RANKS[rank].damage * scale / ROLE[kind].damage,
  }
}

/** One continuous engagement. Body contacts and blade hits use the same
 * actors for the entire fight, including the fallen. */
export class War implements Match {
  readonly player: Fighter
  readonly actors: Fighter[]
  readonly events: CombatEvent[] = []
  readonly wave = 1
  readonly waves = 1
  time = 0
  status: Match['status'] = 'playing'
  kills = 0

  private readonly emit = (event: CombatEvent) => { this.events.push(event) }
  private readonly controller = new Controller(this.emit)
  private readonly formation: Formation
  private readonly soldiers: Soldier[]

  constructor(army: Army, difficulty: Difficulty, random: () => number) {
    const [x, z, rank] = RIDERS[0]
    this.player = new Fighter(0, 'rider', x, z, 0, difficulty, this.emit,
      { rank, hp: ROLE.rider.hp, force: 1 })
    this.actors = [this.player]
    const deploy = (kind: Kind, slots: readonly Slot[], yaw: number) => {
      for (const [x, z, rank] of slots) {
        this.actors.push(new Fighter(this.actors.length, kind, x, z, yaw, difficulty,
          this.emit, stats(kind, rank, difficulty)))
      }
    }
    deploy('rider', RIDERS.slice(1), 0)
    deploy(army, ARMY, Math.PI)
    this.formation = new Formation(this.actors, random)
    this.soldiers = this.actors.slice(1).map(fighter =>
      new Soldier(fighter, random, fighter.z < -6.5))
  }

  get waveTime() { return this.time }

  private outcome() {
    this.kills = 0
    for (const f of this.actors) if (hostile(f) && f.hp <= 0) this.kills++
    if (this.player.hp <= 0) this.status = 'defeat'
    else if (this.kills === ARMY.length) this.status = 'victory'
    else return
    const { id, x, z, yaw } = this.player
    this.emit({ type: this.status, source: id, x, z, yaw })
  }

  private tick(dt: number, input: Input) {
    if (this.status !== 'playing') {
      // Keep presentation time running for the follow-through and the fall.
      // No controls, new attacks, blade tests, healing or score changes.
      for (const f of this.actors) {
        f.begin(dt, false, false)
        if (f.action === 'guard') f.guard(false)
        if (f.drill) f.drill = Math.max(0, f.drill - 3.5 * dt)
        f.integrate(dt)
      }
      separate(this.actors)
      for (const f of this.actors) f.measure(dt)
      return
    }
    if (this.time === 0) {
      const { id, x, z, yaw } = this.actors[RIDERS.length]
      this.emit({ type: 'wave', source: id, x, z, yaw })
    }
    this.time += dt
    for (const f of this.actors) f.begin(dt, f === this.player && input.holdCut, true)
    this.controller.tick(dt, input, this.player, this.actors)
    this.formation.update(dt, this.time)
    for (const soldier of this.soldiers) {
      const { fighter } = soldier
      if (fighter.hp > 0) soldier.tick(dt, this.time, this.actors, this.formation.order(fighter))
    }
    for (const f of this.actors) f.integrate(dt)
    separate(this.actors)
    for (const f of this.actors) f.measure(dt)
    resolve(this.actors, this.emit)
    this.outcome()
  }

  step(dt: number, input: Input) {
    this.events.length = 0
    if (!Number.isFinite(dt) || dt <= 0) return
    const duration = Math.min(dt, 0.25)
    const steps = Math.ceil(duration / STEP)
    const substep = duration / steps
    this.tick(substep, input)
    if (steps === 1) return
    // Only held controls survive the first substep of a coarser input sample.
    const held = { ...input, cut: false, thrust: false, overhead: false, kick: false,
      sweep: false, reverse: false, collar: false, evade: false, burrow: false }
    for (let i = 1; i < steps; ++i) this.tick(substep, held)
  }
}
