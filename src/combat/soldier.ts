import { companion, opposed, SAND_COOLDOWN, type Attack } from '../shared.ts'
import { BladeReads } from './reads.ts'
import type { Fighter } from './fighter.ts'
import { clamp, heading, signedAngle, smooth, steer } from './geometry.ts'
import { BURROW_COST, BURROW_TIME, MOVES, ROLE, ROLL_COST, SKILL } from './moves.ts'
import type { Order } from './orders.ts'

/** Formation chooses the opponent and grants the opening. Each soldier
 * reads that opponent's visible actions and commits through Fighter. */
export class Soldier {
  private readonly reads: BladeReads
  private readonly rank
  private readonly reaction
  private readonly defense
  private readonly tempo
  private readonly diveAt
  private side: number
  private target?: Fighter
  private noticed = -1
  private previousHigh = -Infinity
  private lastCounter?: Attack
  private guardUntil = 0
  private strikeAt = 0
  private resting = false
  private plan?: Attack
  private last?: Attack

  constructor(readonly fighter: Fighter, private readonly random: () => number, private readonly reserve = false) {
    const f = fighter
    this.reads = new BladeReads(f, random)
    const rider = f.kind === 'rider'
    const skill = SKILL[f.difficulty]
    this.rank = f.rank ?? 0
    this.reaction = skill.reaction + (rider ? 0.09 : 0) + random() * 0.065 - this.rank * 0.021
    this.defense = ((rider ? 0.26 : ROLE[f.kind].defense) + this.rank * 0.07) * skill.defense
    this.tempo = (0.9 + random() * 0.35 - this.rank * 0.09) * skill.gap
    this.side = random() < 0.5 ? -1 : 1
    this.diveAt = 0.7 + random() * 0.9
  }

  // Up to three volunteers in the first clash. The preceding dive's
  // cooldown records the commitment even if that rider has already fallen.
  private dive(now: number, actors: readonly Fighter[], target: Fighter, d: number, aim: number) {
    const f = this.fighter
    if (!companion(f) || now < this.diveAt || now > 4.5 || d < 3 || d > 7.1 ||
        f.sandCooldown > 0 || f.stamina < BURROW_COST + 12) return false
    let divers = 0
    for (const a of actors) {
      if (!companion(a) || a.sandCooldown <= 0) continue
      if (a.sandCooldown > SAND_COOLDOWN - 0.21 || ++divers >= 3) return false
    }
    // Allow for an approaching rank. A turn or stop can spoil the attack
    // after launch. Fighter owns both the landing and the automatic rise.
    const closing = target.vx * Math.sin(aim) + target.vz * Math.cos(aim)
    const forward = clamp(d - 1.12 - clamp(closing * 0.5, -0.4, 1.35), 0.8, 5.5)
    const across = this.side * (0.4 + this.random() * 0.32)
    f.burrow(aim - Math.atan2(across, forward), Math.hypot(forward, across),
      aim + Math.atan2(across, 1.12))
    const rise = MOVES.rise
    this.strikeAt = now + BURROW_TIME + rise.windup + rise.active + rise.recover + 0.32 * this.tempo
    return true
  }

  private defend(now: number, target: Fighter, d: number, aim: number) {
    const f = this.fighter
    const attack = target.attack
    if (!attack || target.sequence === this.noticed || target.elapsed < this.reaction ||
        target.phase === 'recover' || target.deflected || target.contacted.has(f.id)) return
    const move = MOVES[attack]
    if (d > move.reach + move.lunge + 0.5 ||
        Math.abs(signedAngle(aim + Math.PI - target.yaw)) > 0.48 + Math.abs(move.sweep) * Math.PI / 180) return
    this.noticed = target.sequence
    const chance = this.defense + Math.min(0.14, 0.07 * f.consecutiveHits)
    const learned = target.id === 0 && attack === 'overhead' && now - this.previousHigh < 1.65 &&
      f.difficulty !== 'recruit'
    if (attack === 'overhead' && target.id === 0) this.previousHigh = now
    if (this.random() >= (learned ? .9 : Math.min(chance, 0.86))) return
    if (learned || (target.id === 0 && target.bait && this.random() < .62)) {
      f.coverHigh(target, learned && (this.rank > 0 || this.random() < .55))
      this.guardUntil = now + Math.max(0, target.releaseIn) + move.active + .05
      return
    }
    const mobile = f.kind === 'captain' || f.kind === 'rider'
    if (mobile && f.stamina >= ROLL_COST + 15 && target.releaseIn < 0.3 &&
        (attack === 'kick' || attack === 'heavy' || attack === 'overhead')) {
      f.roll(aim + this.side * 1.58)
      this.side *= -1
    } else if (attack !== 'kick' && attack !== 'rise') {
      const timed = this.random() < (f.kind === 'captain' ? 0.58 : 0.1) + this.rank * 0.08
      f.guard(true, timed)
      this.guardUntil = now + target.releaseIn + move.active + 0.05
    }
  }

