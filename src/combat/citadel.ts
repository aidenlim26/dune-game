import { BACK, defences, guardDetail, HALL, PAD, THRONE, VENT_BONUS, type Citadel, type Spawn } from '../command.ts'
import type { CombatEvent, Difficulty, Input, Match, Rank } from '../shared.ts'
import { Controller } from './controller.ts'
import { Fireteam, loadout } from './fireteam.ts'
import { Fighter } from './fighter.ts'
import { arcTouches, heading } from './geometry.ts'
import { bladeReach, bladeYaw, MOVES, ROLE, SKILL } from './moves.ts'
import { Ranks } from './ranks.ts'
import { Sentry } from './sentry.ts'
import { confine, deploy, HALL_ENTRY, LANDING, ride, seat } from './sortie.ts'
import { substeps } from './steps.ts'

export { aimed } from './sentry.ts'

export class CitadelMatch implements Match {
  readonly actors: Fighter[] = []
  readonly events: CombatEvent[] = []
  readonly player: Fighter
  readonly citadel: Citadel & { launcher: boolean }
  readonly waves = 3
  get wave() { return this.citadel.brokenAt < 0 ? 1 : this.entered ? 3 : 2 }
  time = 0
  waveTime = 0
  kills = 0
  status: Match['status'] = 'playing'
  private entered = false
  private readonly ground: Fighter[] = []
  private readonly ranks: Ranks
  private readonly sentry: Sentry
  private readonly fire: Fireteam
  private readonly emit = (event: CombatEvent) => {
    this.events.push(event)
    if (event.target === 0 && event.damage) this.citadel.woundedAt = this.time
    if (event.type === 'death' && event.target !== undefined && event.target < 100) {
      this.ranks.fallen(event.target)
      if (event.target >= 50) this.kills++
      const c=this.citadel
      if (c.recovering && event.source===0 && event.target>=50 && event.target<80 && c.guns[event.target]) {
        c.pulse = Math.max(0,c.pulse-VENT_BONUS)
      }
    }
  }
  private readonly controller = new Controller(this.emit)
  private readonly constrain = (f: Fighter) => confine(f, this.citadel.brokenAt < 0)

  constructor(difficulty: Difficulty, random: () => number, spawn: Spawn = 'west') {
    this.citadel = {
      spawn, mounts: deploy(spawn), order: 'rally', phase: 'tower', pulse: defences[difficulty].window,
      plates: defences[difficulty].plates, shield: defences[difficulty].plates, recovering: false, woundedAt: -20, weak: null, reload: 0,
      launcher: true, guns:loadout(), tracers:[], rocket: null, impact: null, brokenAt: -1, burst: null, burner: null, resolution: null,
    }
    const skill = SKILL[difficulty]
    for (let id = 0; id < 100; id++) {
      const rider = id < 50, inner = id >= 80
      const kind = rider ? 'rider' : 'guard'
      const rank: Rank = id % 5 === 0 ? 2 : inner || id % 3 === 0 ? 1 : 0
      const escort = id >= 96
      const flank = id>=60 && id<80
      const x = escort ? [-2.65, -1.04, 1.04, 2.65][id-96] :
        inner ? (id%8 - 3.5)*1.92 : flank ? (id<70 ? -1 : 1)*(101 + (id%5)*3.6) : (id%10 - 4.5)*5.65
      const z = escort ? THRONE.z + (Math.abs(x)>2 ? 7.4 : 3.45) :
        inner ? -44 - Math.floor((id - 80) / 8) * 4 : flank ? -12+Math.floor(id%10/5)*5 : 2
      const base = rider ? 102 : escort ? 243 : inner ? (id%4 === 0 ? 213 : 148) : 165
      const armour = difficulty==='veteran' ? 1.07 : skill.hp
      const hp = !id ? 220 : Math.round(base * (1 + .12 * rank) * (rider ? 1 : armour))
      // Higher settings should never buff the player's entire army.
      const damage = rider ? .24 : escort ? .68 : inner ? .46 : .35
      const force = !id ? 1 : damage * (1 + .07 * rank) / ROLE[kind].damage
      const f = new Fighter(id, kind, x, z, Math.PI, difficulty, this.emit, { rank, hp, force }, undefined, this.constrain)
      if (inner) f.drill = 1
      this.actors.push(f)
    }
    for (const m of this.citadel.mounts) seat(m, this.actors)
    this.player = this.actors[0]
    // A separate, unarmed objective. Never pass this actor to Soldier or
    // resolve, even while the player's allies are swinging by the throne.
    this.actors.push(new Fighter(100, 'guard', THRONE.x, THRONE.z, Math.PI, difficulty, this.emit, undefined, 1, this.constrain))
    this.ranks = new Ranks(this.actors, random)
    this.fire = new Fireteam(this.citadel,this.actors,this.emit,random)
    this.sentry = new Sentry(this.citadel, this.actors, this.emit,random)
  }

