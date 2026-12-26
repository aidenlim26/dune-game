import type { CombatEvent, Difficulty, Input, Kind, Match, Mode } from '../shared.ts'
import { RADIUS, STEP } from '../shared.ts'
import { resolve, separate } from './contact.ts'
import { Controller } from './controller.ts'
import { Fighter } from './fighter.ts'
import { heading, offset } from './geometry.ts'
import { SKILL } from './moves.ts'
import { Opponent } from './opponent.ts'
import { createFront, Rush, type Front } from './rush.ts'
import { War } from './war.ts'

type Enemy = Exclude<Kind, 'rider'>
type Formation = readonly [kind: Enemy, right: number, forward: number][]
const BATTLE: readonly Formation[] = [
  [['guard', 0, 4.7]],
  [['guard', -1.45, 8.75], ['heavy', 1.6, 10.9], ['guard', 4.2, 9.95]],
  [['captain', 0, 10.8]],
]
// A gatekeeper duel introduces the captain's parries before the final
// formations combine them with a front line. Never exceed four enemies.
const GAUNTLET: readonly Formation[] = [
  BATTLE[0],
  [['guard', -2.4, 8.8], ['guard', 2.9, 10.2]],
  [['heavy', 0.8, 8.65], ['guard', -3.7, 10.75]],
  BATTLE[2],
  [['heavy', 0, 8.75], ['guard', -4.1, 9.55], ['guard', 4.1, 9.55]],
  [['captain', 0, 10.9], ['guard', -3.8, 9.2], ['guard', 3.8, 9.2]],
  [['captain', -2.55, 9.4], ['captain', 2.55, 11.2]],
  [['heavy', -1.5, 8.65], ['guard', 1.5, 8.65], ['captain', -4.8, 10.3], ['captain', 4.8, 10.3]],
]
const GAUNTLET_HEAL = { recruit: 46, veteran: 32, master: 22 }
const INTERMISSION = 2.35

