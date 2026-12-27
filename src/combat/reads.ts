import type { Attack } from '../shared.ts'
import type { Fighter } from './fighter.ts'
import { heading, signedAngle } from './geometry.ts'
import { ROLL_COST, SKILL } from './moves.ts'

/** A defender can remember a line they saw and feel their own blade rebound.
 * This runs on the same combat clock for individuals and formation soldiers.
 * It never sees button presses, queued follow-ups or a hidden rider. */
export class BladeReads {
  private lastLine?: Attack
  private lastAt = -Infinity
  private seen = -1
  private rebounds = -1
  private previousBlock = -Infinity
  private parried = -1
  private changeRhythm = false
  private repeats = 0
  private prepared = -1

  constructor(private f: Fighter, private random: () => number) {}

  /** Vary the next commitment after a real parry. Never delay the reading
   * of a released strike, or a counter the defender has already earned. */
  tempo() {
    if (!this.changeRhythm || this.f.riposte > 0) return 0
    this.changeRhythm = false
    return .09 + this.random() * .17
  }

  /** Return the time to hold the new defense, or zero to keep the old plan. */
  respond(player: Fighter, now: number, distance: number) {
    const f = this.f
    if (player.id !== 0 || f.kind === 'rider' || f.difficulty === 'recruit' ||
        player.hp <= 0 || player.submerged || distance > 3.1 || f.hp <= 0) return 0
    const angle = heading(player.x - f.x, player.z - f.z)
    if (Math.abs(signedAngle(angle - f.yaw)) > 1.25) return 0
    const legend = f.difficulty === 'legend'
    const expert = legend || f.difficulty === 'master'
    const reaction = SKILL[f.difficulty].reaction
    if (player.attack && this.seen !== player.sequence && player.elapsed >= reaction &&
        Math.abs(signedAngle(angle + Math.PI - player.yaw)) < 1.4) {
      const line = player.attack === 'backcut' ? 'cut' : player.attack
      this.repeats = this.lastLine === line && now - this.lastAt < 1.55 ? this.repeats + 1 : 0
      this.seen = player.sequence
      this.lastLine = line
      this.lastAt = now
    }
    if (f.action === 'stagger' && f.bladeClash && f.sequence !== this.parried) {
      this.parried = f.sequence
      this.changeRhythm = expert
    }
    if (f.stamina < 18 || f.riposte > 0) return 0

    // A *blocked* blade can fold back into guard partway through recovery.
    // A parried blade is in stagger, so it cannot use this escape.
    if (f.phase === 'recover' && f.deflected && f.bladeClash && f.contacted.has(player.id) &&
        f.sequence !== this.rebounds && f.hitAge >= reaction && f.phaseT >= .21) {
      this.rebounds = f.sequence
      const familiar = now - this.previousBlock < 3.25
      this.previousBlock = now
      const committed = f.attack === 'heavy' || f.attack === 'overhead'
      const chance = (legend ? .82 : expert ? .60 : .36) + (familiar ? .19 : 0) - (committed ? .28 : 0)
      if (f.attack === 'kick' || this.random() >= chance) return 0
      f.guard(true, this.random() < (legend ? .85 : expert ? .61 : .36))
      return .32
    }

    if (this.seen !== player.sequence || this.prepared === this.seen ||
        (!f.ready && !f.canFeint) || f.action === 'guard' || f.counter) return 0
    // A reverse grip has to draw back before the next short strike.
    // Cover the expected repeat in advance. A kick or delayed thrust can
    // exploit that decision. Legend also learns other repeated lines.
    const short = player.attack === 'reverse' && player.phase === 'recover' &&
      player.phaseT >= .37 && distance < 1.98
    const repeatedCut = f.rank !== undefined && f.kind !== 'captain' &&
      this.repeats >= 2 && this.lastLine === 'cut' &&
      distance < 2.1 && !player.counter
    const brace = repeatedCut && player.phase === 'recover' && player.phaseT >= .3
    const learned = this.repeats > 0 && (legend || player.attack === 'reverse' || repeatedCut) &&
      player.phase === 'windup' && player.attack !== 'kick' && player.attack !== 'rise'
    if (!short && !learned && !brace) return 0
    this.prepared = this.seen
    const chance = this.repeats > 0 ? (legend ? .95 : expert ? .82 : .59) :
      (legend ? .72 : expert ? .50 : .31)
    const anticipation = repeatedCut && !legend ? .46 + .09 * (f.rank ?? 0) : chance
    if (this.random() >= anticipation) return 0
    if (short && f.kind === 'captain' && f.stamina >= ROLL_COST + 18 && this.random() < .27) {
      f.roll(angle + (this.random() < .5 ? -1 : 1) * 1.87)
      return .36
    }
    if (player.attack === 'overhead') f.coverHigh(player, true)
    // An early cover is a block until the expected second stroke arrives.
    // Changing the cadence or the line avoids the narrow parry window.
    else f.guard(true, true, brace ? .2 : short ? .245 : 0)
    return short || brace ? .42 : Math.max(0, player.releaseIn) + .18
  }
}
