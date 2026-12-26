import type { Actor, Attack, Kind } from '../shared.ts'
import { opposed, STEP } from '../shared.ts'
import type { Fighter } from './fighter.ts'
import { turns } from './turns.ts'
import { clamp, heading, signedAngle, smooth } from './geometry.ts'
import { bladeReach, bladeYaw, BODY_RADIUS, MOVES, touches } from './moves.ts'
import { BLADE, BLADE_ROOT, bladePose } from './path.ts'

type GuardPoint = NonNullable<Actor['guardIntercept']>
type Steel = Exclude<Attack, 'kick'>
const rad = Math.PI / 180
const horizon = 0.16

// Project both live edges in world coordinates. Alternating nearest
// points handles curved tips without needing a render rig in the simulation.
export function crossedBlades(a: Fighter, b: Fighter) {
  const aa = a.attack, bb = b.attack
  if (!aa || !bb || aa === 'kick' || bb === 'kick' || aa === 'rise' || bb === 'rise') return
  const dx = b.x - a.x, dz = b.z - a.z
  if (dx * dx + dz * dz > 2.4 ** 2) return
  const edgeA = projectEdge(a.kind, aa, a.phaseT, a.yaw, -a.x, -a.z, 0, undefined, a.drawIn)
  const edgeB = projectEdge(b.kind, bb, b.phaseT, b.yaw, -b.x, -b.z, 0, undefined, b.drawIn)
  let p = edgeA({x: a.x + dx / 2, y: 1.25, z: a.z + dz / 2})
  let q = edgeB(p)
  for (let i = 0; i < 4; ++i) {
    p = edgeA(q)
    q = edgeB(p)
  }
  if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) <= .058) {
    return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2 }
  }
}

export function inGuardCone(yaw: number, targetYaw: number) {
  return Math.abs(signedAngle(yaw + Math.PI - targetYaw)) < 1.29
}

/** Find the closest point on the attacking edge to a guard or torso.
 * Rotate into defender space first. Column Y of the grip transform follows
 * the tang and column Z follows the curve of the spine. */
function projection(
  kind: Kind, attack: Steel, phase: number, yaw: number,
  dx: number, dz: number, facing: number, timeToImpact?: number,
  limb?: { x: number, y: number, z: number }, drawIn = 0,
): GuardPoint {
  return projectEdge(kind, attack, phase, yaw, dx, dz, facing, timeToImpact, drawIn)(limb)
}

function projectEdge(
  kind: Kind, attack: Steel, phase: number, yaw: number,
  dx: number, dz: number, facing: number, timeToImpact?: number, drawIn = 0,
) {
  const { length, bend, point } = BLADE[kind]
  const pose = bladePose(attack, phase, length, drawIn)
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
  return (limb?: { x: number, y: number, z: number }): GuardPoint => {
    const ax = (limb?.x ?? (raised ? 0.04 : sx * depth)) - gx
    const ay = (limb?.y ?? (raised ? 1.35 : targetHeight)) - pose.y
    const az = (limb?.z ?? (raised ? -0.65 : sz * depth)) - gz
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
}

/** Use a leg profile only until the rising edge reaches the hips. */
export function riseLegHeight(source: Fighter, target: Fighter) {
  const { length } = BLADE[source.kind]
  const pose = bladePose('rise', source.phaseT, length, source.drawIn)
  const radius = Math.hypot(target.x - source.x, target.z - source.z) - Math.hypot(pose.x, pose.z)
  const elevation = pose.elevation * rad
  const y = pose.y + Math.sin(elevation) * clamp(radius / Math.cos(elevation), BLADE_ROOT, length)
  return y < 0.74 ? y : undefined
}

/** Check each leg at the edge's height. Keep the actual point on the
 * steel, so a wound cannot appear at the hilt. */
function risingEdge(source: Fighter, target: Fighter, y: number) {
  // Interpolate the guard stance from ankle to knee to hip. At speed the
  // feet exchange the lead and move closer to the centre of the stride.
  const knee = clamp((y - 0.089) / 0.42), thigh = clamp((y - 0.51) / 0.41)
  const stride = smooth(Math.hypot(target.vx, target.vz) / 3)
  const spread = 0.187 - 0.004 * knee - 0.079 * thigh - 0.045 * stride
  // The greave stands about 2 cm proud of the bone and is deeper than
  // it is wide. Include the width of the curved cutting edge.
  const width = 0.11 + 0.011 * knee + 0.064 * thigh + 0.045 * stride
  const depth = width + 0.03
  let closest = 1
  let point: GuardPoint | undefined
  for (let side = -1; side <= 1; side += 2) {
    const x = side * spread
    const shin = (side > 0 ? 0.141 : -0.157) - (0.118 + side * 0.066) * knee - 0.02
    const z = (shin * (1 - thigh) + side * 0.027 * thigh) * (1 - stride)
    const p = projection(source.kind, 'rise', source.phaseT, source.yaw,
      target.x - source.x, target.z - source.z, target.yaw, undefined, { x, y, z }, source.drawIn)
    const distance = ((p.x - x) / width) ** 2 + ((p.z - z) / depth) ** 2
    if (distance <= closest) {
      closest = distance
      point = p
    }
  }
  return point
}

function toWorld(center: { x: number, z: number }, yaw: number, p: GuardPoint) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  return { x: center.x + c * p.x + s * p.z, y: p.y, z: center.z + c * p.z - s * p.x }
}

