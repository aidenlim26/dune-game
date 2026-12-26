import type { CombatEvent } from '../shared.ts'
import { opposed } from '../shared.ts'
import type { Fighter, Notify } from './fighter.ts'
import { arcTouches, heading, offset, smooth } from './geometry.ts'
import { exposedArm, inGuardCone, previewGuards, riseLegHeight, worldContact } from './intercept.ts'
import { bladeReach, bladeYaw, BODY_RADIUS, MOVES, ROLE, SKILL, TARGET_DEPTH, targetProfile, touches } from './moves.ts'

/** Project penetrations out of both bodies. Recheck the arena after every
 * correction so a roll into a group at the rim cannot push anyone outside. */
export function separate(actors: Fighter[]) {
  for (let pass = 0; pass < 8; ++pass) {
    let overlap = false
    for (let i = 0; i < actors.length; ++i) {
      const a = actors[i]
      if (a.hp <= 0) continue
      for (let j = i + 1; j < actors.length; ++j) {
        const b = actors[j]
        if (b.hp <= 0) continue
        // Find free space while the rider is still hidden. A guard may have
        // lunged over the landing point since the dive began.
        const rising = a.submerged ? a : b.submerged ? b : null
        const clearance = rising ? smooth((rising.progress - 0.66) / 0.29) : 1
        if (!clearance) continue
        const dx = b.x - a.x
        const dz = b.z - a.z
        const gap = Math.hypot(dx, dz)
        const penetration = BODY_RADIUS * 2 * clearance - gap
        if (penetration < 0.0001) continue
        overlap = true
        const nx = gap > 0 ? dx / gap : 1
        const nz = gap > 0 ? dz / gap : 0
        // Undo just the motion into contact. Walking into a planted guard
        // must not push them back before the blade or kick actually lands.
        const da = a.approach(nx, nz)
        const db = b.approach(-nx, -nz)
        const share = rising ? Number(rising === a) : da + db > 1e-6 ? da / (da + db) : 0.5
        a.x -= nx * penetration * share
        a.z -= nz * penetration * share
        b.x += nx * penetration * (1 - share)
        b.z += nz * penetration * (1 - share)
        a.constrain()
        b.constrain()
      }
    }
    if (!overlap) break
  }
}

/** The high draw cut takes the ribs left of the feet, leaving the other
 * shoulder clear. A heavy punish sweeps across that turned chest. The
 * pauldron and elbow return to the usual profile before the wrist settles. */
function collarTorso(target: Fighter, thrust: boolean) {
  const t = target.phaseT
  // Match the braking step in attackPose. At full follow-through the
  // ribs are about 18 cm left, the arm farther out, and the chest turned 79°.
  const brake = t / 0.431
  const recovering = target.phase === 'recover'
  const weight = recovering ? 1 - smooth(brake - 0.5) : smooth(t)
  const stop = recovering ? Math.sin(Math.PI * smooth(brake)) : 0
  const forward = 0.06 * (Math.sin(Math.PI * weight) - weight ** 3)
  const shift = thrust ? offset(-0.184 * weight - 0.028 * stop, forward * 0.8, target.yaw)
    : offset(-0.26 * weight - 0.02 * stop, forward, target.yaw)
  return {
    x: target.x + shift.x, z: target.z + shift.z,
    yaw: target.yaw + 1.38 * weight + 0.105 * stop,
  }
}

function torso(source: Fighter, target: Fighter) {
  const thrust = source.attack === 'thrust'
  if (!target.bladeClash && (target.phase === 'active' || target.phase === 'recover')) {
    if ((thrust || source.attack === 'heavy') && target.attack === 'collar') return collarTorso(target, thrust)
    if (thrust && target.attack === 'sweep') {
      // The rider passes under the point and shifts left of the planted foot.
      const t = target.phaseT, active = target.phase === 'active'
      const weight = active ? smooth((t - 0.1) / 0.35) : 1 - smooth((t - 0.16) / 0.65)
      const forward = active ? 0.14 - 0.23 * smooth(t / 0.95) : -0.09
      const shift = offset(-0.235 * weight, forward * weight, target.yaw)
      return { x: target.x + shift.x, z: target.z + shift.z, yaw: target.yaw }
    }
  }
  // A recoiling torso moves before the feet do.
  if (target.action !== 'stagger') return target
  const recoil = smooth(target.elapsed / (target.bladeClash ? 0.14 : 0.068))
  const recover = 1 - smooth((target.progress - 0.32) / 0.68)
  const distance = (0.12 + 0.09 * target.hitPower) * recoil * recover
  return {
    x: target.x - Math.sin(target.hitYaw) * distance,
    z: target.z - Math.cos(target.hitYaw) * distance,
    yaw: target.yaw,
  }
}

