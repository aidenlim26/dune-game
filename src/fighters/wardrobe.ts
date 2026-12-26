import type { Kind } from '../shared'
import { cloth, enamel, hide, metal } from './tailor'
import type { Finish, Point, Tailor } from './tailor'
import { buckleFrame, inset, panel, pouch, stud, tape } from './harness'
import type { Cut } from './harness'

export const graphite = hide(0x242529)
export const black = cloth(0x17181c)
export const brass = metal(0xd3a36a)
export const steel = metal(0x858383)
export const buckle = metal(0x494849)
export const earth = hide(0x624634)
export const umber = hide(0x443431)

interface Palette {
  shell: Finish
  edge: Finish
  under: Finish
  webbing: Finish
  textile: Finish
  lining: Finish
  red: Finish
}
export const kit: Record<Kind, Palette> = {
  rider: {
    shell: hide(0x443f3a), edge: metal(0xa78d6b), under: cloth(0x363537),
    webbing: hide(0x704c32), textile: cloth(0xb39573), lining: cloth(0x80674e), red: cloth(0x995433),
  },
  guard: {
    shell: enamel(0xd9d1bd), edge: enamel(0x978e7e), under: cloth(0x3e3c39),
    webbing: hide(0x514b44), textile: cloth(0xafa491), lining: cloth(0x7d7364), red: cloth(0xa74127),
  },
  heavy: {
    shell: metal(0x4a4846), edge: metal(0x817967), under: cloth(0x2a292a),
    webbing: hide(0x433630), textile: cloth(0x655548), lining: cloth(0x373433), red: cloth(0xbd592e),
  },
  captain: {
    shell: [0x392e2b, 0.34, 0.31], edge: metal(0xc68046), under: cloth(0x282323),
    webbing: hide(0x633325), textile: cloth(0x902f20), lining: cloth(0x511f19), red: cloth(0xce5e30),
  },
}

/** A moulded lip hides the join between two adjoining pieces. */
export function rim(
  g: Tailor, mat: Finish, y: number, rx: number, rz: number, height: number,
  lean = 0, z = 0, sides = 16,
) {
  const h = height * 0.5
  g.shell(mat, [
    [y + h, rx - 0.006, rz - 0.006, 0, z, 0.72],
    [y + h * 0.68, rx, rz, 0, z, 1.25],
    [y - h * 0.7, rx, rz, 0, z],
    [y - h, rx - 0.006, rz - 0.006, 0, z, 0.58],
  ], { sides, deform(p) { p.y += p.x * lean } })
}

const { cos, sin, abs, PI } = Math
const canvas = cloth(0x766454)
const cordovan = hide(0x805239)
const flax = cloth(0xd5b482)
const soot = hide(0x332e2a)

function belt(g: Tailor, kind: Kind) {
  const p = kit[kind], rider = kind === 'rider', lord = kind === 'captain'
  g.at('hips')
  g.shell(p.under, [
    [0.197, 0.129, 0.096], [0.111, 0.16, 0.116], [0.038, 0.173, 0.12],
    [0.005, 0.181, 0.128], [-0.038, 0.17, 0.124, 0, 0.008],
    [-0.077, 0.14, 0.109, 0, 0.008, 0.74], [-0.099, 0.071, 0.079],
    [-0.109, 0.005, 0.006],
  ], { wrinkle: 0.004, exponent: 0.82, sides: 16 })
  // Compress the sash at belt height. The fabric flares back out at the hips.
  const sash = rider ? p.lining : lord ? p.textile : p.webbing
  for (const i of [0, 1, 3, 4]) {
    const width = 0.17 + i * 0.004
    const y = 0.157 - i * 0.032
    g.shell(i === 3 && rider ? canvas : sash, [
      [y + 0.032, width - 0.016, width - 0.061, 0, 0, 0.48],
      [y + 0.014, width, width - 0.041],
      [y - 0.005, width + 0.002, width - 0.041, 0, 0, 1.22],
      [y - 0.024, width - 0.014, width - 0.056, 0, 0, 0.45],
    ], {
      wrinkle: 0.004, sides: 22,
      deform(v, a) { v.y += 0.023 * sin(a + i * 1.05) + 0.008 * cos(3 * a - i * 0.69) - 0.074 * v.x },
    })
  }
  rim(g, graphite, 0.077, 0.191, 0.149, 0.064, -0.077, 0, 26)
  const band: Cut = (u, v, d) => {
    const a = (u - 0.5) * PI * 2
    const x = sin(a) * (0.194 + d)
    return [x, 0.103 - 0.051 * v - 0.077 * x, -cos(a) * (0.152 + d)]
  }
  panel(g, p.webbing, band, 1.1, 0.051, 32, 1, 0.004)
  for (const v of [0.09, 0.91]) tape(g, rider ? canvas : p.lining, band, [0, v], [1, v], 0.034, 0.0014, 32)
  const clasp = inset(band, 0.45, 0.533, -0.081, 1.081, 0.002)
  panel(g, soot, clasp, 0.098, 0.059, 4, 1, 0.004)
  buckleFrame(g, lord ? brass : p.edge, clasp, 0.098, 0.059)
  for (const u of [0.438, 0.545, 0.698, 0.839, 0.953, 0.257]) {
    panel(g, u === 0.545 ? p.red : graphite, inset(band, u - 0.008, u + 0.008, -0.15, 1.15, 0.006),
      0.018, 0.066, 1, 2, 0.006)
  }
  const pockets = [
    [-0.69, 0.085, 0.091], [-1.54, 0.121, 0.101], [-2.29, 0.078, 0.097],
    [0.62, 0.073, 0.096], [1.39, 0.097, 0.084], [2.57, 0.127, 0.117],
  ]
  for (const [i, [a, w, h]] of pockets.entries()) {
    const x = sin(a) * 0.192, z = -cos(a) * 0.15
    const flap = rider ? (i % 2 ? earth : canvas) : (i % 2 ? p.shell : p.webbing)
    pouch(g, i % 2 ? p.webbing : umber, flap,
      p.edge, [x, 0.071 - x * 0.093 + 0.006 * sin(i * 3.8), z], a, w, h, w * 0.39 + 0.004, -0.087 * cos(i))
  }
  // A wrapped field filter hangs in a cradle on the open right quarter.
  const a = 1.93, x = 0.199 * sin(a), z = -0.167 * cos(a)
  const body = rider ? hide(0x544538) : p.shell
  g.shell(body, [
    [0.128, 0.011, 0.011, x, z], [0.105, 0.02, 0.019, x, z],
    [0.093, 0.036, 0.034, x, z], [0.077, 0.036, 0.033, x, z],
    [0.003, 0.036, 0.033, x, z], [-0.014, 0.029, 0.029, x, z],
    [-0.017, 0.002, 0.002, x, z],
  ], { sides: 12 })
  for (const [y, r] of [[0.119, 0.022], [0.083, 0.041], [0.012, 0.04]]) {
    g.shell(y === 0.119 ? p.edge : graphite, [
      [y + 0.011, r * 0.76, r * 0.76, x, z], [y + 0.008, r, r, x, z, 1.24],
      [y - 0.009, r, r, x, z], [y - 0.012, r * 0.81, r * 0.81, x, z, 0.51],
    ], { sides: 12 })
  }
  stud(g, p.edge, [x + 0.036, 0.082, z + 0.012], 0.007, a)
  g.cord(soot, [[x, 0.124, z], [x - 0.012, 0.143, z + 0.012], [x - 0.038, 0.144, z + 0.021],
    [x - 0.048, 0.091, z + 0.034]], 0.006)
}