// Small, overlapping sections along each limb. Radii are measured out to
// the outer shell, with a separate allowance for the edge and contact skin.
// Indices address the joint triples in turns.ts.
const sections = [
  [0, 1, 2, .126, .136], [1, 2, 3, .136, .143], [2, 3, 3, .129, .104],
  [2, 4, 2, .123, .087], [2, 8, 2, .123, .087],
  [4, 5, 5, .107, .054], [5, 6, 4, .06, .049], [6, 7, 2, .049, .06],
  [8, 9, 5, .107, .054], [9, 10, 4, .06, .049], [10, 11, 2, .049, .069],
]

/** During a turn the ribs can move a full shoulder-width from the root.
 * Use the actual joint tracks and test the curved blade against each limb
 * in defender space. A miss here must not fall back to the standing chest. */
export function turnedContact(source: Fighter, target: Fighter) {
  const attack = source.attack, turn = target.attack
  if (target.bladeClash || (turn !== 'sweep' && turn !== 'collar')
      || (attack !== 'thrust' && (attack !== 'heavy' || turn !== 'collar'))) return undefined
  const dx = target.x - source.x, dz = target.z - source.z
  if (dx * dx + dz * dz > (MOVES[attack].reach + .91) ** 2) return null
  const frames = turns[target.kind][turn]
  const phase = target.phase === 'recover' ? 2 : target.phase === 'active' ? 1 : 0
  // An impact freezes the incoming pose at the last complete simulation tick.
  const sample = clamp(phase + target.phaseT - STEP / MOVES[turn][
    phase === 2 ? 'recover' : phase === 1 ? 'active' : 'windup'
  ], 0, 3) * 12
  const frame = Math.min(35, Math.floor(sample)), u = sample - frame
  const a = frames[frame], b = frames[frame + 1]
  const axis = (i: number) => (a[i] + (b[i] - a[i]) * u) / 1000
  let best = 0
  let found: GuardPoint | null = null
  const nearest = projectEdge(source.kind, attack, source.phaseT, source.yaw, dx, dz, target.yaw, undefined, source.drawIn)
  for (const [from, to, count, r0, r1] of sections) {
    const x0 = axis(from * 3), y0 = axis(from * 3 + 1), z0 = axis(from * 3 + 2)
    const vx = axis(to * 3) - x0, vy = axis(to * 3 + 1) - y0, vz = axis(to * 3 + 2) - z0
    for (let i = 0; i <= count; ++i) {
      const t = i / count
      const x = x0 + vx * t, y = y0 + vy * t, z = z0 + vz * t
      const p = nearest({ x, y, z })
      const radius = r0 + (r1 - r0) * t + .026
      const gap = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 - radius ** 2
      if (gap < best) {
        best = gap
        found = p
      }
    }
  }
  return found && toWorld(target, target.yaw, found)
}


/** Blade-local spark and wound positions must follow the same edge as the
 * blocking pose. Emit world coordinates before either actor recoils. */
export function worldContact(
  source: Fighter, target: Fighter, attack: Steel, defended: boolean, center: { x: number, z: number },
  legHeight?: number,
) {
  const p = legHeight !== undefined && !defended ? risingEdge(source, target, legHeight) :
    projection(source.kind, attack, source.phaseT, source.yaw,
      center.x - source.x, center.z - source.z, target.yaw, defended ? 0 : undefined, undefined, source.drawIn)
  if (!p) return
  if (defended) target.guardIntercept = p
  return toWorld(center, target.yaw, p)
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
    if (touches(attack, dx, dz, target.yaw, previous, end, bladeReach(attack, phase, source.drawIn))) {
      if (!inGuardCone(heading(dx, dz), target.yaw)) return
      return projection(source.kind, attack, phase, source.yaw, dx, dz, target.yaw, dt, undefined, source.drawIn)
    }
    previous = end
  }
}

// The short blade can pass beyond a close enemy if the elbow straightens
// all the way. Forecast the distance at the end of the step. Decide before
// the cut crosses centre and keep the same arc through a cleave or block.
function gatherKnife(actors: Fighter[]) {
  for (const a of actors) {
    if (a.kind !== 'rider' || !a.attack || !MOVES[a.attack].sweep || a.contacted.size ||
        a.phase === 'recover' || (a.phase === 'active' && a.phaseT > .18)) continue
    const move = MOVES[a.attack]
    const t = Math.max(0, a.releaseIn + move.active * .42)
    const forward = a.forecast(t)
    let inside = 0
    for (const b of actors) {
      if (!opposed(a, b) || b.hp <= 0 || b.submerged) continue
      const x = b.x - a.x, z = b.z - a.z
      const gap = Math.hypot(x, z)
      if (gap > 2.4) continue
      const ahead = -(x * Math.sin(a.yaw) + z * Math.cos(a.yaw)) / Math.max(.001, gap)
      const distance = Math.max(2 * BODY_RADIUS, Math.hypot(b.x - forward.x, b.z - forward.z))
      const slack = clamp(move.reach - distance - .182, 0, .267)
      inside = Math.max(inside, slack * smooth((ahead - .57) / .34))
    }
    a.drawIn = inside
  }
}

/** Keep defence decisions separate from animation. Only a fighter that
 * already raised their weapon may anticipate the nearest incoming edge. */
export function previewGuards(actors: Fighter[]) {
  gatherKnife(actors)
  for (const target of actors) {
    if (target.action !== 'guard') continue
    const last = target.guardIntercept
    const recoil = last && last.timeToImpact <= 0 && target.hitAge < horizon
    let best: GuardPoint | undefined
    for (const source of actors) {
      if (!opposed(source, target) || target.drawnBy(source)) continue
      const point = incoming(source, target, best?.timeToImpact ?? horizon)
      if (point && (!best || point.timeToImpact < best.timeToImpact)) best = point
    }
    target.guardIntercept = best ?? (recoil ? { ...last, timeToImpact: -target.hitAge } : undefined)
  }
}
