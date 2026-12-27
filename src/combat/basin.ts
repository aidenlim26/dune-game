import type { Harvest, Input, Pylon } from '../shared.ts'
import type { Fighter } from './fighter.ts'
import { clamp, smooth } from './geometry.ts'
import { BODY_RADIUS } from './moves.ts'

export const BASIN = 60
export const GATE = -16
export const BAY = 7.8
export const BACK = -34
export const SAFE = -4
export const HEART = { x: 0, z: -30, radius: 1.12 }
export const FEEDS = [-6.82, 6.82].map(x => ({ x, z: -24.5, radius: .56 }))
const fixtures = [HEART, ...FEEDS]
export const RUNOUT = 14
export const BLAST = 3.8
export const RELOAD = 1.44
export const RIDE_END = 8
export const PYLONS = {
  barracks: { x: -13, y: 8.5, z: -12.5 },
  guns: { x: 13, y: 8.5, z: -12.5 },
} as const
export const systems: Pylon[] = ['barracks', 'guns']
export const AIM_RADIUS = 3.05
export const walls = [
  { left: -26, right: -BAY, back: -42, front: GATE },
  { left: BAY, right: 26, back: -42, front: GATE },
  { left: -BAY, right: BAY, back: -42, front: BACK },
]

// Track housings extend a metre beyond the inset service door.
const obstacles = walls.map(w => w.front === GATE ? { ...w, front: GATE + 1.08 } : w)

export function confine(f: Fighter) {
  const r = Math.hypot(f.x, f.z)
  if (r > BASIN - BODY_RADIUS) {
    const scale = (BASIN - BODY_RADIUS) / r
    f.x *= scale
    f.z *= scale
  }
  for (const wall of obstacles) {
    const l = wall.left - BODY_RADIUS, r = wall.right + BODY_RADIUS
    const b = wall.back - BODY_RADIUS, t = wall.front + BODY_RADIUS
    if (f.x <= l || f.x >= r || f.z <= b || f.z >= t) continue
    const d = Math.min(f.x - l, r - f.x, f.z - b, t - f.z)
    if (d === t - f.z) f.z = t
    else if (d === f.z - b) f.z = b
    else f.x = d === f.x - l ? l : r
  }
  for (const target of fixtures) {
    let dx = f.x - target.x
    const dz = f.z - target.z
    const reach = target.radius + BODY_RADIUS
    if (dx * dx + dz * dz >= reach * reach) continue
    // Wall-mounted feeds have no passable space behind them.
    if (target !== HEART && dx * target.x >= 0) dx = -Math.sign(target.x) * .2
    const gap = Math.hypot(dx, dz)
    f.x = target.x + (gap ? dx / gap : 0) * reach
    f.z = target.z + (gap ? dz / gap : 1) * reach
  }
}

// The lens follows the same vertical hulls that constrain feet, rolls and dives.
export function cameraClearance(x: number, z: number, dx: number, dz: number) {
  let fraction = 1
  for (const w of obstacles) {
    const ax = (w.left - .12 - x) / (dx || 1e-8), bx = (w.right + .12 - x) / (dx || 1e-8)
    const az = (w.back - .12 - z) / (dz || 1e-8), bz = (w.front + .12 - z) / (dz || 1e-8)
    const near = Math.max(Math.min(ax, bx), Math.min(az, bz))
    const far = Math.min(Math.max(ax, bx), Math.max(az, bz))
    if (near >= 0 && near < far) fraction = Math.min(fraction, near)
  }
  // Use a circular cross-section at the core. Box corners put the ray
  // origin inside the obstacle as the rider circles it at blade distance.
  const aa = dx * dx + dz * dz
  if (aa > 1e-9) for (const fixture of fixtures) {
    const ox = x - fixture.x, oz = z - fixture.z
    const b = ox * dx + oz * dz
    if (b >= 0) continue
    const cc = ox * ox + oz * oz - (fixture.radius + .19) ** 2
    const disc = b * b - aa * cc
    if (disc >= 0) fraction = Math.min(fraction, Math.max(0, (-b - Math.sqrt(disc)) / aa))
  }
  return fraction
}

export function wingPosition(player: { x: number; z: number }, time: number, side: number) {
  const t = time + side * .47
  const arc = smooth((player.z - RIDE_END) / 20)
  return {
    x: player.x * (.84 - .28 * arc) + side * (7.74 + (4.11 + 2.6 * Math.sin(t * .82)) * arc),
    z: player.z - 2 - arc * (8.9 + side * 2.8 - 1.42 * Math.sin(t * 1.41)),
    yaw: side * (.08 + arc * (.43 + .46 * Math.sin(t * .8))),
    height: 3.09 + Math.sin(t * 2.45) * .79,
  }
}

export function rideHeight(time: number, landedAt: number) {
  const bank = 2.86 + .31 * Math.sin(time * 3.5) + .12 * Math.sin(time * 5.8)
  return bank * (landedAt < 0 ? 1 : 1 - smooth((time - landedAt) / .59))
}

export function intercept(lens: NonNullable<Input['sight']>) {
  const front = Math.cos(lens.yaw)
  const range = clamp((lens.z - PYLONS.guns.z) / Math.max(.05, front), 0, 85)
  const end = { x: lens.x - Math.sin(lens.yaw) * range, y: lens.y + Math.tan(lens.pitch) * range, z: lens.z - front * range }
  const hit = systems.find(key => {
    const p = PYLONS[key]
    return Math.hypot(end.x - p.x, end.y - p.y, end.z - p.z) <= AIM_RADIUS
  }) ?? null
  return { end, hit }
}

export function shot(player: { x: number; z: number }, input: Input, time: number) {
  const height = rideHeight(time, -1)
  const lens = input.sight ?? { x: player.x, y: height + 1.5, z: player.z, yaw: input.yaw, pitch: .08 }
  const side = Math.sin(lens.yaw), front = Math.cos(lens.yaw)
  const { end, hit } = intercept(lens)
  const start = { x: player.x + .25 * front - side, y: height + 1.52, z: player.z - .25 * side - front }
  const duration = clamp(Math.hypot(end.x - start.x, end.z - start.z) / 78, .29, .98)
  return { start, end, fired: time, duration, hit }
}

export const gateOpen = (h: Harvest, time: number) => h.disabled ? smooth((time - h.brokenAt) / 1.41) : 0
