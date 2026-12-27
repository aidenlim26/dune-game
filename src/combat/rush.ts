import type { Kind } from '../shared.ts'
import { Fighter, type Notify } from './fighter.ts'
import { heading } from './geometry.ts'
import { SKILL } from './moves.ts'
import { Opponent } from './opponent.ts'
import { Wing } from './wing.ts'

/** The attack window belongs to the rider under pressure. Changing targets
 * cannot reset the gap or stop two distant fights from running together. */
export function createFront(rider: Fighter, opponents: Opponent[] = []) {
  return { rider, opponents, strikeAt: 0 }
}
export type Front = ReturnType<typeof createFront>

const distance = (a: Fighter, b: Fighter) => Math.hypot(a.x - b.x, a.z - b.z)

interface Defender {
  ai: Opponent
  front: Front
  reconsiderAt: number
}

export class Squad {
  readonly fronts: Front[]
  readonly opponents: Opponent[] = []
  private readonly wings: Wing[] = []
  private readonly defenders: Defender[] = []

  constructor(player: Fighter, private readonly random: () => number, pair?: [Fighter, Fighter]) {
    this.fronts = [createFront(player)]
    if (pair) {
      const [left, right] = pair
      this.fronts.push(createFront(left), createFront(right))
      this.wings.push(new Wing(left, -1, random), new Wing(right, 1, random))
    }
  }

  defend(f: Fighter, front: Front, now: number, delay: number, trial = false) {
    const ai = new Opponent(f, front.rider, now, delay, this.random, trial)
    this.defenders.push({ ai, front, reconsiderAt: now + 1.2 })
    this.opponents.push(ai)
    return ai
  }

  private focus(defender: Defender, now: number) {
    const f = defender.ai.fighter
    // Finish the current line. Never steer a committed swing onto a new rider.
    const current = defender.front
    if (f.action === 'attack') return
    if (current.rider.hp > 0 && (now < defender.reconsiderAt || f.riposte > 0)) return
    defender.reconsiderAt = now + 0.2
    let best = Infinity
    for (const front of this.fronts) {
      const rider = front.rider
      if (rider.hp <= 0 || rider.evading) continue
      const gap = distance(f, rider)
      const attacking = rider.phase === 'windup' && gap < 2.55 &&
        Math.cos(heading(f.x - rider.x, f.z - rider.z) - rider.yaw) > 0.45
      let crowd = 0
      for (const other of this.defenders) {
        if (other !== defender && other.ai.fighter.hp > 0 && other.front === front) crowd++
      }
      // Stick to a close duel. An unopposed rider or a blade about to land
      // can pull a second soldier away from a crowded flank.
      const score = gap + crowd * 0.9 - (current === front ? 1.3 : 0) - (attacking ? 1.7 : 0)
      if (score < best) {
        best = score
        defender.front = front
      }
    }
  }

  /** Even with distinct targets, two nearby blades can both reach a bystander.
   * Leave room for a staggered rider to recover when the fights converge. */
  wouldOverlap(f: Fighter, target: Fighter) {
    for (const { rider } of this.fronts) {
      if (rider.hp <= 0 || rider.evading || distance(f, rider) > 2.85) continue
      if (rider !== target && rider.action === 'stagger') return true
      for (const { fighter: other } of this.opponents) {
        if (other.phase !== 'windup' && other.phase !== 'active') continue
        if (!other.deflected && !other.contacted.has(rider.id) && distance(other, rider) <= 2.85) return true
      }
    }
    return false
  }

  tick(dt: number, now: number, actors: readonly Fighter[]) {
    for (const wing of this.wings) wing.tick(dt, now, actors)
    for (const front of this.fronts) front.opponents.length = 0
    for (const defender of this.defenders) {
      if (defender.ai.fighter.hp <= 0) continue
      this.focus(defender, now)
      defender.front.opponents.push(defender.ai)
    }
  }
}

/** One line on open sand. No scripted damage, player movement or wave changes. */
export class Rush extends Squad {
  constructor(player: Fighter, random: () => number, emit: Notify) {
    const rider = (side: -1 | 1) =>
      new Fighter(side < 0 ? 1 : 2, 'rider', side * 2.8, 4.3, 0, player.difficulty, emit)
    const left = rider(-1), right = rider(1)
    super(player, random, [left, right])

    const defend = (kind: Exclude<Kind, 'rider'>, x: number, z: number, front: Front) => {
      const id = this.opponents.length + 3
      const target = front.rider
      const yaw = heading(target.x - x, target.z - z)
      const f = new Fighter(id, kind, x, z, yaw, player.difficulty, emit)
      const ai = this.defend(f, front, 0, 0.6)
      if (kind === 'captain') ai.brace(0.74)
    }
    const [center, west, east] = this.fronts
    defend('captain', 0, -0.8, center)
    defend('heavy', -3.1, -1.45, west)
    defend('heavy', 3.1, -1.45, east)
    defend('guard', -5.1, -1.55, west)
    defend('guard', 5.1, -1.7, east)
  }
}

export function fightFront(dt: number, time: number, front: Front, actors: Fighter[], squad?: Squad) {
  const { rider, opponents } = front
  if (rider.hp <= 0) return
  // Fighters may close, defend and flank together. Don't start another
  // windup while a live edge can still hit, or pile onto a stunned rider.
  // Only the fighter who earned a parry may cash it in during that recoil.
  let open = time >= front.strikeAt
  for (const enemy of opponents) {
    enemy.observe(time, rider)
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
      const brokenBind = rider.hitAttack === 'kick' && enemy.fighter.contacted.has(rider.id)
      const counter = (rider.bladeClash || brokenBind) && enemy.fighter.riposte > 0
      if (!counter && (rider.progress < 0.75 || enemy.fighter.riposte > 0)) continue
    }
    if (squad && rider.evading) continue
    const score = enemy.priority(time)
    if (score < best && !squad?.wouldOverlap(enemy.fighter, rider)) {
      primary = enemy
      best = score
    }
  }
  for (const enemy of opponents) {
    const strike = enemy.tick(dt, time, primary === enemy, open, actors)
    if (strike) {
      const spacing = rider.difficulty === 'recruit' ? 1 : 0.68
      front.strikeAt = time + SKILL[rider.difficulty].gap * spacing
    }
  }
}
