import type { Army } from '../shared.ts'
import { ramp, recruit, type Warrior } from './motion.ts'

// Each file runs along an unobstructed strip. Adjacent files share a clock,
// so a thrust can travel down the line before an individual breaks through.
type Strip = [x: number, z: number, halfLength: number]
type Company = [dx: number, dz: number, strips: Strip[]]
const flank = Math.PI * 11 / 16
const companies: Company[] = [
  [1, 0, [
    [3.8, -24.2, 7.3], [3.8, -26.5, 7.4], [3.8, -28.8, 7.6],
    [3.8, -31.1, 7.7], [3.8, -33.4, 7.7], [3.8, -35.7, 7.7],
    [3.8, -38, 7.7], [3.8, -40.3, 7.7], [3.8, -42.6, 7.3],
  ]],
  [-1, 0, [
    [-11.65, -30.7, 6.6], [-11.65, -33, 6.6], [-11.65, -35.3, 6.6],
    [-11.65, -37.6, 6.6], [-11.65, -39.9, 6.6], [-10.85, -42.2, 5.85],
  ]],
  [1, 0, [[20, -30.8, 6.5], [20, -33.1, 6.5], [20, -35.4, 6.5], [20, -37.7, 5.7]]],
  [1, 0, [
    [30.6, -27.2, 5.3], [31.35, -24.9, 5.4], [31.8, -22.6, 5.75],
    [32.2, -20.3, 6.45], [32.1, -18, 7.3], [32.9, -15.7, 7.3],
    [33.8, -13.4, 6.85], [35.25, -11.1, 7], [35.25, -8.8, 6.5],
    [32.35, -6.5, 5.2], [28, -4.2, 5.1], [26.2, -1.9, 3.9],
  ]],
  [-1, 0, [
    [-30.9, 13.65, 4.4], [-27, 16, 8.8], [-26.2, 18.3, 7.4],
    [-22.4, 20.6, 5], [-19.65, 22.9, 3.6],
  ]],
  [1, 0, [
    [5.5, 31.6, 8], [5.5, 33.9, 8], [5.5, 36.2, 8],
    [5.5, 38.5, 8], [5.5, 40.8, 8], [5.5, 43.1, 8],
  ]],
  [-1, 0, [[-9.45, 32.5, 3.85], [-8.05, 34.8, 3.6], [-7.1, 37.1, 3.4]]],
  [1, 0, [[4.3, 24.6, 3.65], [5.5, 26.9, 5.6], [5.5, 29.2, 6.85]]],
  [0, -1, [[-24, 0.8, 3.0]]],
  [0, -1, [[-16.3, -25.85, 3.35]]],
  [Math.cos(flank), Math.sin(flank), [[-29, 7, 5.3]]],
  [-Math.cos(flank), -Math.sin(flank), [[24, 3, 3.6]]],
]

// Both ends of a file close around the same crossing point, 1.66 m apart.
export const attackMark = .937
export const blockMark = .723
export const closeDistance = attackMark + blockMark
const tau = 2 * Math.PI
const ranks = [1, 3, 2]
const mix = (a: number, b: number, t: number) => a + (b - a) * t

// The common blade spans 1.215 local metres including its grip. Compensate
// for instance height so a taller soldier still carries the same pattern.
const length = { rider: .481, guard: .789, heavy: .837, captain: .949 }
function muster(seed: number, army: Army, side: number) {
  const kind = side > 0 ? army : 'rider'
  const member = recruit(seed, side > 0, kind)
  member.breadth = 1 + (member.breadth - 1) * .39
  member.reach = length[kind] / (1.215 * member.scale)
  if (kind === 'heavy') member.cape = 0.95 + 0.05 * Math.sin(seed)
  if (kind === 'guard') member.guard *= 0.44
  return member
}

