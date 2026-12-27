import { companion, CONVOY_SLOPE, hostile, type CombatEvent, type Difficulty, type Input, type Kind, type Match, type Raid } from '../shared.ts'
import { resolve, separate } from './contact.ts'
import { Controller } from './controller.ts'
import { Fighter } from './fighter.ts'
import { arcTouches, heading, offset, smooth, spawnYaw } from './geometry.ts'
import { bladeReach, bladeYaw, BODY_RADIUS, MOVES, SKILL } from './moves.ts'
import { fightFront, Squad } from './rush.ts'
import { substeps } from './steps.ts'

type Route = NonNullable<Raid['choice']>
const objectives: Route[] = ['riders', 'relay']
const standRadius = .46
const convoyZ = (x: number) => -18.64 + x * CONVOY_SLOPE
const waves = { ambush: 1, choice: 2, reinforcements: 3, captain: 4 }
const recovery = { recruit: 62, veteran: 42, master: 32, legend: 24 }

export class RaidMatch implements Match {
  raid: Raid = {
    phase: 'ambush', choice: null,
    convoy: { x: -3, z: convoyZ(-3) }, riders: { x: -6.4, z: -4 }, relay: { x: 6.4, z: -4 },
  }
  readonly waves = waves.captain
  get wave() { return waves[this.raid.phase] }
  time = 0
  waveTime = 0
  status: Match['status'] = 'playing'
  kills = 0
  readonly events: CombatEvent[] = []
  readonly actors: Fighter[] = []
  readonly player: Fighter
  private squad: Squad
  private nextId = 0
  private lastSwing = 0
  private carriedDive = false

  private readonly emit = (event: CombatEvent) => {
    this.events.push(event)
    if (event.type === 'death' && this.actors.some(a => a.id === event.target && hostile(a))) this.kills++
  }
  private readonly controller = new Controller(this.emit)

  constructor(private readonly difficulty: Difficulty, private readonly random: () => number) {
    this.player = this.spawn('rider', 0, 6, 0, 155)
    this.squad = new Squad(this.player, random, [
      this.spawn('rider', -2.8, 5.6, 0, 105),
      this.spawn('rider', 2.8, 5.6, 0, 105),
    ])
    this.defend('heavy', 0, -.3, 119)
    this.defend('guard', -3.4, -.9, 88, 1)
    this.defend('guard', 3.4, -.9, 88, 2)
    this.defend('guard', 1.8, -2.9, 86)
  }

  private spawn(kind: Kind, x: number, z: number, yaw: number, health: number) {
    const hp = kind === 'rider' ? health : Math.round(health * SKILL[this.difficulty].hp)
    const f = new Fighter(this.nextId++, kind, x, z, yaw, this.difficulty, this.emit, undefined, hp)
    this.actors.push(f)
    return f
  }

  private defend(kind: Exclude<Kind, 'rider'>, x: number, z: number, health: number, flank = 0) {
    const front = this.squad.fronts[flank]
    const aim = heading(front.rider.x - x, front.rider.z - z)
    const f = this.spawn(kind, x, z, aim, health)
    const captain = kind === 'captain'
    const ai = this.squad.defend(f, front, this.time, .55 + .08 * this.squad.opponents.length, captain)
    if (captain) ai.brace(this.time + .82)
  }

  private announce() {
    this.waveTime = 0
    const lead = this.squad.opponents[0]?.fighter ?? this.player
    this.emit({ type: 'wave', source: lead.id, x: lead.x, z: lead.z, yaw: lead.yaw })
  }

  private deploy(choice: Route) {
    this.raid = { ...this.raid, phase: 'reinforcements', choice }
    const p = this.player
    const rescue = choice === 'riders'
    const width = rescue ? 4 : 2
    const forward = spawnYaw(p, [[-width, 7.6], [width, 7.6]])
    const rider = (side: number) => {
      const delta = offset(side * 2, .35, forward)
      return this.spawn('rider', p.x + delta.x, p.z + delta.z, forward, 130)
    }
    this.squad = new Squad(p, this.random, rescue ? [rider(-1), rider(1)] : undefined)
    const guard = (kind: 'heavy' | 'guard', right: number, depth: number, hp: number, flank = 0) => {
      const delta = offset(right, depth, forward)
      this.defend(kind, p.x + delta.x, p.z + delta.z, hp, flank)
    }
    guard('heavy', -.9, 6.1, 162)
    guard('guard', 1.65, 7.6, 123)
    if (rescue) {
      guard('guard', -3.9, 6.7, 121, 1)
      guard('heavy', 3.9, 7.25, 142, 2)
    }
    this.announce()
  }