function harness(g: Tailor, kind: Kind, bulk: number) {
  const p = kit[kind], rider = kind === 'rider', lord = kind === 'captain'
  // Fit the strap underneath the scarf. Turn it into the side seam at the
  // waist so a torso twist never leaves a free end floating above the belt.
  const profile = [0.08, 0.155, 0.169, 0.177, 0.176, 0.168, 0.16, 0.152, 0.145, 0.151, 0.142]
  const sling: Cut = (u, v, d) => {
    const offset = (u - 0.5) * 0.063
    const x = 0.135 - 0.267 * v + offset * (1 - v ** 13)
    const y = 0.47 - 0.421 * v - 0.694 * offset
    const f = Math.min(9.999, 10 * Math.max(0, v + offset * 1.64)), i = Math.floor(f)
    const depth = profile[i] + (profile[i + 1] - profile[i]) * (f - i)
    const width = 0.171 + bulk + 0.045 * Math.min(1, Math.max(0, (y - 0.147) * 5.3))
    const curve = Math.sqrt(1 - Math.min(0.995, abs(x / width) ** 2.43))
    const tuck = rider || lord ? 0.061 * Math.min(1, Math.max(0, (0.522 - v) * 11)) : 0
    return [x, y, -((depth + bulk + d) * curve - tuck - 0.082 * v ** 31)]
  }
  const start = rider || lord ? 0.399 : 0.03
  const rows = rider || lord ? 13 : 18
  panel(g, graphite, inset(sling, 0, 1, start, 1), 0.072, 0.54 * (1 - start), 2, rows, 0.007)
  const strap = inset(sling, 0.062, 0.938, 0.03, 0.97, 0.004)
  panel(g, rider ? earth : p.webbing, inset(strap, 0, 1, start, 1), 0.062, 0.51 * (1 - start), 2, rows, 0.004)
  for (const u of [0.086, 0.914]) {
    tape(g, lord ? p.edge : rider ? flax : p.lining, strap, [u, start], [u, 0.924], 0.025, 0.0016, rows + 2)
  }
  for (let i = 0; i < 3; i++) {
    const v = 0.49 + i * 0.074
    const loop = inset(strap, -0.07, 1.07, v, v + 0.065, 0.013)
    panel(g, rider ? cordovan : p.shell, loop, 0.074, 0.034, 3, 2, 0.012)
    tape(g, graphite, loop, [0.11, 0.56], [0.89, 0.56], 0.236, 0.0016, 3)
    tape(g, i === 0 ? brass : p.edge, loop, [0.12, 0.52], [0.88, 0.52], 0.119, 0.0027, 3)
  }
  buckleFrame(g, rider ? p.edge : buckle, inset(strap, -0.062, 1.062, 0.728, 0.814, 0.002), 0.073, 0.048)
  if (rider) {
    // Mismatched thread and a short darn above a replacement strap.
    panel(g, p.red, inset(strap, 0.046, 0.954, 0.839, 0.891, 0.005), 0.056, 0.035, 3, 2, 0.004)
    for (let j = 0; j < 5; j++) {
      const a = 0.16 + 0.144 * j
      tape(g, flax, strap, [a, 0.853], [a + 0.067, 0.881 + j * 0.002], 0.019, 0.006, 1)
    }
  }
}