  private command(order: NonNullable<Input['order']>) {
    const c = this.citadel
    if (order !== 'burner') {
      c.order = order
      return
    }
    if (c.brokenAt >= 0 || (c.burner && c.burner.state !== 'failed')) return
    let best = Infinity
    for (let first = 5; first < 50; first += 5) {
      const team = this.actors.slice(first, first + 5)
      const alive = team.filter(f => f.hp)
      if (!alive.length) continue
      const cost = Math.hypot(alive[0].x - PAD.x, alive[0].z - PAD.z) + (5 - alive.length) * 50
      if (cost < best) {
        best = cost
        c.burner = { ids: team.map(f => f.id), progress: 0, state: 'moving' }
      }
    }
  }

  private finish(resolution: NonNullable<Citadel['resolution']>) {
    const p = this.player, c = this.citadel
    this.status = resolution === 'fallen' ? 'defeat' : 'victory'
    c.resolution = resolution
    c.phase = resolution === 'fallen' ? 'lost' : 'won'
    this.emit({ type: this.status, source: 0, x: p.x, z: p.z, yaw: p.yaw })
  }

  private throne(input: Input, previous: number | null) {
    const p = this.player, ruler = this.actors[100]
    if (!this.entered && p.z >= BACK && p.z <= HALL_ENTRY && Math.abs(p.x) < HALL) {
      this.entered = true
      this.citadel.phase = 'hall'
      this.waveTime = 0
      this.emit({ type: 'wave', source: 0, x: p.x, z: p.z, yaw: p.yaw })
    }
    if (!this.entered || guardDetail(this.actors).length) return
    const x = ruler.x - p.x, z = ruler.z - p.z
    if (input.kick && p.ready && x*x + z*z <= 2.25 ** 2) return this.finish('captured')
    if (!p.attack || p.attack === 'kick' || p.phase !== 'active' || p.deflected) return
    const move = MOVES[p.attack]
    const start = previous ?? p.yaw + bladeYaw(move, 0)
    const end = p.yaw + bladeYaw(move, p.phaseT)
    if (!arcTouches(x, z, start, end, bladeReach(p.attack, p.phaseT, p.drawIn), .31)) return
    const yaw = heading(x, z)
    ruler.impulse(yaw, 4, .8, p.attack)
    ruler.die(p.attack)
    const contact = { source: 0, target: ruler.id, x: ruler.x, z: ruler.z, yaw, attack: p.attack, damage: 1 }
    this.emit({ type: 'hit', ...contact })
    this.emit({ type: 'death', ...contact })
    this.finish('killed')
  }

  private readonly tick = (dt: number, input: Input) => {
    const c = this.citadel, p = this.player
    if (this.status !== 'playing') {
      for (const f of this.actors) {
        f.begin(dt, false, false)
        if (f.action === 'guard') f.guard(false)
        if (f.id === 100 && f.hp) continue
        if (f.id < 50 && c.mounts[Math.floor(f.id / 5)].landedAt < 0) continue
        f.integrate(dt)
        f.measure(dt)
      }
      return
    }
    this.time += dt
    this.waveTime += dt
    if (p.hp && p.hp < 165 && this.time - c.woundedAt > 6) {
      p.hp = Math.min(165, p.hp + dt * 4.5)
    }
    if (input.order) this.command(input.order)
    const riding = c.mounts[0].landedAt < 0
    for (const m of c.mounts) {
      if (m.landedAt >= 0) continue
      ride(c, m, input, dt, this.time, this.actors)
      if (m.id === 0 && m.landedAt >= 0) this.emit({ type: 'wave', source: 0, x: p.x, z: p.z, yaw: p.yaw })
    }
    const walking = !riding && (c.spawn === 'ridge' || this.time - c.mounts[0].landedAt >= LANDING)
    const tower = c.brokenAt < 0
    const switching = !!c.guns[0]
    this.fire.update(dt,this.time,input)
    const armed = !!c.guns[0] || c.launcher
    const ground = this.ground
    ground.length = 0
    for (let i = 0; i < 100; i++) {
      const f = this.actors[i]
      if (i < 50) {
        const at = c.mounts[Math.floor(i / 5)].landedAt
        if (at < 0 || (at > 0 && this.time - at < LANDING)) continue
      }
      if (!f.hp && f.elapsed >= 2) continue
      ground.push(f)
      f.begin(dt, !i && input.holdCut && !armed, true)
    }
    if (walking && p.hp) {
      const capture = input.kick && !tower && Math.hypot(p.x - THRONE.x, p.z - THRONE.z) <= 2.25
      this.controller.tick(dt, {
        ...input, kick: input.kick && !capture, collar: !tower && !switching && !armed && input.collar,
        cut: !armed && input.cut, sweep: !armed && input.sweep, holdCut: !armed && input.holdCut,
      }, p, ground)
    }
    if (p.hp && (riding || walking)) this.fire.trigger(this.time,input)
    for (const f of ground) {
      if (f.hp && f.id && !this.fire.cover(dt,this.time,f)) this.ranks.tick(dt, c, this.time, f)
    }
    const previous = p.previousBlade
    for (const f of ground) f.integrate(dt)
    this.ranks.contact(dt, ground, this.emit)
    if (p.hp && tower) {
      this.sentry.tick(dt, this.time, input, riding || (walking && p.ready))
      if (c.brokenAt >= 0) this.waveTime = 0
    }
    if (!p.hp) this.finish('fallen')
    else if (!tower && walking) this.throne(input, previous)
  }

  step(dt: number, input: Input) {
    this.events.length = 0
    substeps(dt, input, this.tick)
  }
}