  private clear() {
    for (const { rider } of this.squad.fronts) {
      if (companion(rider) && rider.hp > 0) rider.burrow(rider.yaw, 3)
    }
    const p = this.player
    p.hp = Math.min(p.maxHp, p.hp + recovery[this.difficulty])
    p.stamina = p.maxStamina
    this.squad = new Squad(p, this.random)
    if (this.raid.phase === 'ambush') {
      this.raid = { ...this.raid, phase: 'choice' }
      // An existing release or dive can finish beside a stand. The fork
      // belongs to the next deliberate stroke.
      this.lastSwing = p.sequence
      this.carriedDive = p.action === 'burrow'
    } else if (this.raid.phase === 'reinforcements') {
      this.raid = { ...this.raid, phase: 'captain' }
      const delta = offset(0, 6.7, spawnYaw(p, [[0, 6.7]]))
      this.defend('captain', p.x + delta.x, p.z + delta.z, 318)
    }
    this.announce()
  }

  private cutObjective() {
    const p = this.player
    if (this.carriedDive) {
      if (p.action === 'burrow') return
      if (p.attack === 'rise') this.lastSwing = p.sequence
      this.carriedDive = false
    }
    if (!p.attack || p.attack === 'kick' || p.sequence <= this.lastSwing || p.phase !== 'active') return
    const move = MOVES[p.attack]
    const start = p.previousBlade ?? p.yaw + bladeYaw(move, 0)
    const end = p.yaw + bladeYaw(move, p.phaseT)
    const reach = bladeReach(p.attack, p.phaseT, p.drawIn)
    for (const route of objectives) {
      const target = this.raid[route]
      if (arcTouches(target.x - p.x, target.z - p.z, start, end, reach, standRadius)) {
        this.deploy(route)
        return
      }
    }
  }

  private blockStands() {
    for (const f of this.actors) {
      if (f.hp <= 0) continue
      const radius = (BODY_RADIUS + standRadius) * (f.submerged ? smooth((f.progress - .66) / .29) : 1)
      for (const key of objectives) {
        const target = this.raid[key]
        const dx = f.x - target.x, dz = f.z - target.z
        const d = Math.hypot(dx, dz)
        if (d < radius) {
          const scale = radius / (d || 1)
          f.x = target.x + (d ? dx : 1) * scale
          f.z = target.z + dz * scale
        }
      }
    }
  }

  private outcome() {
    if (this.player.hp <= 0) this.status = 'defeat'
    else if (this.raid.phase === 'choice' || this.squad.opponents.some(ai => ai.fighter.hp > 0)) return
    else if (this.raid.phase === 'captain') this.status = 'victory'
    else return this.clear()
    const { x, z, yaw } = this.player
    this.emit({ type: this.status, source: this.player.id, x, z, yaw })
  }

  private readonly tick = (dt: number, input: Input) => {
    const live = this.status === 'playing'
    if (live) {
      if (this.time === 0) this.announce()
      this.time += dt
      this.waveTime += dt
      if (this.raid.phase === 'ambush') {
        const truck = this.raid.convoy
        truck.x = -3 + 3 * smooth(this.time / 3)
        truck.z = convoyZ(truck.x)
      }
    }
    for (const f of this.actors) f.begin(dt, live && f === this.player && input.holdCut, live)
    if (live) {
      for (let i = this.actors.length - 1; i > 0; i--) {
        const f = this.actors[i]
        const gone = f.submerged && f.progress > .53 && !this.squad.fronts.some(front => front.rider === f)
        if (gone || (f.action === 'dead' && f.elapsed > 1.6)) this.actors.splice(i, 1)
      }
      this.controller.tick(dt, input, this.player, this.actors)
      this.squad.tick(dt, this.time, this.actors)
      for (const front of this.squad.fronts) fightFront(dt, this.time, front, this.actors, this.squad)
    }
    for (const f of this.actors) f.integrate(dt)
    separate(this.actors)
    if (!this.raid.choice) this.blockStands()
    for (const f of this.actors) f.measure(dt)
    if (live) {
      if (this.raid.phase === 'choice') this.cutObjective()
      resolve(this.actors, this.emit)
      this.outcome()
    }
  }

  step(dt: number, input: Input) {
    this.events.length = 0
    substeps(dt, input, this.tick)
  }
}