/** A scalloped centre leaves room at the flank for expansion pleats.
 * All the hard sections end above the twist joint. */
function cuirass(g: Tailor, kind: Kind) {
  const p = kit[kind], rider = kind === 'rider', lord = kind === 'captain', heavy = kind === 'heavy'
  const bulk = heavy ? 0.018 : lord ? 0.009 : 0
  g.at('chest')
  g.shell(p.under, [
    [0.539, 0.066, 0.067], [0.486, 0.082, 0.081], [0.46, 0.142, 0.093],
    [0.433, 0.191, 0.112], [0.39, 0.2, 0.126], [0.338, 0.194, 0.132, 0, -0.008],
    [0.285, 0.18, 0.123, 0, -0.007], [0.224, 0.162, 0.113], [0.164, 0.147, 0.107],
    [0.117, 0.144, 0.105], [0.069, 0.138, 0.107], [0.036, 0.129, 0.094],
    [-0.022, 0.107, 0.084], [-0.044, 0.091, 0.068],
  ], { sides: 18, wrinkle: 0.003, exponent: 0.81 })
  const count = lord ? 6 : 4
  for (let i = 0; i < count; i++) {
    const y = 0.068 + i * 0.225 / count
    const w = 0.159 + bulk + Math.max(0, y - 0.112) * 0.24
    const d = 0.122 + bulk + Math.max(0, y - 0.112) * 0.165
    const h = 0.225 / count
    g.shell(rider && i % 2 ? soot : p.shell, [
      [y + h + 0.007, w - 0.008, d - 0.005, 0, 0, 0.42],
      [y + h - 0.004, w + 0.004, d + 0.003], [y + 0.006, w, d],
      [y + 0.001, w, d, 0, 0, 1.28], [y - 0.006, w - 0.011, d - 0.009, 0, 0, 0.46],
    ], {
      exponent: 0.77, sides: 22,
      deform(v, a) {
        v.y -= 0.033 * Math.max(0, cos(a)) ** 4 + 0.01 * cos(4 * a)
        v.x *= 1 - 0.16 * Math.abs(sin(a)) ** 16
      },
    })
    for (const s of [-1, 1]) {
      const rib: Cut = (u, v, r) => {
        const a = 0.172 + (s > 0 ? u : 1 - u) * (0.933 - 0.15 * v)
        return [s * (w + r + 0.006) * sin(a) ** 0.77,
          y + h * (0.96 - 0.85 * v) - 0.033 * cos(a) ** 4 - 0.01 * cos(4 * a),
          -(d + r + 0.009) * cos(a) ** 0.77]
      }
      panel(g, rider ? hide(0x52473e) : p.shell, rib, 0.124, h * 0.88, 5, 1, 0.008)
      tape(g, lord ? p.edge : rider ? canvas : p.edge, rib, [0.09, 0.795], [0.91, 0.795], 0.056, 0.0016, 7)
      const flank: Cut = (u, v, r) => {
        const a = s * 1.58 + (u - 0.5) * 1.18
        return [(w + r + 0.003) * sin(a), y + h * (0.94 - v) - 0.013 * cos(4 * a),
          -(d + r + 0.014) * cos(a)]
      }
      panel(g, graphite, flank, 0.19, h, 5, 1, 0.008)
      for (const z of [0.25, 0.55]) {
        tape(g, rider ? canvas : p.webbing, flank, [0.124, z], [0.876, z + 0.08], 0.098, 0.0014, 8)
      }
    }
  }
  for (const s of [-1, 1]) {
    const breast: Cut = (u, v, r) => {
      const t = s > 0 ? u : 1 - u
      const a = 0.026 + t * (2.576 - 0.27 * cos(v * PI))
      const lift = sin(v * PI) ** 0.74
      const x = s * sin(a) * (0.19 + bulk + r + 0.018 * lift)
      return [x, 0.457 - v * 0.169 - (1 - v) * 0.044 * sin(a) - v * 0.048 * Math.max(0, cos(a)) ** 3,
        -cos(a) * (0.123 + 0.03 * lift + bulk + r - (lord ? 0.016 : 0)) - 0.014 * lift]
    }
    panel(g, p.shell, breast, 0.478, 0.198, 16, 6, 0.013)
    const end = s > 0 ? 0.417 : 0.583
    tape(g, rider ? earth : p.edge, breast, [0.032, 0.92], [0.968, 0.92], 0.02, 0.002, 18)
    if (!rider && !lord && s === -1) {
      // The compression vents sit clear of the shoulder webbing.
      for (let i = 0; i < (heavy ? 5 : 3); i++) {
        const u = 0.929 - i * 0.024
        tape(g, heavy && i === 0 ? p.red : graphite, breast, [u, 0.548], [u - 0.019, 0.726], 0.012, 0.0024, 2)
      }
    }
    const stay: Cut = (u, v, r) => {
      const a = s * (0.761 - v * 0.24) + (u - 0.5) * 0.238
      const y = 0.455 - v * 0.219
      const depth = 0.15 + bulk + 0.026 * sin(v * PI) + 0.006 * v - 0.034 * v ** 10
      return [(0.216 + bulk + r - 0.018 * v) * sin(a), y, -(depth + r) * cos(a)]
    }
    panel(g, p.webbing, stay, 0.049, 0.208, 3, 8, 0.008)
    for (const u of [0.132, 0.868]) tape(g, p.lining, stay, [u, 0.03], [u, 0.96], 0.037, 0.001, 8)
    if (s > 0) {
      const tab = inset(stay, -0.103, 1.103, 0.478, 0.748, 0.009)
      panel(g, graphite, tab, 0.06, 0.055, 2, 2, 0.009)
      tape(g, p.edge, tab, [0.114, 0.711], [0.886, 0.711], 0.089, 0.0015, 3)
      stud(g, rider ? brass : p.edge, tab(0.5, 0.418, 0.002), 0.01, 0.643)
    } else {
      buckleFrame(g, p.edge, inset(stay, -0.066, 1.066, 0.478, 0.731, 0.003), 0.058, 0.053)
    }
    const lug = inset(breast, end - 0.049, end + 0.049, 0.63, 0.93, 0.006)
    panel(g, graphite, lug, 0.045, 0.058, 2, 2, 0.006)
    stud(g, rider ? p.edge : steel, lug(0.5, 0.57, 0.002), 0.007, s * 1.138)
  }
  harness(g, kind, bulk)
  if (rider || lord) {
    if (rider) {
      // A compression hose follows the rear right flank. Both sockets are
      // on the torso so the line stays attached in a full twist.
      const pipe: Point[] = [
        [0.142, 0.083, 0.067], [0.159, 0.097, 0.078], [0.173, 0.152, 0.098],
        [0.183, 0.236, 0.107], [0.201, 0.324, 0.128], [0.206, 0.384, 0.136],
        [0.196, 0.436, 0.131], [0.165, 0.467, 0.106], [0.109, 0.482, 0.055],
      ]
      g.cord(graphite, pipe, 0.012, 8)
      g.cord(p.edge, pipe.slice(5, 7), [0.015, 0.014], 8)
      g.cord(p.webbing, pipe.slice(1, 3), [0.015, 0.013], 8)
      for (let i = 0; i < 4; i++) {
        const a: Point = [0.207 - i * 0.0021, 0.387 + i * 0.012, 0.136 - i * 0.0011]
        g.cord(soot, [a, [a[0] - 0.001, a[1] + 0.006, a[2]]], 0.016, 7)
      }
    }
    g.shell(p.lining, [
      [0.49, 0.137, 0.142], [0.48, 0.163, 0.183], [0.443, 0.219, 0.227],
      [0.409, 0.235, 0.261], [0.389, 0.214, 0.25, 0, 0, 0.61],
    ], { angle: PI, arc: 3.06, sides: 21, wrinkle: 0.007,
      deform(v, a, t) {
        v.y += 0.021 * Math.sin(a * 3.6) - 0.069 * Math.max(0, -Math.cos(a)) * t
      },
    })
    return
  }
  // A compact backplate and two wrapped filter flasks.
  g.case(p.shell, [0, 0.326, 0.134 + bulk], [0.127, 0.126, 0.045])
  for (const s of [-1, 1]) {
    const x = s * 0.068, z = 0.185 + bulk
    g.shell(p.webbing, [
      [0.445, 0.015, 0.014, x, z], [0.431, 0.037, 0.03, x, z],
      [0.414, 0.043, 0.033, x, z], [0.207, 0.043, 0.033, x, z],
      [0.198, 0.036, 0.027, x, z], [0.19, 0.002, 0.001, x, z],
    ], { sides: 12 })
    const flask: Cut = (u, v, d) => {
      const a = PI + 3.84 * (u - 0.5)
      return [x + (0.046 + d) * sin(a), 0.418 - 0.216 * v, z - (0.035 + d) * cos(a)]
    }
    for (const top of [0.125, 0.708]) {
      const clamp = inset(flask, 0, 1, top, top + 0.149, 0.005)
      panel(g, graphite, clamp, 0.153, 0.033, 8, 1, 0.008)
      tape(g, p.edge, clamp, [0.039, 0.53], [0.961, 0.53], 0.171, 0.0017, 10)
    }
    for (let i = 0; i < 4; i++) {
      const v = 0.39 + i * 0.061
      tape(g, i === 0 ? p.red : p.lining, flask, [0.32, v], [0.68, v], 0.022, 0.001, 5)
    }
    g.shell(p.edge, [
      [0.452, 0.011, 0.011, x, z], [0.443, 0.024, 0.023, x, z, 1.19],
      [0.435, 0.027, 0.025, x, z], [0.43, 0.021, 0.02, x, z],
    ], { sides: 8 })
    g.cord(buckle, [
      [x, 0.435, z], [s * 0.089, 0.487, 0.13], [s * 0.139, 0.493, 0.056],
      [s * 0.156, 0.46, -0.056], [s * 0.147, 0.413, -0.116],
    ], 0.01)
  }
}