  private choose(target: Fighter, d: number): Attack {
    const f = this.fighter
    const roll = this.random()
    const braced = target.action === 'guard' && target.elapsed > 0.35
    if (braced && this.last !== 'kick') return roll < (f.difficulty === 'legend' ? .86 : .64) ? 'kick' : 'heavy'
    if (f.kind === 'guard' && !this.last) {
      if (this.reserve && d < 2.25 && roll < .45) return d < 1.62 ? 'cut' : 'sweep'
      return 'thrust'
    }
    const crossing = Math.abs((target.x - f.x) * target.vz - (target.z - f.z) * target.vx) > 1.65 * d
    if (crossing && this.last !== 'sweep') return 'sweep'
    if (f.kind === 'heavy') {
      if (d < 1.58 && this.last !== 'kick' && roll < 0.24) return 'kick'
      if (roll < 0.52 && this.last !== 'overhead') return 'overhead'
      return roll < 0.8 && this.last !== 'heavy' ? 'heavy' : 'sweep'
    }
    if (f.kind === 'guard') {
      if (roll < 0.5 && this.last !== 'thrust') return 'thrust'
      return roll > 0.79 ? 'overhead' : 'cut'
    }
    if (f.kind === 'captain') {
      if (roll < 0.3 && this.last !== 'thrust') return 'thrust'
      if (roll < 0.58 && this.last !== 'collar') return 'collar'
      return d < 1.5 && this.last !== 'reverse' ? 'reverse' : 'cut'
    }
    if (roll < 0.28 && this.last !== 'sweep') return 'sweep'
    if (roll < 0.48 && this.last !== 'collar') return 'collar'
    if (roll < 0.66 && this.last !== 'thrust') return 'thrust'
    return d < 1.45 && roll < 0.84 ? 'reverse' : 'cut'
  }

  private strike(now: number, target: Fighter, d: number, aim: number) {
    const f = this.fighter
    const counter = f.riposte > 0
    if (counter) {
      if (d > 1.56) this.plan = 'thrust'
      else if (f.kind === 'captain') {
        const close = d < 1.28
        const preferred = close ? 'reverse' : 'collar'
        this.plan = this.lastCounter === preferred ? (close ? 'collar' : 'cut') : preferred
      } else this.plan = 'cut'
    }
    this.plan ??= this.choose(target, d)
    if (!counter && f.stamina < MOVES[this.plan].cost) this.plan = 'cut'
    const move = MOVES[this.plan]
    const reach = move.reach + move.lunge + (counter ? 0.14 : 0.04)
    if (d > reach || (!counter && f.stamina < move.cost)) return false

    const blind = target.id === 0 && Math.abs(signedAngle(aim + Math.PI - target.yaw)) > 1.2
    f.strike(this.plan, { additionalWarning: blind ? .23 : this.reads.tempo() })
    if (counter) this.lastCounter = this.plan
    this.last = this.plan
    this.plan = undefined
    const pause = f.kind === 'rider' ? 0.74 : f.kind === 'captain' ? 0.16 : 0.3
    this.strikeAt = now + f.releaseIn + move.active + move.recover + (pause + this.random() * 0.46) * this.tempo
    if (this.random() < 0.45) this.side *= -1
    return true
  }

  private walk(actors: readonly Fighter[], order: Order, speed: number, vx: number, vz: number) {
    const f = this.fighter
    for (const ally of actors) {
      if (ally === f || ally.hp <= 0 || opposed(ally, f) || ally.submerged) continue
      const x = f.x - ally.x, z = f.z - ally.z
      const space = ally.id === 0 ? 1.85 : order.advancing ? 1.02 : 1.32
      if (x * x + z * z >= space * space) continue
      const d = Math.hypot(x, z)
      const push = (space - d) * 3.6 / Math.max(0.01, d)
      vx += x * push
      vz += z * push
    }
    const scale = Math.min(1, speed / Math.max(0.001, Math.hypot(vx, vz)))
    f.velocity(vx * scale, vz * scale)
  }

