import type { Attack } from '../shared.ts'
import type { Fighter } from './fighter.ts'
import { clamp, heading, signedAngle, steer } from './geometry.ts'
import { MOVES, ROLE, ROLL_COST, SKILL } from './moves.ts'

/**
 * The opponent sees a sampled position and visible animation, never inputs.
 * Once the player dives the enemy commits toward that last position. Walking
 * behind a fighter briefly breaks sight, then footsteps turn them around.
 */
export class Opponent {
  private seeAt = 0
  private lastSight = -1
  private canSee = false
  private noticedAttack = -1
  private guarding = false
  private canKick = false
  private flanking = false
  private braceAfter = 0
  private braceUntil = 0
  private defensiveUntil = 0
  private advanceAfter: number
  private plan: Attack | null = null
  private x: number
  private z: number
  private side: number
  private pivotAt: number
  private strikes = 0
  private readonly role
  private readonly skill

  constructor(
    readonly fighter: Fighter, player: Fighter, now: number, delay: number,
    private readonly random: () => number,
  ) {
    this.x = player.x
    this.z = player.z
    this.side = fighter.id % 2 ? -1 : 1
    this.pivotAt = now + 1.7 + random()
    this.advanceAfter = now + delay
    this.role = ROLE[fighter.kind]
    this.skill = SKILL[fighter.difficulty]
  }

  private defend(now: number, player: Fighter, distance: number) {
    const f = this.fighter
    // One decision per visible windup. Missing this read cannot turn into an
    // instant parry on a later tick of the same swing.
    if (player.attack === null || player.attack === 'rise' || player.phase === 'recover' ||
        player.elapsed < this.skill.reaction || player.sequence === this.noticedAttack ||
        distance > 2.95) return
    this.noticedAttack = player.sequence
    if (!f.ready || now < this.defensiveUntil || f.stamina < 8) return
    const pressure = Math.min(0.24, f.consecutiveHits * 0.12)
    if (this.random() >= this.role.defense * this.skill.defense + pressure) return
    const strong = player.attack === 'heavy' || player.attack === 'overhead' || player.attack === 'kick'
    if (f.kind === 'captain' && f.stamina >= ROLL_COST &&
        (strong || (player.attack === 'thrust' && this.random() < 0.5))) {
      f.roll(f.yaw + this.side * 1.88)
      this.side *= -1
      this.advanceAfter = now + 0.5
    } else {
      const parry = f.kind === 'captain' && this.random() < 0.38
      f.guard(true, parry)
      this.defensiveUntil = now + (strong ? 0.44 : 0.27) + this.random() * 0.09
    }
  }

  observe(now: number, player: Fighter) {
    const f = this.fighter
    if (now < this.seeAt || f.hp <= 0) return
    this.seeAt = now + 0.085 + this.random() * 0.046
    const dx = player.x - f.x
    const dz = player.z - f.z
    const distance = Math.hypot(dx, dz)
    const angle = Math.abs(signedAngle(heading(dx, dz) - f.yaw))
    this.canSee = !player.submerged && angle < 1.47
    if (this.canSee) {
      this.x = player.x
      this.z = player.z
      this.lastSight = now
      this.flanking = Math.abs(signedAngle(heading(-dx, -dz) - player.yaw)) > 1.15
      this.guarding = player.action === 'guard' && player.elapsed >= 0.32
      this.canKick = this.guarding && player.elapsed >= 0.58
      this.defend(now, player, distance)
    } else if (!player.submerged && now - this.lastSight > 0.36) {
      // A footstep gives the direction to search but cannot grant an attack.
      this.x = player.x
      this.z = player.z
    }
    if (now >= this.pivotAt) {
      this.side *= -1
      this.pivotAt = now + 1.35 + this.random() * 1.55
    }
  }

  /** A recent attacker yields room to a fresh ally. */
  priority(now: number) {
    const f = this.fighter
    if (f.hp <= 0) return Infinity
    return Math.hypot(this.x - f.x, this.z - f.z) + (f.ready ? 0 : 2.0) +
      (now < this.advanceAfter ? 1.4 : 0) + (f.stamina < 13 ? 1 : 0) - (f.riposte > 0 ? 0.8 : 0)
  }

