import { companion, trialPhase, type Attack } from '../shared.ts'
import { BladeReads } from './reads.ts'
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
  private seenLine = -1
  private chaseMiss = false
  private lastThreat: Attack | null = null
  private lastThreatAt = -Infinity
  private guarding = false
  private canKick = false
  private caughtSwing = -1
  private lastBind = -Infinity
  private breakBindUntil = -Infinity
  private flanking = false
  private crossing = false
  private recovering = false
  private braceAfter = 0
  private braceUntil = 0
  private defensiveUntil = 0
  private advanceAfter: number
  private plan: Attack | null = null
  private redirect: Attack | null = null
  private x: number
  private z: number
  private side: number
  private pivotAt: number
  private strikes = 0
  private readonly reads: BladeReads
  private readonly role
  private readonly skill

  constructor(
    readonly fighter: Fighter, private target: Fighter, now: number, delay: number,
    private readonly random: () => number, private readonly trial = false,
  ) {
    this.reads = new BladeReads(fighter, random)
    this.x = target.x
    this.z = target.z
    this.side = fighter.id % 2 ? -1 : 1
    this.pivotAt = now + 1.7 + random()
    this.advanceAfter = now + delay
    this.role = ROLE[fighter.kind]
    this.skill = SKILL[fighter.difficulty]
  }

  brace(until: number) {
    this.fighter.guard(true, false)
    this.braceUntil = this.defensiveUntil = until
  }

  private defend(now: number, player: Fighter, distance: number) {
    const f = this.fighter
    // Once a blade draws attention, sample again after the reaction delay.
    // Missing this read cannot turn into a parry later in the same swing.
    if (player.attack === null || player.attack === 'rise' || player.phase === 'recover' ||
        player.sequence === this.noticedAttack || distance > 2.95) return
    const incoming = MOVES[player.attack]
    const angle = signedAngle(heading(f.x - player.x, f.z - player.z) - player.yaw)
    if (Math.abs(angle) > 0.48 + Math.abs(incoming.sweep) * Math.PI / 180 ||
        distance > incoming.reach + incoming.lunge + 0.8) return
    // The initial cut can draw a reaction after the wrist changes
    // direction. Only act on it if it actually passed a sight sample.
    const baited = player.bait > 0 && this.seenLine === player.sequence - 1
    if (!player.bait) this.seenLine = player.sequence
    const visible = player.elapsed + (baited ? player.bait : 0)
    if (visible < this.skill.reaction) {
      this.seeAt = Math.min(this.seeAt, now + this.skill.reaction - visible + this.random() * 0.025)
      return
    }
    const overhead = player.attack === 'overhead'
    const line = player.attack === 'backcut' ? 'cut' : player.attack
    const repeated = this.lastThreat === line && now - this.lastThreatAt < 1.6
    const learned = repeated && overhead && f.difficulty !== 'recruit'
    const captain = f.kind === 'captain'
    const trained = f.difficulty !== 'recruit'
    const cancel = trained && f.canFeint && !f.counter && (captain || f.kind === 'guard' || learned)
    if ((!f.ready && !cancel) || now < this.defensiveUntil || this.recovering || f.stamina < 16) {
      // Allow a trained defender to see the end of the next overhead
      // as they recover, without rolling a second defense chance.
      if (!learned || player.phase !== 'windup') this.noticedAttack = player.sequence
      if (overhead) { this.lastThreat = line; this.lastThreatAt = now }
      return
    }
    this.noticedAttack = player.sequence
    this.lastThreat = line
    this.lastThreatAt = now
    const pressure = Math.min(0.16, f.consecutiveHits * 0.08) + (trained && repeated ? 0.11 : 0)
    const chance = this.role.defense * this.skill.defense + pressure
    const anticipation = f.difficulty === 'legend' ? .93 : f.difficulty === 'master' ? .81 : .67
    if (this.random() >= (learned ? anticipation : Math.min(.88, chance))) return
    const strong = player.attack === 'heavy' || player.attack === 'overhead' || player.attack === 'kick'
    this.plan = this.redirect = null
    if ((overhead && (!captain || learned || this.random() < .47)) ||
        (baited && this.random() < (f.difficulty === 'legend' ? .35 : f.difficulty === 'master' ? .52 : .78))) {
      f.coverHigh(player, trained && this.random() < (learned ? .77 : .36))
      this.defensiveUntil = now + Math.max(0, player.releaseIn) + incoming.active + .055
    } else if (captain && f.stamina >= ROLL_COST + 12 &&
        (strong || (player.attack === 'thrust' && this.random() < 0.32))) {
      f.roll(f.yaw + this.side * 1.46)
      this.side *= -1
      this.chaseMiss = overhead && trained
      this.advanceAfter = now + 0.55
    } else {
      const parry = trained && this.random() < (captain ? 0.43 : 0.15) + pressure
      f.guard(true, parry)
      this.defensiveUntil = now + (strong ? 0.44 : 0.27) + this.random() * 0.09
    }
  }

  observe(now: number, player: Fighter) {
    const f = this.fighter
    // Attack sequences are local to each rider. A new threat needs a fresh
    // sighting and cannot inherit a defence roll or aim from the previous one.
    if (this.target !== player) {
      this.target = player
      this.seeAt = now
      this.lastSight = this.noticedAttack = this.seenLine = -1
      this.chaseMiss = false
      this.lastThreat = this.plan = this.redirect = null
    }
    if (now < this.seeAt || f.hp <= 0) return
    this.seeAt = now + (f.difficulty === 'legend' ? .056 : .085) + this.random() * .046
    const dx = player.x - f.x
    const dz = player.z - f.z
    const distance = Math.hypot(dx, dz)
    const angle = Math.abs(signedAngle(heading(dx, dz) - f.yaw))
    this.canSee = !player.submerged && angle < 1.47
    if (this.canSee) {
      this.x = player.x
      this.z = player.z
      this.lastSight = now
      const flank = Math.abs(signedAngle(heading(-dx, -dz) - player.yaw)) > 1.15
      const guarding = !flank && player.action === 'guard' && player.elapsed >= 0.32
      if (flank !== this.flanking || guarding !== this.guarding) this.plan = null
      this.flanking = flank
      this.guarding = guarding
      this.canKick = guarding && player.elapsed >= 0.58
      this.crossing = Math.abs(player.vx * dz - player.vz * dx) > 1.7 * distance
      this.defend(now, player, distance)
    } else {
      this.plan = this.redirect = null
      if (!player.submerged && now - this.lastSight > 0.36) {
        // A footstep gives the direction to search but cannot grant an attack.
        this.x = player.x
        this.z = player.z
      }
    }
    if (now >= this.pivotAt) {
      this.side *= -1
      this.pivotAt = now + 1.35 + this.random() * 1.55
    }
  }

  /** Only a fighter able to strike now can win the opening. A distant
   * thrust, a counter or a flank can beat a closer fighter still preparing. */
  priority(now: number) {
    const f = this.fighter
    if (!f.ready || !this.canSee) return Infinity
    const dx = this.x - f.x, dz = this.z - f.z
    const d = Math.hypot(dx, dz)
    if (d > 4) this.plan = null
    if (d > 3.3 || Math.abs(signedAngle(heading(dx, dz) - f.yaw)) > 0.4) return Infinity
    if (f.riposte > 0) {
      const exposed = this.target.action === 'stagger' && this.target.hitAttack === 'kick'
      this.plan = d > 1.48 ? 'thrust' : f.kind !== 'captain' ? 'cut' :
        exposed || f.parrying || d > 1.27 ? 'collar' : 'reverse'
    } else {
      if (this.recovering || now < this.advanceAfter || now < this.defensiveUntil) return Infinity
      if (this.chaseMiss && this.target.attack === 'overhead' && this.target.phase === 'recover') {
        this.plan = d > 1.52 ? 'thrust' : 'reverse'
      }
      this.chaseMiss = false
      if (now < this.breakBindUntil && d < 1.52 && !this.flanking) this.plan = 'kick'
      this.plan ??= this.choose(d)
      if (f.stamina < MOVES[this.plan].cost) this.plan = 'cut'
      if (f.stamina < MOVES[this.plan].cost) return Infinity
    }
    const move = MOVES[this.plan]
    // The wings step out between cuts. Close a little farther before
    // committing or both blades repeatedly whistle past each other.
    const margin = companion(this.target) ? 0.05 : 0.17
    const trigger = Math.min(2.35, move.reach + move.lunge + margin)
    if (d > trigger) return Infinity
    // A fresh fighter eventually outranks a pair of alternating flankers.
    const rested = clamp((now - this.advanceAfter) * 0.6, 0, 1.1)
    return d - rested - (f.riposte > 0 ? 2.5 : 0) - (this.flanking ? 0.46 : 0)
  }

  private choose(distance: number): Attack {
    const f = this.fighter
    if (this.canKick && distance < (f.difficulty === 'legend' ? 2.8 : 2.2) &&
        this.random() < (f.difficulty === 'legend' ? .90 : .72)) return 'kick'
    if (this.guarding) return 'heavy'
    const roll = this.random()
    if (f.kind === 'heavy') {
      if (this.crossing || roll < 0.2) return 'sweep'
      return roll < 0.64 ? 'heavy' : 'overhead'
    }
    if (f.kind === 'captain') {
      // The final captain opens at point range, then crowds a retreat.
      if (this.trial && trialPhase(f) === 1 && distance > 1.62 && roll < .65) return 'thrust'
      if (this.trial && trialPhase(f) === 3) {
        if (this.crossing && roll < .72) return 'sweep'
        if (distance < 1.42 && roll < .65) return this.strikes % 2 ? 'reverse' : 'collar'
        if (distance > 1.7 && roll < .55) return 'thrust'
      }
      if (distance < 1.44 && roll < 0.4) return 'reverse'
      if (roll < 0.31) return 'thrust'
      if (roll < 0.56) return 'collar'
      if (roll < 0.73) return 'overhead'
      if (roll < 0.89) return 'heavy'
    }
    if (this.crossing) return 'sweep'
    if (roll < 0.19) return 'overhead'
    if (roll < 0.42) return 'thrust'
    return this.strikes % 2 ? 'backcut' : 'cut'
  }

  private strike(now: number, attack: Attack) {
    const f = this.fighter
    if (attack === 'kick') this.breakBindUntil = -Infinity
    f.strike(attack, { additionalWarning: this.flanking ? 0.28 : this.reads.tempo() })
    this.plan = this.redirect = null
    this.strikes++
    const feintChance = this.trial && trialPhase(f) === 2 ? .72 :
      f.difficulty === 'legend' ? .47 : f.difficulty === 'master' ? .4 : .23
    // A captain can sell one early false line. Both commitments cost stamina
    // and the final line gets its own windup. Never disguise a counter.
    if ((f.kind === 'captain' || f.difficulty === 'legend') && f.difficulty !== 'recruit' && !this.flanking &&
        f.canRedirect(attack === 'thrust' ? 'collar' : 'thrust') && f.stamina > 35 &&
        this.random() < feintChance) {
      this.redirect = attack === 'thrust' ? 'collar' : 'thrust'
    }
    const rest = f.kind === 'heavy' ? 0.32 : f.kind === 'captain' ? 0.05 : 0.18
    const pause = rest + this.random() * (this.trial && trialPhase(f) === 3 ? .12 : .32) + (f.difficulty === 'recruit' ? 0.39 : 0)
    const move = MOVES[attack]
    this.advanceAfter = now + f.releaseIn + move.active + move.recover + pause * this.skill.gap
  }

  /** Return true if this opponent spent the group's attack opportunity. */
  tick(dt: number, now: number, primary: boolean, slotOpen: boolean, actors: Fighter[]) {
    const f = this.fighter
    if (f.hp <= 0) return false
    const dx = this.x - f.x
    const dz = this.z - f.z
    const d = Math.hypot(dx, dz)
    const desired = d > 0.01 ? heading(dx, dz) : f.yaw
    // Learn only from completed catches. A new attack must still win the
    // normal turn and play its full tell. The player can step off line.
    if (f.difficulty === 'legend' && f.bladeClash?.bound && f.sequence !== this.caughtSwing) {
      this.caughtSwing = f.sequence
      if (now - this.lastBind < 4) this.breakBindUntil = now + 2.5
      this.lastBind = now
    }
    const cover = this.canSee ? this.reads.respond(this.target, now, d) : 0
    if (cover) {
      this.plan = this.redirect = null
      this.defensiveUntil = now + cover
    }
    if (f.ready) {
      f.yaw = steer(f.yaw, desired, dt * 6.7)
    } else if (f.action === 'attack') {
      if (this.redirect && f.phase === 'windup' && f.phaseT >= 0.42) {
        const next = this.redirect
        this.redirect = null
        if (this.canSee && !this.flanking && f.canRedirect(next) &&
            f.stamina >= MOVES[next].cost && (next === 'thrust' || d < 1.76)) {
          this.strike(now, next)
        }
      }
      // Commit the last third of windup so a sidestep beats a thrust.
      if (f.phase === 'windup' && f.phaseT < 0.68) {
        f.yaw = steer(f.yaw, desired, dt * 3.8)
      } else if (f.phase === 'recover') {
        f.yaw = steer(f.yaw, desired, dt * 3.4)
      }
    }
    if (!f.ready) return false
    // Regeneration is faster in idle. Leave guard and recover a reserve
    // instead of getting stuck on an unaffordable choice or spending to zero.
    this.recovering = f.stamina < (this.recovering ? 36 : 16)
    if (f.action === 'guard' && (this.recovering || now >= this.defensiveUntil || f.riposte > 0)) {
      f.guard(false)
    }
    const waiting = (now < this.advanceAfter || this.recovering) && f.riposte <= 0
    // A braced heavy invites a deliberate kick. The stance must be visible
    // long before contact, rather than appearing only after the player swings.
    if (f.kind === 'heavy' && f.action === 'idle' && this.canSee && !this.flanking &&
        d < 2.74 && now >= this.braceAfter && f.stamina >= 35 && f.riposte <= 0) {
      this.brace(now + 0.85)
      this.braceAfter = now + 3.4
    }
    const defending = now < this.defensiveUntil && f.riposte <= 0
    if (primary && slotOpen && !waiting && !defending && this.plan) {
      this.strike(now, this.plan)
      return true
    }

    if (d < 0.01) return false
    const x = dx / d
    const z = dz / d
    // Everyone closes into reach. The heavy holds the centre and the others
    // move away from occupied attack angles, even before bodies would touch.
    const standOff = defending && now < this.braceUntil ? 1.51 :
      waiting || defending ? 2.33 : this.plan === 'reverse' || companion(this.target) ? 1.26 : 1.42
    let towards = clamp((d - standOff) * 2.45, -1.88, this.role.speed)
    let lateral = this.side * (f.kind === 'captain' ? 0.94 : 0.53)
    if (this.canSee && f.kind !== 'heavy') {
      let spread = 0
      for (const other of actors) {
        if (other === f || other.kind === 'rider' || other.hp <= 0) continue
        const ox = this.x - other.x, oz = this.z - other.z
        const gap = Math.hypot(ox, oz)
        if (gap < 0.01) continue
        const alignment = (x * ox + z * oz) / gap
        const side = Math.sign(x * oz - z * ox) || Math.sign(f.id - other.id)
        spread += side * clamp((alignment - 0.26) * 1.6)
      }
      lateral += clamp(spread, -1, 1) * 2.2
    }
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