/** Circumferential patterns follow the leg taper. A bias cut lets the rear
 * edge rise out of the crease at the back of the knee. */
type Fit = (angle: number, distance: number, depth: number) => Point

function band(
  g: Tailor, mat: Finish, fit: Fit, y: number, height: number, slope: number, lift: number, covered = false,
) {
  const strip: Cut = (u, v, r) => {
    const a = PI * (u * 2 - 1)
    return fit(a, y + (v - 0.5) * height + sin(a) * slope, lift + r)
  }
  if (covered) {
    // Only the rear half is visible between the greave edges.
    panel(g, mat, inset(strip, 0.705, 1.295, 0, 1), 0.291, height, 10, 1, 0.006)
  } else {
    panel(g, mat, strip, 0.52, height, 18, 1, 0.006)
  }
  return strip
}

function thigh(g: Tailor, kind: Kind, s: number) {
  const p = kit[kind], rider = kind === 'rider', lord = kind === 'captain'
  g.at(s === 1 ? 'thighR' : 'thighL')
  // A fuller seat slopes into the quadriceps. Small diagonal folds collect
  // above the two tension bands and above the knee bellows.
  g.shell(p.under, [
    [0.067, 0.038, 0.046], [0.026, 0.086, 0.108], [-0.017, 0.099, 0.118],
    [-0.061, 0.104, 0.121, 0, 0.005, 0.75], [-0.093, 0.101, 0.119],
    [-0.128, 0.096, 0.115, 0, -0.005], [-0.14, 0.099, 0.117, 0, -0.004],
    [-0.157, 0.092, 0.109, 0, -0.007, 0.74], [-0.183, 0.094, 0.11, 0, -0.009],
    [-0.234, 0.09, 0.106, 0, -0.012], [-0.25, 0.092, 0.106, 0, -0.01],
    [-0.267, 0.084, 0.098, 0, -0.009, 0.67], [-0.289, 0.086, 0.1, 0, -0.01],
    [-0.316, 0.078, 0.093, 0, -0.009, 0.7], [-0.334, 0.082, 0.092, 0, -0.006],
    [-0.344, 0.076, 0.085, 0, -0.004, 0.54], [-0.356, 0.079, 0.088, 0, -0.005],
    [-0.389, 0.07, 0.079], [-0.432, 0.065, 0.069], [-0.466, 0.047, 0.046],
  ], {
    sides: 16, wrinkle: 0.0036,
    deform(v, a, t) {
      // The cloth compresses under the front insert.
      const compression = Math.max(0, cos(a)) ** 10 * sin(PI * t) * 0.006
      v.z += compression
      v.y += sin(t * PI) * (0.012 * sin(a * 2.0 + s * t * 5) - 0.01 * cos(a * 3 - t * 8))
    },
  })
  const fit: Fit = (a, y, d) => {
    const t = Math.min(1, Math.max(0, (y - 0.054) / 0.307))
    return [(0.105 - 0.026 * t + d) * sin(a), -y, -cos(a) * (0.123 - 0.033 * t + d) - 0.009 * sin(PI * t)]
  }
  const seat: Cut = (u, v, d) => {
    const a = PI + (u - 0.5) * 1.72 + s * (0.23 - v * 0.34)
    return fit(a, 0.028 + v * 0.272 - 0.042 * abs(2 * u - 1) ** 1.5, 0.006 + d)
  }
  panel(g, rider ? hide(0x443c36) : soot, seat, 0.173, 0.279, 7, 5, 0.008)
  for (const u of [0.054, 0.946]) {
    tape(g, p.lining, seat, [u, 0.04], [u, 0.947], 0.011, 0.0014, 9)
  }
  for (let i = 0; i < 4; i++) {
    const v = 0.125 + 0.054 * i
    panel(g, i === 3 && s === 1 && rider ? p.webbing : graphite,
      inset(seat, 0.12 + i * 0.036, 0.88 - i * 0.036, v, v + 0.05, 0.004),
      0.12, 0.013, 4, 1, 0.004)
  }
  const upper = band(g, graphite, fit, 0.161, 0.036, 0.013 * s, 0.012)
  const lower = band(g, p.webbing, fit, 0.271, 0.032, -0.012 * s, 0.012)
  for (const strip of [upper, lower]) {
    const u = 0.5 + 0.405 * s
    panel(g, soot, inset(strip, u - 0.027, u + 0.027, -0.16, 1.16, 0.006), 0.03, 0.042, 3, 1, 0.005)
    tape(g, p.edge, strip, [u - 0.013, -0.054], [u - 0.013, 1.054], 0.006, 0.008, 2)
  }
  if (rider) {
    const insert: Cut = (u, v, d) => {
      const a = s * 0.13 + (u - 0.5) * (1.61 - v * 0.59)
      return fit(a, 0.025 + v * 0.274 + 0.04 * abs(sin(a)) * (1 - v * 1.57), d + 0.006)
    }
    panel(g, p.shell, insert, 0.169, 0.283, 8, 7, 0.007)
    for (const u of [0.064, 0.936]) tape(g, canvas, insert, [u, 0.087], [u, 0.925], 0.011, 0.0012, 9)
    for (let i = 0; i < 6; i++) {
      const v = 0.12 + 0.056 * i
      const left = 0.087 + i * 0.026
      panel(g, soot, inset(insert, left, 1 - left, v, v + 0.05, 0.004), 0.13, 0.014, 5, 1, 0.005)
    }
    if (s === 1) {
      pouch(g, earth, canvas, brass, [0.095, -0.191, -0.026], 1.38, 0.132, 0.169, 0.047, -0.043)
    } else {
      const pocket: Cut = (u, v, d) => fit(-1.48 + (u - 0.5) * (1.31 - 0.31 * v),
        0.084 + 0.224 * v + (u - 0.5) * 0.018, 0.023 + d)
      panel(g, earth, pocket, 0.118, 0.229, 7, 5, 0.019)
      panel(g, graphite, inset(pocket, 0.23, 0.77, 0.05, 0.92, 0.006), 0.063, 0.193, 4, 3, 0.007)
      for (let i = 0; i < 4; i++) {
        const v = 0.14 + i * 0.18
        panel(g, i === 1 ? p.red : cordovan, inset(pocket, 0.084, 0.916, v, v + 0.104, 0.011),
          0.091, 0.025, 6, 1, 0.008)
      }
      stud(g, p.edge, pocket(0.5, 0.865, 0.008), 0.008, -1.48)
    }
    return
  }
  // Dark backing and overlapping scales share exactly the same taper. The
  // outside edge sweeps back over the straps, leaving the hamstring free.
  const heavy = kind === 'heavy'
  const guard: Cut = (u, v, d) => {
    const t = s === 1 ? u : 1 - u
    const a = s * (-0.657 + PI * t + 0.077 * v)
    const corner = abs(2 * t - 1) ** 5
    const y = 0.021 + v * 0.292 + 0.032 * sin(a * s) + 0.044 * corner * (1 - v * 2)
    return fit(a, y, d + 0.013 + (heavy ? 0.004 : 0) - 0.005 * v ** 2 - 0.016 * corner * (1 - v) ** 3)
  }
  panel(g, graphite, guard, 0.334, 0.295, 13, 3, 0.01)
  const count = lord ? 5 : heavy ? 3 : 2
  for (let i = 0; i < count; i++) {
    const start = i / count
    const shell = inset(guard, 0.016, 0.984, start + 0.009, start + 1 / count - 0.004, 0.01)
    panel(g, p.shell, shell, 0.326, 0.29 / count, 13, count === 2 ? 3 : 2, 0.011)
    tape(g, p.edge, shell, [0.043, 0.844], [0.957, 0.844], lord ? 0.066 : 0.028, 0.0018, 15)
    const out = s === 1 ? 0.794 : 0.206
    const groove = out - s * 0.177
    const accent = i === 0 && s === -1 ? p.red : p.edge
    tape(g, accent, shell, [groove - s * 0.042, 0.078], [groove, 0.814], 0.029, 0.0018, 4)
    panel(g, heavy ? buckle : p.edge, inset(shell, out - 0.087, out + 0.087, 0.164, 0.739, 0.005),
      0.052, 0.147 / count, 3, 1, 0.006)
    stud(g, lord ? brass : graphite, shell(out, 0.453, 0.005), 0.0068, s * 1.83)
    if (i === 0) {
      const u = 0.5 - 0.16 * s
      for (let j = 0; j < 3; j++) {
        const x = u + s * 0.034 * j
        tape(g, heavy ? p.red : graphite, shell, [x, 0.35], [x - s * 0.024, 0.504], 0.013, 0.002, 3)
      }
    }
  }
}