function file(army: Army, block: number, column: number, dx: number, dz: number, strip: Strip) {
  const [x, z, length] = strip
  const seed = 3.18 + 19.67 * block + column * 4.19
  const beat = army === 'guard' ? 1.33 : army === 'heavy' ? 1.61 : 1.15
  const tempo = beat + (army === 'guard' ? 0 : 0.087 * Math.sin(seed))
  const strikes = 3 + ((army === 'guard' ? block : block + column) % 2)
  const impact = (strikes - 0.49) * tempo
  const advance = army === 'heavy' ? 1.91 : army === 'guard' ? 2.21 : 2.04
  const offset = block * 3.39 + column * (army === 'guard' ? 0.095 : 0.38)
    + (army === 'guard' ? 0.035 : 0.55) * (1 + Math.sin(seed))
  const allies = Array.from({ length: 3 }, (_, i) => muster(seed + i * 8.75, army, -1))
  const enemies = Array.from({ length: 3 }, (_, i) => muster(seed + i * 8.75 + 3.62, army, 1))
  return {
    army, block, column, x, z, dx, dz, length, seed, tempo, strikes, impact, advance, offset,
    allies, enemies, quality: ranks[column % ranks.length],
    first: (block + Math.floor(column / 3)) % 2 ? -1 : 1,
    gap: Math.min(2.72, 0.46 * (length - 2.27)),
    far: 0.86 * length, near: 0.665 * length + 0.3,
    // Two active fighters and two reserves, plus one casualty during a breach.
    line: [allies[0], enemies[0], allies[1], enemies[1], allies[2]],
    count: 0,
  }
}
type FormationFile = ReturnType<typeof file>
export const maximum = companies.reduce((n, company) => n + company[2].length * 5, 0)

export function arrangeArmy(army: Army) {
  // All routes are fixed. Tests sample their full width against canStage,
  // avoiding thousands of collision queries at the start of a battle.
  const result: FormationFile[] = []
  companies.forEach(([dx, dz, strips], block) => {
    strips.forEach((strip, column) => {
      result.push(file(army, block, column, dx, dz, strip))
    })
  })
  return result
}

function station(f: FormationFile, w: Warrior, side: number, distance: number, lateral: number, angle = 0) {
  w.x = f.x + f.dx * distance - f.dz * lateral
  w.z = f.z + f.dz * distance + f.dx * lateral
  const c = Math.cos(angle), s = Math.sin(angle)
  w.fx = -side * (f.dx * c - f.dz * s)
  w.fz = -side * (f.dz * c + f.dx * s)
  f.line[f.count++] = w
}

function reserve(f: FormationFile, w: Warrior, side: number, start: number, stop: number, travel: number, fresh: boolean) {
  const progress = ramp(0, 1, travel)
  const speed = 4 * progress * (1 - progress)
  const d = (start - stop) * progress
  const forward = stop < f.near
  const turn = w.troop === 'captain' ? 0.38 : 0.13
  w.windup = w.cut = w.parry = w.flinch = w.lunge = w.fall = w.finish = 0
  w.sweep = w.thrust = false
  w.pivot = w.stepX = w.stepZ = 0
  w.presence = fresh ? ramp(0.23, 0.50, travel) : 1
  w.plume = fresh ? ramp(0, 0.26, travel) * (1 - ramp(0.47, 1, travel)) : 0
  w.run = speed * (forward ? 0.96 : 0.66)
  w.stride = w.seed + tau * d / (2.54 * w.scale)
  const offset = 0.21 * Math.sin(w.seed) * (forward ? 1 - progress : 1)
  station(f, w, side, side * (start - d), offset - side * turn * speed, turn * speed)
}

/** A relieving soldier inherits the front position at the end of a breach.
 * Swapping the role, rather than moving a casualty back to its feet, makes
 * the choreography reproducible after a camera turn or a zero-time update. */
