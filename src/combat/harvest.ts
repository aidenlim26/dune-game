import { hostile, type CombatEvent, type Difficulty, type Harvest, type Input, type Kind, type Match } from '../shared.ts'
import { BLAST, FEEDS, GATE, HEART, RELOAD, RIDE_END, RUNOUT, SAFE, confine, shot, wingPosition } from './basin.ts'
import { resolve, separate } from './contact.ts'
import { Controller } from './controller.ts'
import { Fighter } from './fighter.ts'
import { arcTouches, clamp, heading } from './geometry.ts'
import { bladeReach, bladeYaw, MOVES, SKILL } from './moves.ts'
import { fightFront, Squad } from './rush.ts'
import { substeps } from './steps.ts'

const phases = { ride: 1, breach: 2, engine: 3, escape: 4 }

export class HarvestMatch implements Match {
  readonly harvest: Harvest = {
    phase: 'ride', disabled: null, feeds: [], openedBy: null, brokenAt: -1, landedAt: -1, rocket: null, reload: 0,
    strike: null, remaining: RUNOUT,
  }
  readonly waves = 4
  get wave() { return phases[this.harvest.phase] }
  time = 0
  waveTime = 0
  status: Match['status'] = 'playing'
  kills = 0
  readonly events: CombatEvent[] = []
  readonly actors: Fighter[] = []
  readonly player: Fighter
  private squad?: Squad
  private readonly wings: [Fighter, Fighter]
  private readonly patrol: { fighter: Fighter; station: number; slot: number }[] = []
  private captain?: Fighter
  private nextShell = 0
  private lateral = 0

  private readonly emit = (event: CombatEvent) => {
    this.events.push(event)
    if (event.type === 'death' && this.actors.some(a => a.id === event.target && hostile(a))) this.kills++
  }
  private readonly controller = new Controller(this.emit)

  constructor(private readonly difficulty: Difficulty, private readonly random: () => number) {
    this.player = this.spawn('rider', 0, 46, 0, 178)
    const wing = (side: number) => {
      const { x, z, yaw } = wingPosition(this.player, 0, side)
      return this.spawn('rider', x, z, yaw, 122)
    }
    this.wings = [wing(-1), wing(1)]
  }

  private spawn(kind: Kind, x: number, z: number, yaw: number, hp: number) {
    const health = kind === 'rider' ? hp : Math.round(hp * SKILL[this.difficulty].hp)
    const f = new Fighter(this.actors.length, kind, x, z, yaw, this.difficulty, this.emit, undefined, health, confine)
    this.actors.push(f)
    return f
  }

  private phase(next: Harvest['phase']) {
    this.harvest.phase = next
    this.waveTime = 0
  }

  private deploy() {
    const h = this.harvest
    const guard = (kind: Kind, x: number, station: number, hp: number, slot: number) => {
      const fighter = this.spawn(kind, x, station - 11, Math.PI, hp)
      this.patrol.push({ fighter, station, slot })
    }
    guard('heavy', 0, -3.2, 149, 0)
    guard('guard', -4.8, -4.6, 105, 1)
    guard('guard', 4.8, -4.6, 105, 2)
    if (h.disabled === 'guns') {
      guard('heavy', -5.7, -11.1, 133, 1)
      guard('guard', 5.7, -11.1, 116, 2)
    }
  }

  private land() {
    const h = this.harvest, p = this.player
    this.phase('breach')
    h.landedAt = this.time
    this.nextShell = this.time + 2.4
    p.vx = p.vz = 0
    const squad = this.squad = new Squad(p, this.random, this.wings)
    for (const { fighter, slot } of this.patrol) {
      const front = squad.fronts[slot]
      fighter.yaw = heading(front.rider.x - fighter.x, front.rider.z - fighter.z)
      squad.defend(fighter, front, this.time, .85 + slot * .18)
    }
    this.emit({ type: 'wave', source: p.id, x: p.x, z: p.z, yaw: p.yaw })
  }

  private ride(dt: number, input: Input) {
    const p = this.player, h = this.harvest
    const x = p.x, z = p.z
    this.lateral += (input.right * 8.8 - this.lateral) * (1 - Math.exp(-6.2 * dt))
    p.x = clamp(x + this.lateral * dt, -11.5, 11.5)
    p.z = Math.max(RIDE_END, z - dt * (7.4 + input.forward * 4.2))
    p.vx = (p.x - x) / dt
    p.vz = (p.z - z) / dt
    p.yaw = input.yaw
    for (const [i, wing] of this.wings.entries()) {
      const pose = wingPosition(p, this.time, i ? 1 : -1)
      wing.x = pose.x
      wing.z = pose.z
      wing.yaw = pose.yaw
    }
    // A late hit leaves the patrol deeper in the bay when the riders land.
    for (const { fighter, station } of this.patrol) {
      const next = Math.min(station, fighter.z + 3.86 * dt)
      fighter.vz = (next - fighter.z) / dt
      fighter.z = next
      fighter.moveYaw = Math.PI
    }
    h.reload = Math.max(0, h.reload - dt)
    if (!h.disabled && !h.rocket && !h.reload && (input.cut || input.sweep)) {
      h.rocket = shot(p, input, this.time)
      h.reload = RELOAD
      this.emit({ type: 'launch', source: 0, ...h.rocket.start, yaw: p.yaw })
    }
    const rocket = h.rocket
    if (rocket && this.time - rocket.fired >= rocket.duration) {
      h.rocket = null
      if (rocket.hit) {
        h.disabled = rocket.hit
        h.brokenAt = this.time
        this.deploy()
      }
      this.emit({ type: rocket.hit ? 'rupture' : 'miss', source: 0, ...rocket.end, yaw: p.yaw })
    }
    if (h.disabled && p.z <= RIDE_END && this.time - h.brokenAt >= .54) this.land()
  }