function shin(g: Tailor, kind: Kind, s: number) {
  const p = kit[kind], rider = kind === 'rider', lord = kind === 'captain'
  g.at(s === 1 ? 'shinR' : 'shinL')
  g.oval(p.under, [0, 0, 0], [0.073, 0.08, 0.079], 10, 6)
  for (let i = 0; i < 4; i++) {
    const y = 0.063 - 0.031 * i
    g.shell(i % 2 ? p.under : graphite, [
      [y, 0.069, 0.075, 0, 0, 0.56], [y - 0.01, 0.077, 0.082, 0, 0, 1.15],
      [y - 0.03, 0.076, 0.082], [y - 0.038, 0.068, 0.073, 0, 0, 0.52],
    ], { angle: PI, arc: 3.49, sides: 8, deform(v) { v.y += v.x * 0.071 * s } })
  }
  // One continuous liner through the knee. The top corners of the hard cup
  // drop away so the thigh can fold over them during a tucked roll.
  const knee: Cut = (u, v, d) => {
    const t = 2 * u - 1, a = t * (1.98 - 0.14 * cos(v * 2 * PI))
    const arch = sin(v * PI)
    return [sin(a) * (0.069 + 0.016 * arch + d),
      0.102 - 0.182 * v - (0.049 - 0.094 * v) * (abs(t) ** 1.46),
      -cos(a) * (0.086 + 0.024 * arch + d - 0.036 * (1 - v) ** 15) - 0.006]
  }
  panel(g, graphite, knee, 0.32, 0.192, 14, 4, 0.014)
  const cup = inset(knee, 0.064, 0.936, 0.06, 0.94, 0.008)
  panel(g, p.shell, cup, 0.28, 0.172, 14, 5, 0.011)
  const boss: Cut = (u, v, d) => {
    const t = 2 * u - 1
    return cup(0.5 + t * (0.245 - 0.051 * v),
      0.292 + v * 0.594 + 0.092 * abs(t) * (1 - v * 2), 0.007 + d + (1 - abs(t)) * 0.006)
  }
  panel(g, rider ? soot : p.shell, boss, 0.141, 0.111, 6, 3, 0.009)
  tape(g, rider ? earth : p.edge, cup, [0.071, 0.17], [0.929, 0.17], 0.054, 0.002, 16)
  if (rider && s === -1) {
    // A torn knee patch has been whipstitched back to the leather.
    tape(g, earth, boss, [0.22, 0.68], [0.667, 0.28], 0.072, 0.002)
    for (let j = 0; j < 4; j++) {
      const t = 0.243 + j * 0.116
      tape(g, flax, boss, [t, 0.832 - t], [t + 0.082, 0.977 - t], 0.014, 0.003, 2)
    }
  }
  const u = s === 1 ? 0.907 : 0.093
  panel(g, rider ? earth : p.edge, inset(cup, u - 0.068, u + 0.068, 0.24, 0.811, 0.007),
    0.04, 0.081, 3, 3, 0.009)
  stud(g, graphite, cup(u, 0.511, 0.009), 0.015, 1.431 * s)
  stud(g, lord ? brass : steel, cup(u, 0.511, 0.018), 0.0076, 1.431 * s)
  const calf: Fit = (a, y, d) => {
    const arch = Math.exp(-(((y - 0.151) / 0.104) ** 2))
    const ankle = Math.max(0, (y - 0.309) / 0.119)
    const rx = 0.053 + arch * 0.024 - ankle * 0.003
    const rz = 0.06 + arch * 0.032 - ankle * 0.004
    return [(rx + d) * sin(a), -y, 0.019 * arch - (rz + d) * cos(a)]
  }
  const sleeve: Cut = (u, v, d) => calf((u - 0.5) * 2 * PI, 0.028 + v * 0.437,
    d + 0.0024 * sin(v * 48 + u * 4 * PI) + 0.002 * cos(u * 10 * PI + v * 7))
  panel(g, rider ? p.under : graphite, sleeve, 0.405, 0.437, 13, 10, 0.006)
  const back: Cut = (u, v, d) => {
    const t = 2 * u - 1
    return calf(PI + t * (0.889 - v * 0.387) + s * 0.089, 0.086 + 0.275 * v + 0.019 * abs(t), d + 0.006)
  }
  panel(g, rider ? soot : p.webbing, back, 0.136, 0.265, 6, 5, 0.008)
  for (const u of [0.149, 0.851]) {
    tape(g, rider ? canvas : p.lining, back, [u, 0.081], [u, 0.935], 0.021, 0.001, 10)
  }
  for (let i = 0; i < 3; i++) {
    const strip = band(g, i === 1 ? graphite : p.webbing, calf, [0.114, 0.254, 0.317][i],
      i === 0 ? 0.037 : 0.03, (i === 1 ? -0.021 : 0.017) * s, 0.012, true)
    const t = 0.5 + 0.386 * s
    const keeper = inset(strip, t - 0.028, t + 0.028, -0.18, 1.18, 0.006)
    panel(g, rider ? earth : buckle, keeper, 0.025, 0.041, 1, 1, 0.006)
    tape(g, i === 1 && s > 0 ? p.red : p.edge, keeper, [0.36, 0.051], [0.36, 0.949], 0.16, 0.001, 1)
  }
  const greave: Cut = (u, v, d) => {
    const t = u * 2 - 1
    const a = t * (1.78 - 0.222 * v) + 0.1 * s
    const y = 0.057 + 0.302 * v + 0.027 * t * t * (1 - v * 2)
    return calf(a, y, 0.017 + 0.013 * Math.max(0, cos(a)) ** 9 + d)
  }
  panel(g, p.shell, greave, 0.243, 0.307, 12, 7, 0.017)
  const ridge = 0.5 - 0.033 * s
  for (const side of [-1, 1]) {
    const channel: Cut = (u, v, d) => {
      const w = (1 - v * 0.32) * (0.125 + (side > 0 ? u : 1 - u) * 0.211)
      return greave(ridge + w * side, 0.095 + 0.823 * v + 0.207 * (w - 0.23), d + 0.005)
    }
    panel(g, rider ? side === s ? earth : soot : p.shell, channel, 0.052, 0.23, 3, 6, 0.006)
    tape(g, rider ? canvas : p.edge, channel, [0.5, 0.09], [0.5, 0.932], 0.067, 0.001, 9)
  }
  if (rider) {
    // Hand wound puttees run under the shin splint at each side.
    for (let j = 0; j < 3; j++) {
      const binding: Cut = (u, v, d) => calf(PI + (u - 0.5) * 3.153,
        0.138 + 0.029 * j + 0.028 * v - s * (u - 0.5) * 0.033, 0.015 + d - 0.012 * (u * 2 - 1) ** 8)
      panel(g, j === 1 ? canvas : earth, binding, 0.25, 0.032, 8, 1, 0.006)
    }
  }
  for (let i = 0; i < 3; i++) {
    rim(g, i === 0 ? p.webbing : graphite, -0.359 - i * 0.029,
      0.062 - i * 0.002, 0.071 - i * 0.001, 0.032, -s * 0.089, 0, 12)
  }
}