export function moveFile(f: FormationFile, time: number) {
  const clock = time + f.offset
  const period = f.impact + f.advance
  const leg = Math.floor(clock / period)
  const local = clock - period * leg
  const winner = leg % 2 ? -f.first : f.first
  const breach = Math.max(0, (local - f.impact) / f.advance)
  const through = ramp(0.08, 0.94, breach)
  const beat = Math.min(local / f.tempo, f.strikes - 0.001)
  const strike = Math.floor(beat), phase = beat - strike
  const final = strike === f.strikes - 1
  const enemy = final ? winner > 0 : f.army === 'heavy' ? strike !== 2 : strike % 2 === 0
  const attack = enemy ? 1 : -1
  const thrust = enemy ? f.army === 'guard' : (strike + leg + f.column) % 3 === 0
  const sweep = !thrust && (enemy ? f.army === 'captain' : (strike + leg) % 2 === 0)
  const cut = ramp(0.28, 0.48, phase) * (1 - ramp(0.56, 0.87, phase))
  const recoil = ramp(0.54, 0.65, phase) * (1 - ramp(0.65, 0.94, phase))
  const parry = ramp(0.17, 0.47, phase) * (1 - ramp(0.56, 0.82, phase))
  const press = ramp(0, f.impact, local)
  const line = winner * f.gap * mix(1 - 0.48 * press, -1, through)
  const arc = f.army === 'captain' ? 0.43 : f.army === 'heavy' ? 0.19 : 0.082
  const orbit = arc * Math.sin(Math.PI * press) * Math.sin(f.seed + 2.71 * local)
  const charge = 4 * through * (1 - through)
  f.count = 0
  for (let side = -1; side <= 1; side += 2) {
    const soldiers = side < 0 ? f.allies : f.enemies
    const index = Math.floor((leg + Number(side !== f.first)) / 2) % 3
    const lead = soldiers[index]
    const support = soldiers[(index + 1) % 3]
    const advancing = side === winner
    const fallen = !advancing && local >= f.impact
    const hits = side === attack
    lead.run = advancing ? charge * Math.min(1, 0.38 * f.gap) : 0
    lead.stride = lead.seed + tau * through * 1.52 * f.gap / (2.54 * lead.scale)
    lead.thrust = thrust
    lead.sweep = sweep
    lead.lunge = hits ? ramp(0.23, 0.47, phase) * (1 - ramp(0.61, 0.91, phase)) : 0
    lead.windup = hits ? ramp(0.04, 0.28, phase) * (1 - ramp(0.28, 0.48, phase)) : 0
    lead.cut = hits ? cut : 0
    lead.finish = final && hits ? cut : 0
    lead.parry = hits ? 0 : parry * (final ? 0.33 : 1)
    lead.flinch = hits ? 0 : recoil
    lead.stepX = 0
    lead.stepZ = side * winner * 0.48 * f.gap * 6 * press * (1 - press) / f.impact
    lead.pivot = 2.71 * arc * Math.sin(Math.PI * press) * Math.cos(f.seed + 2.71 * local)
    lead.fall = fallen ? ramp(0, lead.troop === 'heavy' ? 0.92 : 0.75, local - f.impact) : 0
    lead.presence = fallen ? 1 - ramp(0.62, 0.89, breach) : 1
    lead.plume = fallen ? -ramp(0.15, 0.40, breach) * (1 - ramp(0.77, 1, breach)) : 0
    if (fallen) {
      station(f, lead, side, winner * 0.52 * f.gap + side * (1.07 + 0.36 * lead.fall),
        -(0.47 + 0.10 * lead.guard) * lead.fall, side * (0.52 + 0.28 * lead.guard) * lead.fall)
    } else {
      const distance = hits ? .65 : closeDistance - .65
      const spacing = mix(1.12, distance, hits ? lead.cut : parry)
        - .155 * lead.finish + .23 * lead.flinch
      const flank = advancing ? (lead.troop === 'captain' ? 0.71 : 0.47) * charge : 0
      station(f, lead, side, line + side * spacing * Math.cos(orbit), side * spacing * Math.sin(orbit) + flank, orbit)
    }
    if (advancing) reserve(f, support, side, f.far, f.near, breach, false)
    else reserve(f, support, side, f.near, f.gap + 1.12, (breach - 0.17) / 0.83, false)
    if (fallen) reserve(f, soldiers[(index + 2) % 3], side, f.length, f.far, (breach - 0.29) / 0.71, true)
  }
}