  private bombard() {
    const h = this.harvest, p = this.player
    if (h.disabled === 'guns' || h.phase !== 'breach') return
    if (!h.strike && this.time >= this.nextShell) {
      h.strike = { x: p.x + p.vx * .22, z: p.z + p.vz * .22, at: this.time + 1.86 }
    }
    const s = h.strike
    if (!s || this.time < s.at) return
    this.emit({ type: 'shell', source: 0, x: s.x, z: s.z, yaw: p.yaw })
    h.strike = null
    this.nextShell = this.time + 2.8
    const d = Math.hypot(p.x - s.x, p.z - s.z)
    if (d >= BLAST || p.evading || !p.hp) return
    const yaw = heading(p.x - s.x, p.z - s.z)
    p.hp = Math.max(0, p.hp - Math.round((39 - d * 4) * SKILL[this.difficulty].hp))
    p.impulse(yaw, 9, .68)
    if (!p.hp) p.die()
    else p.stagger(.3)
  }

  private advanceMission(dt: number) {
    const h = this.harvest, p = this.player
    if (h.phase === 'breach' && p.z < GATE && Math.abs(p.x) < 8) {
      this.phase('engine')
      h.strike = null
      const boss = this.captain = this.spawn('captain', 0, -26, Math.PI, 253)
      const squad = this.squad!
      squad.defend(boss, squad.fronts[0], this.time, .57, true).brace(this.time + .75)
      this.emit({ type: 'wave', source: boss.id, x: boss.x, z: boss.z, yaw: boss.yaw })
    }
    if (h.phase === 'engine') {
      if (!h.openedBy && this.captain?.hp === 0) h.openedBy = 'captain'
      if (!p.attack || p.attack === 'kick' || p.phase !== 'active' || p.deflected) return
      const move = MOVES[p.attack]
      const start = p.previousBlade ?? p.yaw + bladeYaw(move, 0)
      const end = p.yaw + bladeYaw(move, p.phaseT)
      const reach = bladeReach(p.attack, p.phaseT, p.drawIn)
      const touches = ({ x, z, radius }: typeof HEART) => arcTouches(x - p.x, z - p.z, start, end, reach, radius)
      if (!h.openedBy) {
        const i = FEEDS.findIndex(touches)
        if (i < 0 || h.feeds.includes(i)) return
        h.feeds.push(i)
        if (h.feeds.length === FEEDS.length) h.openedBy = 'feeds'
        this.emit({ type: 'feed', source: 0, x: FEEDS[i].x, y: 1.35, z: FEEDS[i].z, yaw: p.yaw })
      } else if (touches(HEART)) {
        this.phase('escape')
        p.sandCooldown = 0
        this.emit({ type: 'sabotage', source: 0, x: HEART.x, y: 1.32, z: HEART.z, yaw: p.yaw })
      }
    } else if (h.phase === 'escape') {
      h.remaining = Math.max(0, h.remaining - dt)
      if (!h.remaining) p.die()
      else if (p.z >= SAFE) this.status = 'victory'
    }
  }

  private readonly tick = (dt: number, input: Input) => {
    const live = this.status === 'playing'
    if (live) {
      this.time += dt
      this.waveTime += dt
    }
    if (this.harvest.phase === 'ride') {
      if (live) this.ride(dt, input)
      return
    }
    for (const f of this.actors) f.begin(dt, live && f === this.player && input.holdCut, live)
    const p = this.player
    if (live) {
      if (this.wave !== 2 || this.waveTime >= .51) this.controller.tick(dt, input, p, this.actors)
      const squad = this.squad!
      squad.tick(dt, this.time, this.actors)
      for (const front of squad.fronts) fightFront(dt, this.time, front, this.actors, squad)
    }
    for (const f of this.actors) f.integrate(dt)
    separate(this.actors)
    for (const f of this.actors) f.measure(dt)
    if (!live) return
    resolve(this.actors, this.emit)
    this.bombard()
    if (p.hp > 0) this.advanceMission(dt)
    if (!p.hp) this.status = 'defeat'
    if (this.status !== 'playing') this.emit({ type: this.status, source: 0, x: p.x, z: p.z, yaw: p.yaw })
  }

  step(dt: number, input: Input) {
    this.events.length = 0
    substeps(dt, input, this.tick)
  }
}