/** Build the boot along the length of the foot.
 * The laces share the curved instep and the toe rolls up from the sole. */
function boot(g: Tailor, kind: Kind, s: number) {
  const p = kit[kind]
  g.at(s === 1 ? 'footR' : 'footL')
  const last = [
    // Half width, upper height. Heel to toe.
    [0.001, 0.024], [0.048, 0.056], [0.058, 0.073], [0.063, 0.076], [0.061, 0.058],
    [0.056, 0.027], [0.059, 0.008], [0.064, -0.004], [0.066, -0.013], [0.064, -0.016],
    [0.059, -0.021], [0.048, -0.027], [0.001, -0.042],
  ]
  const instep: Cut = (u, v, d) => {
    const t = v * (last.length - 1), j = Math.min(last.length - 2, Math.floor(t))
    const w = last[j][0] + (last[j + 1][0] - last[j][0]) * (t - j)
    const h = last[j][1] + (last[j + 1][1] - last[j][1]) * (t - j)
    const a = (u - 0.5) * PI
    return [(w + d) * sin(a) - 0.009 * s * v ** 2,
      -0.061 + (0.061 + h + d) * Math.max(0, cos(a)) ** 0.638, 0.076 - v * 0.302]
  }
  panel(g, umber, instep, 0.196, 0.31, 9, 11, 0.008)
  panel(g, soot, inset(instep, 0, 1, 0.696, 1, 0.004), 0.19, 0.095, 8, 3, 0.006)
  tape(g, canvas, instep, [0.039, 0.745], [0.961, 0.745], 0.009, 0.0055, 12)
  // Reinforced heel, leather pull loop and a bound top edge.
  g.shell(soot, [
    [0.064, 0.052, 0.057], [0.039, 0.062, 0.07, 0, 0, 1.12],
    [-0.042, 0.063, 0.076], [-0.062, 0.06, 0.077, 0, 0, 0.67],
  ], { angle: PI, arc: 3.64, sides: 12, deform(v, a) { v.y -= sin(a) ** 2 * 0.024 } })
  rim(g, graphite, 0.043, 0.064, 0.072, 0.034, -s * 0.1, 0, 13)
  const pull: Cut = (u, v, d) => [(0.5 - u) * 0.027, 0.061 - v * 0.115, 0.075 + 0.007 * v + d]
  panel(g, p.webbing, pull, 0.029, 0.114, 1, 2, 0.007)
  tape(g, p.lining, pull, [0.5, 0.11], [0.5, 0.94], 0.14, 0.001, 2)
  for (let j = 0; j < 3; j++) {
    const v = 0.394 + j * 0.083
    for (const u of [0.289, 0.711]) {
      tape(g, kind === 'rider' ? canvas : p.webbing, instep, [u, v], [1 - u, v + 0.086],
        0.017, 0.004 + u * 0.002, 6)
    }
  }
  g.shell(graphite, [
    [-0.055, 0.064, 0.148, 0, -0.075], [-0.059, 0.07, 0.154, 0, -0.075, 1.23],
    [-0.065, 0.069, 0.155, 0, -0.075], [-0.069, 0.066, 0.154, 0, -0.075, 0.57],
    [-0.082, 0.069, 0.154, 0, -0.075], [-0.085, 0.065, 0.145, 0, -0.075],
    [-0.085, 0.001, 0.001, 0, -0.075],
  ], {
    sides: 16, exponent: 0.636,
    deform(v) {
      const t = (0.076 - v.z) / 0.302
      v.x = v.x * (1 - 0.174 * Math.exp(-(((t - 0.414) / 0.142) ** 2))) - 0.009 * s * t ** 2
      v.y += Math.max(0, t - 0.834) ** 2 * 0.349
    },
  })
  // The roll exposes both soles. Reverse the tread under the heel and
  // leave space for the instep to flex. The lugs form the contact plane.
  for (const t of [0.12, 0.216, 0.308, 0.518, 0.616, 0.714, 0.812]) {
    const heel = t < 0.4
    const tread: Cut = (u, v, d) => {
      const x = (u * 2 - 1) * (heel ? 0.047 : 0.052)
      return [x - 0.009 * s * t ** 2, -0.089 - d,
        0.076 - t * 0.302 + (v - 0.5) * 0.018 + abs(x) * (heel ? -0.28 : 0.28)]
    }
    panel(g, soot, tread, 0.1, 0.018, 2, 1, 0.005)
  }
}

export function dressBody(g: Tailor, kind: Kind) {
  belt(g, kind)
  cuirass(g, kind)
  for (const s of [-1, 1]) {
    thigh(g, kind, s)
    shin(g, kind, s)
    boot(g, kind, s)
  }
}