  tick(dt: number, now: number, actors: readonly Fighter[], order: Order): void {
    const f = this.fighter
    if (f.hp <= 0) return
    const marching = order.advancing && f.action === 'idle'
    const weight = Number(marching)
    const drill = f.drill ?? weight
    f.drill = drill + clamp(weight - drill, -dt * 6, dt * 6)
    f.level = f.kind === 'guard' ? smooth((now - 0.45) / 0.55) : 0
    const target = order.target ?? undefined
    if (target?.id === 0) {
      const cover = this.reads.respond(target, now, Math.hypot(f.x - target.x, f.z - target.z))
      if (cover) {
        this.plan = undefined
        this.guardUntil = now + cover
      }
    }
    if (!f.ready && f.action !== 'attack') return
    if (target && (target.hp <= 0 || !opposed(f, target) || target.submerged)) {
      // The travel destination can still follow a hidden mark between
      // formation reviews. Keep the last heading until a fresh sighting.
      this.target = undefined
      if (now >= this.guardUntil) f.guard(false)
      return
    }
    const dx = order.x - f.x, dz = order.z - f.z
    const x = target ? target.x - f.x : dx, z = target ? target.z - f.z : dz
    const d = Math.hypot(x, z)
    const aim = d > 0.001 ? heading(x, z) : f.yaw
    if (!f.ready) {
      // No retargeting a committed swing. Leave the last third of the
      // windup and the entire release open to a sidestep.
      if (target && target === this.target && f.attack) {
        const winding = f.phase === 'windup' && f.phaseT < 0.65
        if (winding || f.phase === 'recover') {
          const lead = order.brace && winding && f.attack==='thrust' && target.sprinting
            ? Math.min(.25, f.releaseIn+.04) : 0
          const point = lead ? heading(x+lead*target.vx,z+lead*target.vz) : aim
          f.yaw = steer(f.yaw, point, dt * 3.6)
        }
        if (winding && !target.evading && d > 0.01) {
          // Keep weight moving into a long windup, then plant for the lunge.
          const move = MOVES[f.attack]
          const gap = d - (move.reach + move.lunge - 0.13)
          const speed = clamp(gap * 4, 0, Math.min(order.speed, 1.35))
          f.velocity(speed * x / d, speed * z / d)
        }
      }
      return
    }
    if (target !== this.target) {
      this.target = target
      this.noticed = -1
      this.plan = undefined
      this.strikeAt = Math.max(this.strikeAt, now + this.reaction)
    }
    const face = marching && d > 3 && Math.hypot(dx, dz) > 0.1 ? heading(dx, dz) : aim
    f.yaw = steer(f.yaw, face, dt * (5.6 + this.rank * 0.7))
    this.resting = f.stamina < (this.resting ? 40 : 17)
    if (this.resting || now >= this.guardUntil || f.riposte > 0) f.guard(false)
    const angle = Math.abs(signedAngle(aim - f.yaw))
    if (target && angle < 1 && !this.resting && f.action === 'idle' && !f.riposte) {
      this.defend(now, target, d, aim)
      if (!f.ready) return
    }
    const waiting = !order.mayAttack || f.action === 'guard' ||
      ((this.resting || now < this.strikeAt) && !f.riposte)
    if (!waiting && target && angle < 0.34 && !target.evading &&
        target.action !== 'burrow' && target.action !== 'roll') {
      if (this.dive(now, actors, target, d, aim)) return
      if (order.brace && target.sprinting && d>2.65 && !f.riposte && f.stamina>=MOVES.thrust.cost) {
        // Telegraph an early thrust into the runner's path. Predict on
        // visible velocity alone. The regular blade sweep still has to hit.
        const horizon = f.windup('thrust') + MOVES.thrust.active*.45
        const cross = (x*target.vz-z*target.vx)/d
        const closing = -(x*target.vx+z*target.vz)/d
        const gap = d-closing*horizon
        if (closing>4 && Math.abs(cross*horizon)<.85 && gap<=MOVES.thrust.reach+MOVES.thrust.lunge) {
          this.plan = 'thrust'
          if (this.strike(now,target,gap,aim)) return
        }
      }
      if (d < 2.65 && this.strike(now, target, d, aim)) return
    }

    let speed = Math.min(order.speed, ROLE[f.kind].speed)
    if (marching && f.kind === 'guard') speed = Math.min(speed, 1.7 + f.level * 0.55)
    if (f.action === 'guard') speed = Math.min(speed, 1.8)
    let vx = dx * 3.2, vz = dz * 3.2
    if (target && d > 0.01 && d < 2.85 && (!marching || this.resting)) {
      const hold = f.action === 'guard' || f.kind === 'heavy'
      const range = this.resting ? 2.65 : !order.mayAttack ? 2.32 :
        waiting ? (hold ? 1.55 : 1.94) : 1.16
      const advance = clamp((d - range) * 3.4, -2, speed)
      const across = hold ? 0 : this.side * (order.flank ? 1.15 : waiting ? 0.66 : 0.29)
      vx = (advance * x - across * z) / d
      vz = (advance * z + across * x) / d
    }
    this.walk(actors, order, speed, vx, vz)
  }
}
