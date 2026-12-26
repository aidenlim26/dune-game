import { canStage } from '../world/index.ts'
import type { Kind } from '../shared.ts'

/** One engagement occupies a strip between two rally points. On long strips
 * one side breaks away and the other pursues. They exchange roles on the return.
 * Short strips stay in close combat. Coordinates are deliberately asymmetric. */
type Strip = [x: number, z: number, endX: number, endZ: number, offset?: number]
const fronts: Strip[][] = [
  [
    // The first breaches on each side of the ring, present even at low quality.
    [-2, -25, -1, -25.2], [9, -26, 10, -25.6], [-16, -24, -15.2, -24.7],
    [24, -1, 24.4, 0], [28.6, -12, 29, -11],
    [17, 15, 16.2, 15.8], [2, 26, 3, 26.5], [-19, 19, -18, 20],
    [-23, 0, -23, -1], [-30, 10, -31, 15],
    [-17, -33, 2, -31, 5.4], [6, -35, 19, -33, 15.9], [-8, 34, 11, 38],
  ],
  [
    // Drifting pockets between the rapid charges.
    [4, -28, 5, -28.5], [13, -30, 14, -29.7], [-12, -30, -11, -29.7],
    [21, -16, 22, -16], [25, -4, 31, -6], [-22, -6, -22.5, -5],
    [7, 23, 7.3, 24], [-27, 18, -21, 15.5], [11, 28, 12, 29],
    [-15, -36, 2, -34, 5.2], [3, -39, 18, -36], [-6, 38, 12, 41],
    [-11, 32, 4, 31],
  ],
  [
    // The far lines bunch and stretch at different rates.
    [-17, -39, -3, -38], [2, -42, 16, -40], [-6, -42, -7, -42.5],
    [8, -31.4, 9, -31.5], [-5, -36.25, -4, -36.2], [19, -30, 20, -29.9],
    [-17, -28, -16.5, -29], [5, -24, 6, -23.6],
    [29, -8.6, 30, -8.6], [-36, 16, -35.74, 16.97], [-16, 23, -16, 24],
    [9, 33, 10, 33.3], [-5, 42, 8, 43.38], [-11, 36, -10.5, 36.8],
  ],
]

const tau = 2 * Math.PI
const smooth = (x: number) => x * x * (3 - 2 * x)
export function ramp(a: number, b: number, x: number) {
  return smooth(Math.min(1, Math.max(0, (x - a) / (b - a))))
}

// Both ends of a file close around the same crossing point, 1.66 m apart.
export const attackMark = .937
export const blockMark = .723
export const closeDistance = attackMark + blockMark

// Preserve one physical weapon length per uniform across both background
// formations. The instanced weapon covers 1.215 local meters with its grip.
const length = { rider: .4815, guard: .789, heavy: .837, captain: .949 }
export function recruit(seed: number, troop: Kind) {
  const pick = (n: number) => 0.5 + 0.5 * Math.sin(n * seed)
  const scale = .946 + .11 * pick(8.2)
  return {
    pale: troop !== 'rider', seed, troop, fall: 0, finish: 0, presence: 1, plume: 0,
    scale, breadth: .961 + .078 * pick(4.8),
    cape: troop === 'heavy' ? .95 + .05 * Math.sin(seed) : .73 + .35 * pick(9.1),
    tint: .73 + .38 * pick(5.9),
    guard: Math.sin(seed * 2.73) * (troop === 'guard' ? .44 : 1),
    reach: length[troop] / (1.215 * scale),
    x: 0, z: 0, fx: 1, fz: 0,
    run: 0, stride: 0, stepX: 0, stepZ: 0, pivot: 0, lunge: 0,
    windup: 0, cut: 0, parry: 0, flinch: 0, thrust: false, sweep: false,
  }
}
export type Warrior = ReturnType<typeof recruit>

function engagement([x, z, endX, endZ, offset = 0]: Strip, i: number) {
  const seed = 2.15 + 5.739 * i
  const length = Math.hypot(endX - x, endZ - z)
  const dx = (endX - x) / length, dz = (endZ - z) / length
  // Leave room at either end for the guard stance, sidestep and recoil.
  for (let d = -1.75; d <= length + 1.8; d += 0.45) {
    const px = x + dx * d, pz = z + dz * d
    if (!canStage(px, pz, 1.15) || Math.hypot(px, pz) < 21.8) return
  }
  const beat = 1.62 + 0.44 * Math.sin(seed * 2.37)
  const exchanges = 2 + (i % 3)
  const chase = length > 3 ? length / (3.9 + 0.43 * Math.sin(seed)) + 0.91 : 0
  const pale = Math.cos(seed * 5.1) < 0
  return {
    x, z, length, dx, dz, seed, beat, rest: beat * exchanges, chase, offset: seed * 12.7 + offset,
    a: recruit(seed, pale ? 'guard' : 'rider'), b: recruit(seed + 1.34, pale ? 'rider' : 'guard'),
  }
}

