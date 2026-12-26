import type { CombatEvent } from '../shared.ts'
import { opposed } from '../shared.ts'
import type { Fighter, Notify } from './fighter.ts'
import { arcTouches, heading, signedAngle, smooth } from './geometry.ts'
import { crossedBlades, turnedContact, inGuardCone, previewGuards, riseLegHeight, worldContact } from './intercept.ts'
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

function torso(target: Fighter) {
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
  const base = (source.inside ? 40 : move.damage) + (source.driving ? 9 : 0) + (seam ? 8 : 0)
  const damage = Math.round(base * power * (source.counter ? 1.33 : punish ? 1.2 : 1))
  const facingGuard = target.action === 'guard' && inGuardCone(yaw, target.yaw)
  const opening = facingGuard && target.drawnBy(source)
  const bind = target.binding && target.parrying && Math.hypot(center.x-source.x, center.z-source.z) <= 1.5
  const guarded = facingGuard && !opening && (!target.binding || bind)
  const parry = guarded && target.parrying && attack !== 'kick' && attack !== 'rise'
  const defended = parry || (guarded && attack !== 'kick' && target.stamina > move.pressure)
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
  if (opening) event.opening = true
  if (source.inside) event.inside = true
  if (parry) {
    target.impulse(yaw, 0.45, 0.12, attack)
    // A catch near the side of the guard slips off without trapping the attacker.
    const angle = Math.abs(signedAngle(yaw + Math.PI - target.yaw))
    const glancing = angle > (bind ? .84 : .61)
    if (glancing) event.glancing = true
    if (bind) {
      event.bind = true
      target.binding = false
      target.guard(false)
    }
    target.riposte = glancing ? 0 : bind ? .72 : .58
    if (!glancing) target.stamina = Math.min(target.maxStamina, target.stamina + 13)
    const phaseT = source.phaseT
    source.stagger(glancing ? .16 : bind ? .64 : .49)
    source.impulse(yaw + Math.PI, bind ? .2 : glancing ? 1.25 : 2.8, glancing ? .28 : .62, attack)
    source.bladeClash = { attack, phaseT, bound: bind && !glancing }
    emit({ ...event, type: 'parry' })
    return true
  }

  if (guarded) {
    target.spend(move.pressure, 0.32)
    if (defended) {
      target.absorb(move.pressure)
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
    // Catching a boot with both hands committed to the blade exposes the
    // wrist. Only the fighter who broke that bind earns a quick response.
    if (kick && target.binding) {
      source.riposte = .74
      target.stagger(.84)
    } else target.stagger(.67)
  } else if (!kick || target.ready) {
    target.stagger(kick ? .12 : attack === 'reverse' ? .145 : forceful ? .37 : .24)
  }
  return true
}

// Steel crossing first consumes both releases. Neither fighter earns
// a timed parry. Test before body hits so roster order gives no advantage.
function clash(actors: Fighter[], emit: Notify) {
  for (const a of actors) {
    if (a.phase !== 'active' || a.deflected || !a.attack) continue
    for (const b of actors) {
      if (b.id <= a.id || b.phase !== 'active' || b.deflected || !b.attack || !opposed(a, b)) continue
      const point = crossedBlades(a, b)
      if (!point) continue
      const yaw = heading(b.x - a.x, b.z - a.z)
      const attack = a.attack
      for (const f of [a,b]) {
        const edge = {attack: f.attack!, phaseT: f.phaseT}
        f.stagger(.21)
        f.impulse(f === a ? yaw + Math.PI : yaw, 1.45, .38, edge.attack)
        f.bladeClash = edge
      }
      emit({type:'block', clash:true, source:a.id, target:b.id, attack, yaw, ...point})
      break
    }
  }
}

/** Each target can be contacted once per committed swing. A successful
 * defense stops the blade. A cutting attack can cleave through exposed foes. */
export function resolve(actors: Fighter[], emit: Notify) {
  previewGuards(actors)
  clash(actors, emit)
  for (const source of actors) {
    if (source.phase !== 'active' || !source.attack || source.deflected) continue
    const move = MOVES[source.attack]
    const start = source.previousBlade ?? source.yaw + bladeYaw(move, 0)
    const end = source.yaw + bladeYaw(move, source.phaseT)
    const reach = bladeReach(source.attack, source.phaseT, source.drawIn)
    source.previousBlade = end
    for (const target of actors) {
      if (!opposed(source, target) || target.hp <= 0 || source.contacted.has(target.id)) continue
      const legHeight = source.attack === 'rise' && !target.evading ? riseLegHeight(source, target) : undefined
      const center = source.attack === 'kick' || legHeight !== undefined ? target : torso(target)
      const dx = center.x - source.x
      const dz = center.z - source.z
      if (source.inside && dx * dx + dz * dz > 1.22 ** 2) continue
      // A planted shin is offset on both axes. Include the diagonal of
      // that stance in the broad pass, then test the greave in 3D.
      const contact = turnedContact(source, target)
      if (contact === null) continue
      const close = contact || (legHeight !== undefined
        ? arcTouches(dx, dz, start, end, reach, targetProfile(source.attack).width + .053)
        : touches(source.attack, dx, dz, center.yaw, start, end, reach))
      if (!close) continue
      // The edge has passed, even if the defender rolled under it. Don't
      // award a second contact as the same swing retracts.
      if (target.evading) {
        source.contacted.add(target.id)
        continue
      }
      if (!impact(source, target, center, emit, legHeight, contact)) continue
      if (source.phase !== 'active' || source.deflected || move.sweep === 0 || source.attack === 'reverse') {
        source.deflected = true
        break
      }
    }
  }
}
