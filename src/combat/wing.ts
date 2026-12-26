import { companion, hostile } from '../shared.ts'
import type { Fighter } from './fighter.ts'
import { clamp, heading, signedAngle, steer } from './geometry.ts'
import { BURROW_COST, MOVES, ROLE } from './moves.ts'

const gap = (a: Fighter, b: Fighter) => Math.hypot(a.x - b.x, a.z - b.z)

/** One rider on each flank. Only positions, visible actions and the seeded
 * stream inform decisions. The fighter owns all travel and blade contacts. */
export class Wing {
  private opening = true
  private mark?: Fighter
  private strikeAt = 0
  private guardUntil = 0
  private seen?: Fighter
  private sequence = 0
  private resting = false
  private strokes = 0

  constructor(
    readonly fighter: Fighter, private readonly side: -1 | 1, private readonly random: () => number,
  ) {}

  private choose(actors: readonly Fighter[], player?: Fighter) {
    const f = this.fighter
    const partner = actors.find(a => a !== f && companion(a) && a.hp > 0)
    let best = Infinity
    let target: Fighter | undefined
    for (const foe of actors) {
      if (!hostile(foe) || foe.hp <= 0 || foe.kind === 'captain') continue
      if (player && gap(player, foe) < 2.35) continue
      const d = gap(f, foe)
      // Both wings make the same ownership decision, even when a guard
      // crosses the centre. A fallen partner leaves the far flank open.
      if (partner) {
        const margin = d - gap(partner, foe) - this.side * clamp(foe.x, -1, 1)
        if (margin > 0 || (margin === 0 && this.side > 0)) continue
      }
      const score = d - (foe === this.mark ? 1.25 : 0)
      if (score < best) {
        target = foe
        best = score
      }
    }
    return target
  }

  private enter(now: number, aim: number, distance: number) {
    const f = this.fighter
    if (!this.opening) return false
    if (now > 0.4 || distance < 2.5 || f.sandCooldown > 0 || f.stamina < BURROW_COST) {
      this.opening = false
      return false
    }
    if (this.side > 0 && now < 0.19) return false
    this.opening = false
    // Cut diagonally out of the sand. The second blade catches a closing
    // opponent but falls short if they hold their ground.
    const back = this.side < 0 ? 1.44 : 2.3 + this.random() * 1.2
    const forward = clamp(distance - back, 0.65, 5.55)
    const across = this.side * 0.52
    f.burrow(aim - Math.atan2(across, forward), Math.hypot(forward, across),
      aim + Math.atan2(across, distance - forward))
    return true
  }

  private defend(now: number, target: Fighter, distance: number) {
    const f = this.fighter
    if (!target.attack || target.phase !== 'windup' || target.elapsed < 0.2 ||
        (target === this.seen && this.sequence === target.sequence)) return
    const move = MOVES[target.attack]
    if (distance > move.reach + move.lunge + 0.44 ||
        Math.abs(signedAngle(heading(f.x - target.x, f.z - target.z) - target.yaw)) > 1) return
    this.seen = target
    this.sequence = target.sequence
    if (f.stamina < 20 || this.random() > (this.side < 0 ? 0.43 : 0.64)) return
    f.guard(true, false)
    this.guardUntil = now + target.releaseIn + move.active
  }

  private strike(now: number, distance: number) {
    const f = this.fighter
    const attack = this.side < 0 ? (this.strokes % 2 ? 'cut' : 'sweep') :
      (this.strokes % 2 ? 'reverse' : 'collar')
    const move = MOVES[attack]
    // Close another step before a sweeping attack in open play. A landed
    // rise already plants the opponent in the follow-through.
    const inside = this.side < 0 && f.ready ? 0.19 : 0.04
    if (distance > move.reach + move.lunge - inside || (f.stamina < move.cost && !f.riposte)) return false
    f.strike(attack)
    this.strokes++
    this.strikeAt = now + f.releaseIn + move.active + move.recover + 0.77 + this.random() * 0.67
    return true
  }

  private walk(vx: number, vz: number, actors: readonly Fighter[]) {
    const f = this.fighter
    for (const ally of actors) {
      if (ally === f || hostile(ally) || ally.hp <= 0) continue
      const d = gap(f, ally)
      const space = ally.id === 0 ? 2.5 : 1.9
      if (d < space && d > 0) {
        const force = (space - d) * 3.8 / d
        vx += (f.x - ally.x) * force
        vz += (f.z - ally.z) * force
      }
    }
    const speed = f.action === 'guard' ? 2.3 : ROLE.rider.speed
    const scale = speed / Math.max(speed, Math.hypot(vx, vz))
    f.velocity(vx * scale, vz * scale)
  }

  tick(dt: number, now: number, actors: readonly Fighter[]): void {
    const f = this.fighter
    if (f.hp <= 0 || (!f.ready && f.action !== 'attack')) return
    const player = actors.find(a => a.id === 0)
    if (f.ready) this.mark = this.choose(actors, player)
    const target = this.mark
    if (!target || target.hp <= 0) {
      if (!f.ready) return
      f.guard(false)
      // Cover the outside of the duel without crowding the player's blade.
      const foe = actors.find(a => hostile(a) && a.hp > 0)
      if (foe) f.yaw = steer(f.yaw, heading(foe.x - f.x, foe.z - f.z), dt * 5)
      if (player) this.walk((player.x + this.side * 3.4 - f.x) * 1.6, player.z - 1.5 - f.z, actors)
      return
    }

    const d = gap(f, target)
    const aim = heading(target.x - f.x, target.z - f.z)
    if (!f.ready) {
      if (f.phase === 'recover' || (f.phase === 'windup' && f.phaseT < 0.64)) {
        f.yaw = steer(f.yaw, aim, dt * 4)
      }
      // Use the same recovery window as a player. Never chain against a
      // replacement target, after a miss or into a duel the player took over.
      if (f.attack === 'rise' && f.phase === 'recover' && f.phaseT >= 0.5 &&
          f.contacted.has(target.id) && target.action === 'stagger' &&
          Math.abs(signedAngle(aim - f.yaw)) < 0.35 && this.choose(actors, player) === target) {
        this.strike(now, d)
      }
      return
    }
    f.yaw = steer(f.yaw, aim, dt * 7)
    if (this.enter(now, aim, d)) return
    this.resting = f.stamina < (this.resting ? 38 : 17)
    const aligned = Math.abs(signedAngle(aim - f.yaw)) < 0.35
    if (this.resting || now >= this.guardUntil || f.riposte > 0) f.guard(false)
    if (aligned && !this.resting) this.defend(now, target, d)

    const waiting = this.resting || f.action === 'guard' || (now < this.strikeAt && f.riposte <= 0)
    if (!waiting && aligned && !target.evading && this.strike(now, d)) return

    if (d < 0.01) return
    // The left wing slips diagonally away. The right plants the blade
    // in the attack line, staying close enough to answer a block.
    const hold = f.action === 'guard' && this.side > 0
    const standOff = hold ? 1.48 : waiting ? 2.2 : 1.17
    const forward = clamp((d - standOff) * 3, -1.8, ROLE.rider.speed)
    const lateral = hold ? 0 : this.side * (this.strokes % 2 ? -1 : 1) * (waiting ? 1.15 : 0.55)
    const x = (target.x - f.x) / d, z = (target.z - f.z) / d
    this.walk(x * forward - z * lateral, z * forward + x * lateral, actors)
  }
}