// A private seeded stream keeps enemy decisions deterministic across replays.
// Particles and other presentation randomness cannot affect the outcome.
function stream(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function spawnYaw(player: Fighter, formation: Formation) {
  // Try the current view first. At the rim, rotate the whole formation just
  // far enough to fit. Never spawn a fighter on top of the player.
  for (let turn = 0; turn <= 24; ++turn) {
    const yaw = player.yaw + Math.ceil(turn / 2) * Math.PI / 12 * (turn % 2 ? 1 : -1)
    const fits = formation.every(([, right, forward]) => {
      const delta = offset(right, forward, yaw)
      return Math.hypot(player.x + delta.x, player.z + delta.z) < RADIUS - 0.6
    })
    if (fits) return yaw
  }
  return heading(-player.x, -player.z)
}

class Encounter implements Match {
  readonly player: Fighter
  readonly actors: Fighter[] = []
  readonly events: CombatEvent[] = []
  readonly waves: number
  time = 0
  wave = 1
  waveTime = 0
  status: Match['status'] = 'playing'
  kills = 0
  private readonly random: () => number
  private readonly formations: readonly Formation[] = []
  private readonly opponents: Opponent[]
  private readonly fronts: Front[]
  private readonly rush?: Rush
  private readonly controller: Controller
  private nextId = 1

  private readonly emit = (event: CombatEvent) => {
    this.events.push(event)
    if (event.type === 'death' && this.opponents.some(ai => ai.fighter.id === event.target)) this.kills++
  }

  constructor(
    formations: readonly Formation[] | 'rush',
    private readonly difficulty: Difficulty,
    seed: number,
  ) {
    this.random = stream(seed)
    this.player = new Fighter(0, 'rider', 0, 5, 0, difficulty, this.emit)
    this.controller = new Controller(this.emit)
    if (formations === 'rush') {
      this.waves = 1
      this.rush = new Rush(this.player, this.random, this.emit)
      this.fronts = this.rush.fronts
      this.opponents = this.rush.opponents
      this.actors.push(...this.fronts.map(front => front.rider), ...this.opponents.map(ai => ai.fighter))
    } else {
      this.formations = formations
      this.waves = formations.length
      this.opponents = []
      this.fronts = [createFront(this.player, this.opponents)]
      this.spawn()
    }
  }

  private spawn() {
    this.actors.length = this.opponents.length = 0
    this.actors.push(this.player)
    const formation = this.formations[this.wave - 1]
    const yaw = spawnYaw(this.player, formation)
    for (const [kind, right, forward] of formation) {
      const dir = offset(right, forward, yaw)
      const x = this.player.x + dir.x
      const z = this.player.z + dir.z
      const opponent = new Fighter(this.nextId++, kind, x, z, heading(-dir.x, -dir.z),
        this.difficulty, this.emit)
      this.actors.push(opponent)
      const delay = this.wave === 1 ? 0.69 : 0.35 + this.opponents.length * 0.18
      this.opponents.push(new Opponent(opponent, this.player, this.time, delay, this.random))
    }
  }

  private announce() {
    const lead = this.opponents[0].fighter
    this.emit({ type: 'wave', source: lead.id, x: lead.x, z: lead.z, yaw: lead.yaw })
  }

  private think(dt: number, front: Front) {
    const { rider, opponents } = front
    if (rider.hp <= 0) return
    // Fighters may close, defend and flank together. Don't start another
    // windup while a live edge can still hit, or pile onto a stunned rider.
    // Only the fighter who earned a parry may cash it in during that recoil.
    let open = this.time >= front.strikeAt
    for (const enemy of opponents) {
      enemy.observe(this.time, rider)
      const f = enemy.fighter
      if (f.phase === 'windup' || (f.phase === 'active' && !f.deflected &&
          !f.contacted.has(rider.id))) open = false
    }
    let primary: Opponent | undefined
    let best = Infinity
    for (const enemy of opponents) {
      if (rider.action === 'stagger') {
        // A fresh tell can overlap the rider rising back to their feet.
        // Even the shortest ordinary windup outlasts the last quarter of a break.
        const counter = rider.bladeClash && enemy.fighter.riposte > 0
        if (!counter && (rider.progress < 0.75 || enemy.fighter.riposte > 0)) continue
      }
      if (this.rush && rider.evading) continue
      const score = enemy.priority(this.time)
      if (score < best && !this.rush?.wouldOverlap(enemy.fighter, rider)) {
        primary = enemy
        best = score
      }
    }
    for (const enemy of opponents) {
      const strike = enemy.tick(dt, this.time, primary === enemy, open, this.actors)
      if (strike) {
        const spacing = this.difficulty === 'recruit' ? 1 : 0.68
        front.strikeAt = this.time + SKILL[this.difficulty].gap * spacing
      }
    }
  }

  private outcome() {
    if (this.player.hp <= 0) {
      this.status = 'defeat'
    } else if (this.waveTime >= 0 && this.opponents.every(ai => ai.fighter.hp <= 0)) {
      if (this.wave < this.waves) {
        this.waveTime = -INTERMISSION
        return
      }
      this.status = 'victory'
    }
    if (this.status !== 'playing') {
      this.emit({
        type: this.status, source: this.player.id,
        x: this.player.x, z: this.player.z, yaw: this.player.yaw,
      })
    }
  }

  private tick(dt: number, input: Input) {
    const live = this.status === 'playing'
    if (live) {
      if (this.time === 0) this.announce()
      const between = this.waveTime < 0
      this.time += dt
      this.waveTime += dt
      if (between && this.waveTime >= 0) {
        this.wave++
        const heal = this.formations === GAUNTLET ? GAUNTLET_HEAL[this.difficulty] : 22
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal)
        this.player.stamina = this.player.maxStamina
        this.spawn()
        this.announce()
      }
    }
    // A terminal match still plays the final follow-through, recoil and fall.
    // Input, scoring, new contacts and the run timer all stop on the lethal hit.
    for (const f of this.actors) f.begin(dt, live && f === this.player && input.holdCut, live)
    if (live) {
      this.controller.tick(dt, input, this.player, this.actors)
      this.rush?.tick(dt, this.time, this.actors)
      for (const front of this.fronts) this.think(dt, front)
    }
    for (const f of this.actors) f.integrate(dt)
    separate(this.actors)
    for (const f of this.actors) f.measure(dt)
    if (live) {
      resolve(this.actors, this.emit)
      this.outcome()
    }
  }

  step(dt: number, input: Input) {
    this.events.length = 0
    if (!Number.isFinite(dt) || dt <= 0) return
    // Normal gameplay calls once per fixed tick. Bound the sweep on coarser
    // test or replay ticks, consuming input edges exactly once per call.
    const steps = Math.ceil(Math.min(dt, 0.25) / STEP)
    if (steps === 1) return this.tick(dt, input)
    const substep = Math.min(dt, 0.25) / steps
    this.tick(substep, input)
    const held = { ...input, cut: false, thrust: false, overhead: false, kick: false,
      sweep: false, reverse: false, collar: false, evade: false, burrow: false }
    for (let i = 1; i < steps; ++i) this.tick(substep, held)
  }
}

export function createMatch(mode: Mode, difficulty: Difficulty, seed = 17419, opponent: Enemy = 'guard'): Match {
  if (mode === 'war') return new War(opponent, difficulty, stream(seed))
  if (mode === 'rush') return new Encounter('rush', difficulty, seed)
  if (mode === 'duel') return new Encounter([[[opponent, 0, 3.9]]], difficulty, seed)
  return new Encounter(mode === 'gauntlet' ? GAUNTLET : BATTLE, difficulty, seed)
}
