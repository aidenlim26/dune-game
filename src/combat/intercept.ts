import type { Actor, Attack, Kind } from '../shared.ts'
import { STEP } from '../shared.ts'
import type { Fighter } from './fighter.ts'
import { clamp, heading, signedAngle } from './geometry.ts'
import { bladeReach, bladeYaw, BODY_RADIUS, MOVES, touches } from './moves.ts'
import { BLADE, BLADE_ROOT, bladePose } from './path.ts'

type GuardPoint = NonNullable<Actor['guardIntercept']>
type Steel = Exclude<Attack, 'kick'>
const rad = Math.PI / 180
const horizon = 0.16

export function inGuardCone(yaw: number, targetYaw: number) {
  return Math.abs(signedAngle(yaw + Math.PI - targetYaw)) < 1.29
}

/** Find the closest point on the attacking edge to a guard or torso.
 * Rotate into defender space first. Column Y of the grip transform follows
 * the tang and column Z follows the curve of the spine. */
function projection(
  kind: Kind, attack: Steel, phase: number, yaw: number,
  dx: number, dz: number, facing: number, timeToImpact?: number,
): GuardPoint {
  const { length, bend, point } = BLADE[kind]
  const pose = bladePose(attack, phase, length)
  const turn = yaw - facing
  const ct = Math.cos(turn), st = Math.sin(turn)
  const cf = Math.cos(facing), sf = Math.sin(facing)
  const sx = sf * dz - cf * dx, sz = -cf * dz - sf * dx
  const gx = ct * pose.x + st * pose.z + sx
  const gz = ct * pose.z - st * pose.x + sz
  const cs = Math.cos(turn + pose.yaw), sn = Math.sin(turn + pose.yaw)
  const ce = Math.cos(pose.elevation * rad), se = Math.sin(pose.elevation * rad)
  const cr = Math.cos(pose.roll * rad), sr = Math.sin(pose.roll * rad)
  const ux = -sn * ce, uy = se, uz = -cs * ce
  const vx = cs * sr + sn * se * cr, vy = ce * cr, vz = cs * se * cr - sn * sr
  // Start with the projection onto the straight blade. Two refinements
  // account for the curved spine without sampling a mesh in the simulation.
  const raised = timeToImpact !== undefined
  // A transverse cut meets the side of the torso or upper arm. A direct
  // strike meets the front of the chest or helmet, farther from the root.
  const surface = MOVES[attack].sweep ? 0.075 : 0.17
  const depth = surface / Math.max(0.001, Math.hypot(dx, dz))
  const targetHeight = attack === 'overhead' || attack === 'collar' ? 1.53 :
    attack === 'sweep' ? 0.95 : attack === 'rise' || attack === 'reverse' ? 1.08 : 1.26
  const ax = (raised ? 0.04 : sx * depth) - gx
  const ay = (raised ? 1.35 : targetHeight) - pose.y
  const az = (raised ? -0.65 : sz * depth) - gz
  const along = ax * ux + ay * uy + az * uz
  const height = ax * vx + ay * vy + az * vz
  const span = length - BLADE_ROOT
  let position = clamp(along, BLADE_ROOT, length)
  let curve = 0
  for (let k = 0; k < 3; ++k) {
    const t = (position - BLADE_ROOT) / span
    curve = point * t ** 3 - bend * Math.sin(Math.PI * t)
    if (k === 2) break
    const slope = (3 * point * t ** 2 - bend * Math.PI * Math.cos(Math.PI * t)) / span
    const distance = (along - position + (height - curve) * slope) / (1 + slope * slope)
    position = clamp(position + distance, BLADE_ROOT, length)
  }
  return {
    x: gx + ux * position + vx * curve,
    y: pose.y + uy * position + vy * curve,
    z: gz + uz * position + vz * curve,
    attack, timeToImpact: timeToImpact ?? 0,
  }
}

/** Blade-local spark and wound positions must follow the same edge as the
 * blocking pose. Emit world coordinates before either actor recoils. */
export function worldContact(
  source: Fighter, target: Fighter, attack: Steel, defended: boolean, center: { x: number, z: number },
) {
  const p = projection(source.kind, attack, source.phaseT, source.yaw,
    center.x - source.x, center.z - source.z, target.yaw, defended ? 0 : undefined)
  if (defended) target.guardIntercept = p
  const c = Math.cos(target.yaw), s = Math.sin(target.yaw)
  return { x: center.x + c * p.x + s * p.z, y: p.y, z: center.z + c * p.z - s * p.x }
}

function incoming(source: Fighter, target: Fighter, limit: number) {
  const attack = source.attack
  if (!attack || attack === 'kick' || attack === 'rise' || source.deflected ||
      source.contacted.has(target.id) || source.phase === 'recover' || source.releaseIn > limit) return
  const move = MOVES[attack]
  let previous = source.previousBlade ?? source.yaw + bladeYaw(move, 0)
  for (let frame = Math.max(0, Math.ceil(source.releaseIn / STEP)); frame * STEP <= limit; ++frame) {
    const dt = frame * STEP
    const phase = (dt - source.releaseIn) / move.active
    if (phase >= 1) break
    const a = dt ? source.forecast(dt) : source
    const b = dt ? target.forecast(dt) : target
    let dx = b.x - a.x, dz = b.z - a.z
    const gap = Math.hypot(dx, dz)
    if (gap > 0 && gap < BODY_RADIUS * 2) {
      dx *= BODY_RADIUS * 2 / gap
      dz *= BODY_RADIUS * 2 / gap
    }
    const end = source.yaw + bladeYaw(move, phase)
    if (touches(attack, dx, dz, target.yaw, previous, end, bladeReach(attack, phase))) {
      if (!inGuardCone(heading(dx, dz), target.yaw)) return
      return projection(source.kind, attack, phase, source.yaw, dx, dz, target.yaw, dt)
    }
    previous = end
  }
}

/** Keep defence decisions separate from animation. Only a fighter that
 * already raised their weapon may anticipate the nearest incoming edge. */
export function previewGuards(actors: Fighter[]) {
  for (const target of actors) {
    if (target.action !== 'guard') continue
    const last = target.guardIntercept
    const recoil = last && last.timeToImpact <= 0 && target.hitAge < horizon
    let best: GuardPoint | undefined
    for (const source of actors) {
      if ((source.kind === 'rider') === (target.kind === 'rider')) continue
      const point = incoming(source, target, best?.timeToImpact ?? horizon)
      if (point && (!best || point.timeToImpact < best.timeToImpact)) best = point
    }
    target.guardIntercept = best ?? (recoil ? { ...last, timeToImpact: -target.hitAge } : undefined)
  }
}