export function arrangeFronts() {
  let i = 0
  return fronts.map(band => band.map(strip => engagement(strip, i++)).filter(e => e !== undefined))
}
type Engagement = ReturnType<typeof arrangeFronts>[number][number]

/** Integral of a trapezoidal speed profile, so boots can follow distance
 * travelled while the runners accelerate and stop. */
function distance(t: number, duration: number, ease: number) {
  if (t < ease) return t * t / (2 * ease)
  if (t < duration - ease) return t - 0.5 * ease
  return duration - ease - (duration - t) ** 2 / (2 * ease)
}

function advance(e: Engagement, who: Warrior, side: number, time: number, leg: number, t: number) {
  const direction = leg % 2 === 0 ? 1 : -1
  const moving = t > e.rest
  const strike = Math.floor(t / e.beat)
  const beat = t / e.beat - strike
  const attack = (strike + leg) % 2 === 0 ? side === -1 : side === 1
  const hit = !moving ? ramp(0.32, 0.49, beat) * (1 - ramp(0.54, 0.84, beat)) : 0
  const recoil = !moving ? ramp(0.54, 0.64, beat) * (1 - ramp(0.64, 0.95, beat)) : 0
  const pattern = (strike + leg + Math.floor(e.seed)) % 4
  who.thrust = pattern === 0
  who.sweep = pattern === 2
  who.lunge = !moving && attack ? ramp(0.255, 0.47, beat) * (1 - ramp(0.61, 0.91, beat)) : 0
  who.windup = !moving && attack ? ramp(0.06, 0.32, beat) * (1 - ramp(0.32, 0.49, beat)) : 0
  who.cut = attack ? hit : 0
  who.parry = !moving && !attack ? ramp(0.20, 0.47, beat) * (1 - ramp(0.56, 0.82, beat)) : 0
  who.flinch = attack ? 0 : recoil
  who.run = who.stride = 0

  const pressure = time * 1.13 + e.seed
  const pace = e.chase ? 0 : 0.42 * e.length * Math.cos(pressure)
  let along = e.chase ? (direction === 1 ? 0 : e.length) : e.length * (0.5 + 0.37 * Math.sin(pressure))
  let turn = 0
  if (moving) {
    const leading = side === direction
    const duration = e.chase - 0.39
    const seconds = Math.min(duration, Math.max(0, t - e.rest - (leading ? 0 : 0.39)))
    const speed = e.length / (duration - 0.32)
    const travel = distance(seconds, duration, 0.32) * speed
    along += direction * travel
    who.run = ramp(0, 0.32, seconds) * ramp(0, 0.32, duration - seconds)
    who.stride = tau * travel / (2.54 * who.scale) + who.seed
    if (leading) turn = Math.PI * ramp(0, 0.39, seconds) * ramp(0, 0.39, duration - seconds)
  }

  const space = 1.12 - (2.24 - closeDistance - .05) * who.cut - .05 * who.parry + .23 * who.flinch
  const arc = 1.36 * time + e.seed
  const circle = 0.30 * Math.sin(arc) * (1 - who.run)
  const c = Math.cos(circle), s = Math.sin(circle)
  const ux = e.dx * c - e.dz * s, uz = e.dz * c + e.dx * s
  // Velocity in the fighter's own frame for planting each foot in a shuffle.
  who.pivot = 0.408 * Math.cos(arc)
  who.stepX = side * pace * s - who.pivot * space
  who.stepZ = side * pace * c
  who.x = e.x + e.dx * along + side * space * ux
  who.z = e.z + e.dz * along + side * space * uz
  who.fx = -side * (ux * Math.cos(turn) - uz * Math.sin(turn))
  who.fz = -side * (uz * Math.cos(turn) + ux * Math.sin(turn))
}

export function movePair(e: Engagement, time: number) {
  const clock = time + e.offset
  const period = e.rest + e.chase
  const leg = Math.floor(clock / period)
  const t = clock - leg * period
  advance(e, e.a, -1, time, leg, t)
  advance(e, e.b, 1, time, leg, t)
}
