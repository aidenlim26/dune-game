import { clamp, signedAngle } from '../combat/geometry.ts'
import { MOVES } from '../combat/moves.ts'
import type { Actor } from '../shared.ts'

// A live Actor can be a Fighter with callbacks into its Encounter. Copy only
// the public pose, reusing each ring slot's objects after the first lap.
export function copyActor(to: Actor, from: Actor) {
  to.id = from.id
  to.kind = from.kind
  if (from.rival) to.rival = true
  else if (to.rival) delete to.rival
  if (from.rank !== undefined) to.rank = from.rank
  else if (to.rank !== undefined) delete to.rank
  if (from.drill !== undefined) to.drill = from.drill
  else if (to.drill !== undefined) delete to.drill
  if (from.level !== undefined) to.level = from.level
  else if (to.level !== undefined) delete to.level
  to.x = from.x
  to.z = from.z
  to.vx = from.vx
  to.vz = from.vz
  to.yaw = from.yaw
  to.hp = from.hp
  to.maxHp = from.maxHp
  to.stamina = from.stamina
  to.maxStamina = from.maxStamina
  to.action = from.action
  to.elapsed = from.elapsed
  to.progress = from.progress
  if (from.inside) to.inside = true
  else if (to.inside) delete to.inside
  if (from.binding) to.binding = true
  else if (to.binding) delete to.binding
  to.attack = from.attack
  to.phase = from.phase
  to.phaseT = from.phaseT
  if (from.drawIn) to.drawIn = from.drawIn
  else if (to.drawIn !== undefined) delete to.drawIn
  to.moveYaw = from.moveYaw
  to.hitYaw = from.hitYaw
  to.hitAge = from.hitAge
  to.hitPower = from.hitPower
  if (from.hitAttack) to.hitAttack = from.hitAttack
  else if (to.hitAttack) delete to.hitAttack
  if (from.fallMotion) {
    to.fallMotion = Object.assign(to.fallMotion ?? {}, from.fallMotion)
  } else if (to.fallMotion) {
    delete to.fallMotion
  }
  to.sprinting = from.sprinting
  if (from.highGuard) to.highGuard = true
  else if (to.highGuard) delete to.highGuard
  to.sandCooldown = from.sandCooldown
  if (from.sand) to.sand = { ...from.sand }
  else if (to.sand) delete to.sand
  to.riposte = from.riposte
  if (from.bladeClash) {
    to.bladeClash = Object.assign(to.bladeClash ?? {}, from.bladeClash)
  } else if (to.bladeClash) {
    delete to.bladeClash
  }
  if (from.guardIntercept) {
    to.guardIntercept = Object.assign(to.guardIntercept ?? {}, from.guardIntercept)
  } else if (to.guardIntercept) {
    delete to.guardIntercept
  }
}

const lerp = (start: number, end: number, alpha: number) => start + (end - start) * alpha

/** Two reusable, detached snapshots per visible fighter. */
export class PoseTrack {
  readonly from = {} as Actor
  private readonly pose = {} as Actor

  constructor(actor: Actor) { this.capture(actor) }

  capture(actor: Actor) { copyActor(this.from, actor) }

  sample(next: Actor, alpha: number) {
    const p = this.pose, a = this.from
    copyActor(p, next)
    // A fresh contact, new wave or full tick must use the authoritative pose.
    if (alpha >= 1 || a.id !== next.id || next.hitAge < a.hitAge) return p
    p.x = lerp(a.x, next.x, alpha)
    p.z = lerp(a.z, next.z, alpha)
    p.yaw = a.yaw + signedAngle(next.yaw - a.yaw) * alpha
    p.hitAge = lerp(a.hitAge, next.hitAge, alpha)
    if (next.drill !== undefined) p.drill = lerp(a.drill ?? next.drill, next.drill, alpha)
    if (next.level !== undefined) p.level = lerp(a.level ?? next.level, next.level, alpha)
    if (next.action !== a.action || next.attack !== a.attack || next.elapsed < a.elapsed) return p
    if (a.drawIn || next.drawIn) p.drawIn = lerp(a.drawIn ?? 0, next.drawIn ?? 0, alpha)
    p.elapsed = lerp(a.elapsed, next.elapsed, alpha)
    p.progress = lerp(a.progress, next.progress, alpha)
    p.vx = lerp(a.vx, next.vx, alpha)
    p.vz = lerp(a.vz, next.vz, alpha)
    const intercept = p.guardIntercept, before = a.guardIntercept
    if (intercept && before && before.attack === intercept.attack) {
      intercept.x = lerp(before.x, intercept.x, alpha)
      intercept.y = lerp(before.y, intercept.y, alpha)
      intercept.z = lerp(before.z, intercept.z, alpha)
      intercept.timeToImpact = lerp(before.timeToImpact, intercept.timeToImpact, alpha)
    }
    if (a.phase === next.phase) {
      p.phaseT = lerp(a.phaseT, next.phaseT, alpha)
    } else if (next.attack && (next.phase === 'active' || next.phase === 'recover')) {
      // Each segment has its own 0..1 clock. Locate the exact boundary
      // within the tick instead of reversing the arm from ~1 back to ~0.
      const span = MOVES[next.attack][next.phase]
      const delta = next.elapsed - a.elapsed
      const past = next.phaseT * span
      const local = past - (1 - alpha) * delta
      if (local < 0) {
        p.phase = a.phase
        p.phaseT = lerp(a.phaseT, 1, clamp(alpha * delta / (delta - past)))
      } else {
        p.phaseT = clamp(local / span)
      }
    }
    return p
  }
}