function impact(source: Fighter, target: Fighter, center: { x: number, z: number }, emit: Notify,
  legHeight?: number, arm?: { x: number, y: number, z: number }) {
  const attack = source.attack!
  const move = MOVES[attack]
  const yaw = heading(center.x - source.x, center.z - source.z)
  const rider = source.kind === 'rider'
  const power = source.force * ROLE[source.kind].damage * (rider ? 1 : SKILL[source.difficulty].damage)
  const punish = rider && attack === 'heavy' && target.leavesOpening
  const plated = target.kind === 'heavy' || target.kind === 'captain'
  const seam = attack === 'collar' && plated
  const base = move.damage + (source.driving ? 9 : 0) + (seam ? 8 : 0)
  const damage = Math.round(base * power * (source.counter ? 1.33 : punish ? 1.2 : 1))
  const guarded = target.action === 'guard' && inGuardCone(yaw, target.yaw)
  const parry = guarded && target.parrying && attack !== 'kick' && attack !== 'rise'
  const defended = parry || (guarded && target.stamina > move.pressure)
  const point = attack === 'kick' ? {
    x: target.x + Math.sin(yaw) * TARGET_DEPTH,
    z: target.z + Math.cos(yaw) * TARGET_DEPTH,
  } : arm ?? worldContact(source, target, attack, defended, center, legHeight)
  // A low upswing can pass between the feet before catching the next leg.
  if (!point) return false
  source.contacted.add(target.id)
  const event: CombatEvent = {
    type: 'hit', source: source.id, target: target.id, attack, yaw,
    ...point, riposte: source.counter,
  }
  if (parry) {
    target.impulse(yaw, 0.45, 0.12, attack)
    target.riposte = 0.58
    target.stamina = Math.min(target.maxStamina, target.stamina + 13)
    const phaseT = source.phaseT
    source.stagger(0.49)
    source.impulse(yaw + Math.PI, 2.8, 0.62, attack)
    source.bladeClash = { attack, phaseT }
    emit({ ...event, type: 'parry' })
    return true
  }

  if (guarded) {
    target.spend(move.pressure, 0.32)
    if (target.stamina > 0) {
      target.riposte = 0.35
      target.impulse(yaw, 1.3 + move.pressure * 0.032, 0.31, attack)
      source.impulse(yaw + Math.PI, 0.9, 0.23, attack)
      source.deflected = true
      source.bladeClash = { attack, phaseT: source.phaseT }
      emit({ ...event, type: 'block' })
      return true
    }
    event.type = 'break'
  }

  const forceful = attack === 'heavy' || attack === 'rise' || attack === 'overhead'
  const kick = attack === 'kick'
  // A kick punishes an established guard but loses to a committed blade.
  const push = guarded ? 4.1 : kick ? 2.5 : forceful ? 5.35 : 2.85
  target.hp = Math.max(0, target.hp - damage)
  target.impulse(yaw, target.hp === 0 ? push * 1.45 : push, forceful || guarded ? 1 : 0.72, attack)
  target.consecutiveHits++
  emit({ ...event, damage })
  if (target.hp === 0) {
    target.die(attack)
    emit({ ...event, type: 'death', damage })
  } else if (guarded) {
    target.stagger(0.67)
  } else if (!kick || target.ready) {
    target.stagger(kick ? 0.12 : forceful ? 0.37 : 0.24)
  }
  return true
}

/** Each target can be contacted once per committed swing. A successful
 * defense stops the blade. A cutting attack can cleave through exposed foes. */
export function resolve(actors: Fighter[], emit: Notify) {
  previewGuards(actors)
  for (const source of actors) {
    if (source.phase !== 'active' || !source.attack || source.deflected) continue
    const move = MOVES[source.attack]
    const start = source.previousBlade ?? source.yaw + bladeYaw(move, 0)
    const end = source.yaw + bladeYaw(move, source.phaseT)
    const reach = bladeReach(source.attack, source.phaseT)
    source.previousBlade = end
    for (const target of actors) {
      if (!opposed(source, target) || target.hp <= 0 || source.contacted.has(target.id)) continue
      const legHeight = source.attack === 'rise' && !target.evading ? riseLegHeight(source, target) : undefined
      const center = source.attack === 'kick' || legHeight !== undefined ? target : torso(source, target)
      const dx = center.x - source.x
      const dz = center.z - source.z
      // A planted shin can extend past the chest. Keep the same outer
      // radius and let the narrow leg test select the actual contact.
      const close = legHeight !== undefined
        ? arcTouches(dx, dz, start, end, reach, targetProfile(source.attack).width)
        : touches(source.attack, dx, dz, center.yaw, start, end, reach)
      const arm = close ? undefined : exposedArm(source, target, start, end, reach)
      if (!close && !arm) continue
      // The edge has passed, even if the defender rolled under it. Don't
      // award a second contact as the same swing retracts.
      if (target.evading) {
        source.contacted.add(target.id)
        continue
      }
      if (!impact(source, target, center, emit, legHeight, arm)) continue
      if (source.phase !== 'active' || source.deflected || move.sweep === 0 || source.attack === 'reverse') {
        source.deflected = true
        break
      }
    }
  }
}