  private choose(): Attack {
    const f = this.fighter
    if (this.canKick && this.random() < 0.54) return 'kick'
    if (this.guarding && f.stamina >= MOVES.heavy.cost) return 'heavy'
    const roll = this.random()
    if (f.kind === 'heavy') {
      if (roll < 0.4) return 'heavy'
      if (roll < 0.74) return 'overhead'
    }
    if (f.kind === 'captain' && this.strikes % 3 === 2) return roll < 0.5 ? 'thrust' : 'heavy'
    if (roll < 0.19) return 'overhead'
    if (roll < 0.34) return 'thrust'
    return this.strikes % 2 ? 'backcut' : 'cut'
  }

  /** Return true if this opponent spent the group's attack opportunity. */
  tick(dt: number, now: number, primary: boolean, slotOpen: boolean, actors: Fighter[]) {
    const f = this.fighter
    if (f.hp <= 0) return false
    const dx = this.x - f.x
    const dz = this.z - f.z
    const d = Math.hypot(dx, dz)
    const desired = d > 0.01 ? heading(dx, dz) : f.yaw
    if (f.ready) {
      f.yaw = steer(f.yaw, desired, dt * 6.7)
    } else if (f.action === 'attack') {
      // Commit the last third of windup so a sidestep beats a thrust.
      if (f.phase === 'windup' && f.phaseT < 0.68) {
        f.yaw = steer(f.yaw, desired, dt * 3.8)
      } else if (f.phase === 'recover') {
        f.yaw = steer(f.yaw, desired, dt * 3.4)
      }
    }
    if (!f.ready) return false
    if (f.action === 'guard' && (now >= this.defensiveUntil || f.riposte > 0)) f.guard(false)
    const waiting = now < this.advanceAfter && f.riposte <= 0
    // A braced heavy invites a deliberate kick. The stance must be visible
    // long before contact, rather than appearing only after the player swings.
    if (f.kind === 'heavy' && f.action === 'idle' && this.canSee && !this.flanking &&
        d < 2.74 && now >= this.braceAfter && f.stamina >= 35 && f.riposte <= 0) {
      f.guard(true, false)
      this.braceUntil = this.defensiveUntil = now + 0.85
      this.braceAfter = now + 3.4
    }
    const defending = now < this.defensiveUntil && f.riposte <= 0
    // Decide the strike before reaching the outermost range. Otherwise a
    // stationary opponent always gets the longest attack in the repertoire.
    if (d > 4 || !this.canSee || !primary || defending) this.plan = null
    if (primary && !waiting && !defending && slotOpen && d < 3.3 && this.canSee &&
        Math.abs(signedAngle(desired - f.yaw)) < 0.4) {
      const attack = this.plan ??= this.choose()
      const move = MOVES[attack]
      const trigger = Math.min(2.35, move.reach + move.lunge + 0.20)
      if (d <= trigger && f.stamina >= move.cost) {
        this.plan = null
        f.strike(attack, { additionalWarning: this.flanking ? 0.20 : 0 })
        this.strikes++
        const rest = f.kind === 'captain' ? 0.84 : f.kind === 'heavy' ? 1.49 : 1.24
        this.advanceAfter = now + rest * this.skill.gap + 0.35 + this.random() * 0.34
        return true
      }
    }

    if (d < 0.01) return false
    const x = dx / d
    const z = dz / d
    // The second and third opponents fan out to avoid a single-file queue.
    // When the player closes on a flank, priority moves to that opponent.
    const retreat = f.stamina < 11 || waiting || defending
    const standOff = defending && now < this.braceUntil ? 1.51 :
      primary ? (retreat ? 2.33 : 1.47) : (2.75 + (f.id % 3) * 0.36)
    let towards = clamp((d - standOff) * 2.45, -1.88, this.role.speed)
    let lateral = this.side * (primary ? 0.53 : 1.17)
    if (!this.canSee) {
      lateral = 0
      towards = clamp((d - 1.6) * 2.2, 0, 0.34)
    }
    if (defending) {
      lateral *= 0.4
      towards *= 0.45
    }
    if (d > 5.5) lateral *= 0.45
    let vx = x * towards - z * lateral
    let vz = z * towards + x * lateral
    for (const other of actors) {
      if (other === f || other.kind === 'rider' || other.hp <= 0) continue
      const sx = f.x - other.x
      const sz = f.z - other.z
      const gap = Math.hypot(sx, sz)
      if (gap > 0.001 && gap < 1.65) {
        const force = (1.65 - gap) * 2.9 / gap
        vx += force * sx
        vz += force * sz
      }
    }
    const scale = this.role.speed / Math.max(this.role.speed, Math.hypot(vx, vz))
    f.velocity(vx * scale, vz * scale)
    f.sprinting = d > 5.5 && towards > 2.85
    return false
  }
}
