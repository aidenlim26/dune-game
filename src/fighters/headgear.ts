import { helmet } from './helmets'
import { black, brass, buckle, graphite, kit, rim, steel } from './wardrobe'
import { cloth, eyeHeight, hide, metal, tau } from './tailor'
import type { Finish, Point, Tailor } from './tailor'
import type { Kind } from '../shared'

const { sin, cos, PI, abs, sqrt } = Math
const shadow = hide(0x121318)
const skin: Finish = [0x86563e, 0.56, 0]

function bell(t: number) { return Math.exp(-t * t) }

// A continuous brow ridge, nasal bridge, recessed orbits and cheekbones.
// The same profile seats the brow hairs and the stationary edges of the lids.
function faceDepth(x: number, y: number) {
  const side = abs(x)
  const nose = bell(side / 0.013) * (0.009 + 0.01 * bell((y - 0.003) / 0.018))
  const orbit = bell((side - 0.033) / 0.022)
  const brow = bell((y - 0.034 - 0.16 * side) / 0.009)
  const cheek = bell((y - 0.005 - 0.11 * side) / 0.009) * bell((side - 0.045) / 0.025)
  return 0.129 - 3.4 * x * x - 0.041 * (x / 0.093) ** 6 + nose + 0.007 * brow
    - 0.003 * orbit * bell((y - eyeHeight) / 0.009) + 0.004 * cheek
    - 0.03 * Math.min(1, Math.max(0, (0.01 - y) / 0.016, (y - 0.044) / 0.019)) ** 2
}

function eyes(g: Tailor) {
  g.at('head')
  g.panel(skin, 52, 15, 0.229, 0.087, (u, v) => {
    const x = 0.093 * (2 * u - 1), y = 0.065 - 0.087 * v
    const socket = bell((abs(x) - 0.033) / 0.024) * bell((y - eyeHeight) / 0.011)
    return { x, y, z: -faceDepth(x, y), light: 0.77 - 0.29 * socket - 0.28 * (x / 0.093) ** 4 }
  })

  for (const s of [-1, 1]) {
    g.at('head')
    g.panel([0x30201b, 0.56, 0], 19, 3, 0.052, 0.009, (u, v) => {
      const t = s > 0 ? u : 1 - u
      const x = s * (0.009 + 0.05 * t)
      const taper = (1 - 0.98 * t ** 2) * Math.min(1, 0.18 + 9 * t)
      const y = 0.035 + 0.006 * sin(2.85 * t - 0.34) + 0.00067 * s
        + (0.5 - v) * taper * (0.0056 + 0.0011 * sin(81 * t))
      const z = -faceDepth(x, y) - 0.00042 - 0.00078 * sin(PI * v) * taper
      return { x, y, z, light: 0.68 + 0.66 * v + 0.14 * sin(69 * t) }
    })

    // d runs from the tear duct to the temple. The outer corner sits 2 mm
    // higher. The upper and lower lid arcs crest on opposite sides of the iris.
    const slit = (d: number, v: number) => {
      const arc = Math.max(0, 1 - d * d) ** 0.74
      const upper = 0.00347 * (1 - 0.31 * d) * (1 + 0.05 * s)
      const lower = 0.00383 * (1 + 0.38 * d)
      return d * 0.001 + arc * (upper - v * (upper + lower))
    }
    const cornea = (d: number, y: number) => {
      const x = s * (0.032 + 0.015 * d)
      const z = -faceDepth(x, eyeHeight + 0.001 * d) - 0.00055 - 0.0054 * (1 - d * d) + 24 * y * y
        - 0.00066 * bell(d * 3) * bell(y / 0.0042)
      return { x, y, z }
    }
    g.at('eyes')
    // Cut the iris into the corneal surface. All three panels meet along
    // the same two arcs, so there is no spherical insert sticking out in profile.
    const radius = (v: number) => sqrt(0.006 ** 2 - slit(0, v) ** 2) / 0.015
    for (const side of [-1, 1]) {
      g.panel([0xa79b91, 0.26, 0], 6, 8, 0.009, 0.009, (u, v) => {
        const t = side * s > 0 ? u : 1 - u
        const d = side * (t + (1 - t) * radius(v))
        return { ...cornea(d, slit(d, v)), light: (0.12 + 0.54 * v) * (1 - 0.71 * t ** 2) }
      })
    }
    g.panel([0x556f70, 0.19, 0], 12, 8, 0.012, 0.009, (u, v) => {
      const d = s * (2 * u - 1) * radius(v), y = slit(d, v)
      const r = Math.hypot(d * 0.015, y)
      const fibre = cos(19 * Math.atan2(y, d * 0.015))
      const light = (0.38 + 0.89 * v + 0.16 * fibre) * (0.21 + 0.79 * bell((r - 0.004) / 0.0016))
      return { ...cornea(d, y), light }
    })
    g.panel([0x100f0e, 0.18, 0], 14, 2, 0.016, 0.003, (u, v) => {
      const r = 0.00233 * (1 - 0.999 * v)
      const p = cornea(s * cos(tau * u) * r / 0.015, -sin(tau * u) * r)
      return { ...p, z: p.z - 0.00014, light: 1 }
    }, true)

    // The lash and wet line share the eye joint with the cornea.
    for (const top of [true, false]) {
      g.at('eyes')
      const sign = top ? 1 : -1
      const margin = (u: number) => {
        const d = sign * s * (1 - 2 * u)
        const { x, y, z } = cornea(d, slit(d, top ? 0 : 1))
        return { x, y, z, level: 0.001 * d, t: 0.06 + 0.94 * (1 - d * d) }
      }
      g.panel(top ? [0x211514, 0.49, 0] : [0x995b47, 0.36, 0], 18, 2, 0.032, 0.002, (u, v) => {
        const { x, y, z, t } = margin(u)
        return { x, y: y + sign * t * (v - 0.32) * 0.0016, z: z - (0.00024 + 0.001 * sin(v * PI)) * t,
          light: top ? 0.57 + v * 0.4 : 0.88 - v * 0.29 }
      })
      // Back the slit with a pair of unbroken lids. Keep the skin in head
      // coordinates so that compressing the wet line can't flip its normals.
      g.at('head')
      g.panel(skin, 16, 6, 0.034, 0.011, (u, v) => {
        const { x, y, z, t, level } = margin(u)
        const lift = Math.max(0, 1.5 * v - 0.5)
        const sx = x + (x - s * 0.032) * 0.41 * lift
        const sy = eyeHeight + level + Math.min(1, 3 * v) * (y - level) + sign * lift * (0.002 + 0.006 * t)
        const depth = -faceDepth(sx, sy)
        const rim = (z + faceDepth(x, eyeHeight + y) + 0.00043) * (1 - lift) ** 1.5
        const fold = sin(2 * PI * lift) * t
        return { x: sx, y: sy, z: depth + rim - 0.00054 * fold + 0.0008 * lift ** 3,
          light: v === 0 ? 0.24 : (top ? 0.62 : 0.52) + 0.11 * fold }
      })
    }
  }
  g.at('head')
}

// Draw the mouth wrap up over the bridge and pull the other end towards
// one temple. Keep the rolled upper edge below the lower lids on both sides.
function veil(g: Tailor) {
  const p = kit.rider
  g.at('head')
  g.oval(black, [0, -0.004, 0], [0.094, 0.134, 0.116], 16, 9)
  eyes(g)
  g.shell(cloth(0x56463a), [
    [0.012, 0.092, 0.124, 0, 0, 0.32], [0.01, 0.101, 0.137, 0, 0, 1.24],
    [0.006, 0.101, 0.139], [0.001, 0.101, 0.137, 0, 0, 0.74],
    [-0.011, 0.099, 0.138], [-0.018, 0.098, 0.136, 0, 0, 0.66],
    [-0.029, 0.098, 0.136], [-0.054, 0.095, 0.128, 0, 0, 0.84],
    [-0.087, 0.088, 0.115], [-0.14, 0.068, 0.092, 0, 0, 0.54],
  ], {
    arc: 3.22, sides: 38, exponent: 0.83,
    deform(v, a, t) {
      const nose = bell(a / 0.207)
      v.y += (0.0034 * nose - 0.006 * bell((abs(a) - 0.41) / 0.3) + 0.004 * sin(a)) * (1 - t)
        + 0.023 * sin(a + 0.45) * t + 0.002 * sin(a * 6 + 9 * t) * t
      v.x *= 1 - 0.092 * sin(a) ** 4
      v.z -= 0.004 * sin(a) ** 2 + (0.017 * nose + 0.005 * bell(a / 0.48)) * (1 - t)
        + 0.002 * sin(9 * a + 6 * t) * t
    },
  })
  // Overlapping bias-cut linen folds, drawn tight at the fastening.
  for (const i of [0, 1]) {
    const y = -0.039 - 0.036 * i
    g.shell(i ? p.lining : cloth(0x76604c), [
      [y + 0.009, 0.09, 0.119, 0, 0, 0.42], [y + 0.004, 0.102, 0.146, 0, 0, 1.18],
      [y - 0.002, 0.105, 0.147], [y - 0.011, 0.102, 0.144, 0, 0, 0.76],
      [y - 0.026, 0.104, 0.142], [y - 0.032, 0.103, 0.141, 0, 0, 0.61],
      [y - 0.046, 0.101, 0.139], [y - 0.068, 0.089, 0.114, 0, 0, 0.32],
    ], {
      arc: 2.86, sides: 28,
      deform(v, a, t) {
        v.y += (i ? 0.042 : -0.034) * sin(a + 0.19) + 0.009 * sin(2.7 * a - 2 * t + i)
          + 0.003 * cos(6 * a - 4 * t) - 0.01 * cos(a) ** 4
        v.z += (i * 0.001 + 0.014 * t * t - 0.003 * cos(a * 5.2 + 10 * t)) * cos(a)
        v.z -= i * 0.011 * bell(a / 0.5)
        v.x *= 1 - 0.125 * i - 0.075 * sin(a) ** 4
      },
    })
  }
  // Rolled undercap hugs the forehead above the brows.
  g.shell(cloth(0x453832), [
    [0.11, 0.074, 0.093], [0.086, 0.096, 0.129],
    [0.072, 0.101, 0.141], [0.066, 0.104, 0.14, 0, 0, 0.66],
    [0.06, 0.105, 0.144], [0.053, 0.104, 0.147, 0, 0, 1.11],
    [0.049, 0.1, 0.142, 0, 0, 0.84], [0.047, 0.089, 0.119, 0, 0, 0.42],
  ], {
    arc: 2.98, sides: 26, exponent: 0.84,
    deform(v, a, t) {
      v.y += -0.005 * bell(a / 0.23) + 0.006 * sin(3.4 * a + t * 1.5 + 1.86)
        + 0.012 * sin(a) * (1 - t) - 0.0043 * t
      v.z += 0.002 * sin(a * 7 - t * 5)
      v.x *= 1 - 0.085 * sin(a) ** 4
    },
  })
}

// Sections from the slouched crown to the tucked neck. The last column
// measures the half-angle cut away at the face. Open gradually over the brow.
const rows = [
  [0.159, 0.00001, 0.00001, 0.035, 0], [0.155, 0.034, 0.047, 0.03, 0],
  [0.147, 0.062, 0.082, 0.022, 0], [0.134, 0.082, 0.109, 0.012, 0],
  [0.115, 0.097, 0.137, 0.004, 0], [0.098, 0.106, 0.15, 0, 0],
  [0.085, 0.111, 0.159, -0.002, 0], [0.081, 0.113, 0.162, -0.003, 0.235],
  [0.074, 0.115, 0.163, -0.003, 0.435], [0.06, 0.116, 0.161, -0.003, 0.562],
  [0.041, 0.115, 0.158, -0.003, 0.631], [0.019, 0.113, 0.155, -0.003, 0.664],
  [-0.005, 0.111, 0.15, -0.002, 0.702], [-0.029, 0.113, 0.151, 0, 0.67],
  [-0.052, 0.116, 0.149, 0.003, 0.624], [-0.077, 0.121, 0.147, 0.006, 0.532],
  [-0.099, 0.123, 0.14, 0.009, 0.376], [-0.119, 0.126, 0.138, 0.01, 0.228],
  [-0.142, 0.119, 0.129, 0.011, 0.092], [-0.163, 0.106, 0.119, 0.009, 0],
  [-0.184, 0.1, 0.113, 0.006, 0], [-0.204, 0.081, 0.089, 0.002, 0],
] as const

function cowl(u: number, row: number, lift = 0) {
  const [y, rx, rz, z, gap] = rows[row]
  const a = tau * u + gap * (1 - 2 * u) ** 3
  const t = row / (rows.length - 1)
  const peak = Math.max(0, cos(a)) ** 3
  const pull = a * 4 + t * 5.6 + 0.61 * cos(a * 3 - t * 6)
  const crease = sin(2 * pull + t * 2.7)
  const fold = sin(PI * t) * (0.0053 * sin(pull) + 0.0027 * sin(7 * a - t * 6.8)
    - 0.0056 * crease ** 6 + 0.0017 * sin(13 * a + 8 * t))
    + 0.0036 * t * sin(11 * a + 14 * t)
  const x = sin(a) * (rx + fold + lift) - 0.009 * (1 - t) ** 3
  return {
    x, y: y + 0.083 * x + 0.0055 * sin(5 * a - 6 * t) * sin(PI * t)
      - peak * (0.021 * t ** 3 + 0.012 * bell((row - 6) / 2.9)),
    z: z - cos(a) * (rz + fold + lift),
    light: 1.21 + 22 * fold - 0.36 * t - 0.14 * crease ** 6,
  }
}

// Each pass goes under the hood facing at the temple. The darker one
// pulls uphill across the nape, the lighter one compresses it from above.
function windings(g: Tailor) {
  const p = kit.rider
  for (const outer of [false, true]) {
    const bind = (u: number, v: number, depth: number) => {
      const sag = sin(PI * u)
      const line = outer ? 8.8 + 4.7 * u - 0.98 * sin(5.28 * u) : 12.6 - 5.8 * u + 0.39 * cos(8.3 * u)
      const width = 2.39 + 0.46 * sag + 0.37 * cos(8.1 * u + (outer ? 0 : 3))
      const h = line - 0.39 * sag + width * v
      const j = Math.floor(h), k = h - j
      const turn = 0.015 + 0.97 * u + 0.014 * (v - 0.5) * (outer ? 1 : -1)
      const tuck = Math.min(1, sag * 3.9)
      const crease = cos(10.4 * v + 1.64 * sin(5.4 * u) - 1.8 * u)
      const roll = sin(v * PI)
      const lift = (outer ? 0.015 : 0.007) + 0.0055 * roll + 0.0037 * crease + depth
      const d = -0.011 + (0.011 + lift) * tuck
      const a = cowl(turn, j, d), b = cowl(turn, j + 1, d)
      return {
        x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k,
        z: a.z + (b.z - a.z) * k,
        light: (0.87 + 0.25 * crease + 0.23 * roll) * (depth < 0 ? 0.5 : 1),
      }
    }
    g.panel(outer ? p.textile : p.lining, 44, 9, 0.69, 0.071, (u, v) =>
      bind(u, v, v === 0 || v === 1 ? -0.014 : 0))
    if (outer) {
      // A woven selvedge and narrow undyed pick following the folded cloth.
      g.panel(cloth(0x684933), 44, 1, 0.69, 0.006, (u, v) => bind(u, (6 + v * 0.81) / 9, 0.0016))
      g.panel(cloth(0xe8cda1), 44, 1, 0.69, 0.003, (u, v) => bind(u, (7 + v * 0.42) / 9, 0.0019))
    }
  }
}

function hood(g: Tailor) {
  const p = kit.rider
  veil(g)
  const last = rows.length - 1
  g.panel(p.textile, 54, last, 0.79, 0.435, (u, v) => cowl(u, Math.round(v * last)))
  // Turn the linen inward at the opening. A rounded welt runs in one
  // continuous arc from one cheek over the brow to the opposite cheek.
  const welt: Point[] = []
  const brow = 6, chin = 19
  for (const side of [0, 1]) {
    g.panel(p.lining, 3, chin - brow, 0.038, 0.277, (u, v) => {
      const t = side ? u : 1 - u
      const edge = cowl(side, brow + Math.round(v * (chin - brow)))
      return { x: edge.x * (1 - 0.22 * t), y: edge.y - 0.017 * t, z: edge.z + 0.044 * t, light: 0.84 - t * 0.58 }
    })
    for (let i = brow + side; i <= chin; i++) {
      const a = cowl(side, i)
      const point: Point = [a.x, a.y, a.z]
      if (side) welt.push(point)
      else welt.unshift(point)
    }
    g.panel(cloth(0xd9bc91), 1, chin - brow, 0.0027, 0.277, (u, v) => {
      const i = brow + Math.round(v * (chin - brow))
      return cowl(side + (0.017 + u * 0.004) * (side ? -1 : 1), i, 0.0018)
    })
  }
  g.cord(p.lining, welt, 0.0041)
  // A flat felled seam runs over the crown and vanishes below the winding.
  g.panel(p.textile, 5, 13, 0.038, 0.24, (u, v) => {
    const i = Math.round(v * 13)
    const raised = sin(PI * u) * sin(PI * v)
    const a = cowl(0.569 - 0.102 * v + (u - 0.5) * 0.054, i, 0.0073 * raised)
    a.y += 0.0038 * raised
    a.light *= 0.46 + 0.85 * sin(PI * u)
    return a
  })
  windings(g)
  breathingMask(g)
}

// The vent sits on a compliant nose cup. Its hard shell returns into the
// gasket on both cheeks and the air line passes through a shoe at the temple.
function breathingMask(g: Tailor) {
  const p = kit.rider
  g.shell(graphite, [
    [0.006, 0.009, 0.009, 0, -0.15, 0.46], [0.001, 0.014, 0.013, 0, -0.151],
    [-0.014, 0.031, 0.018, 0, -0.145], [-0.021, 0.039, 0.018, 0, -0.142],
    [-0.035, 0.04, 0.017, 0, -0.139], [-0.045, 0.033, 0.015, 0, -0.135],
    [-0.052, 0.025, 0.011, 0, -0.13, 0.37],
  ], { sides: 16, exponent: 0.74 })
  // Scalloped cheek flanges, with a low central air intake.
  g.shell(buckle, [
    [0.002, 0.004, 0.008, 0, -0.158], [-0.006, 0.01, 0.012, 0, -0.156, 1.17],
    [-0.017, 0.021, 0.014, 0, -0.153], [-0.023, 0.034, 0.017, 0, -0.149, 1.23],
    [-0.031, 0.036, 0.016, 0, -0.148], [-0.039, 0.026, 0.014, 0, -0.145],
    [-0.046, 0.019, 0.011, 0, -0.141, 0.43],
  ], {
    sides: 14, exponent: 0.61,
    deform(v) { v.y -= 0.23 * abs(v.x); v.z += 9 * v.x ** 2 },
  })
  g.case(shadow, [0, -0.028, -0.164], [0.015, 0.009, 0.0028])
  for (let i = 0; i < 3; i++) {
    const y = -0.021 - 0.006 * i
    const w = 0.015 - i * 0.002
    g.cord(i ? steel : p.edge, [[-w, y - 0.003, -0.165], [-0.007, y, -0.167],
      [0.007, y, -0.167], [w, y - 0.003, -0.165]], 0.00152, 5)
  }
  const line: Point[] = [
    [0.019, -0.031, -0.154], [0.033, -0.034, -0.154], [0.049, -0.036, -0.151],
    [0.065, -0.036, -0.145], [0.079, -0.034, -0.136], [0.091, -0.03, -0.122],
    [0.104, -0.026, -0.105], [0.116, -0.023, -0.087], [0.121, -0.022, -0.063],
    [0.12, -0.023, -0.045],
  ]
  g.cord(shadow, line, 0.0056, 8)
  g.cord(buckle, [line[0], line[1], line[2]], [0.009, 0.0095, 0.006], 9)
  g.cord(p.edge, [line[1], [0.039, -0.035, -0.153]], 0.0098, 9)
  g.cord(p.edge, [line[4], [0.085, -0.032, -0.129]], 0.0078, 8)
  g.case(graphite, [0.109, -0.028, -0.047], [0.015, 0.024, 0.021], -0.24, 0.21)
  g.case(metal(0x876442), [0.123, -0.026, -0.05], [0.007, 0.02, 0.016], -0.24, 0.21)
  g.case(buckle, [0.13, -0.025, -0.052], [0.004, 0.015, 0.01], -0.24, 0.21)
  for (const y of [-0.017, -0.033]) g.oval(steel, [0.134, y, -0.053], [0.002, 0.0024, 0.0024], 6, 3)
  // Turn the return line into the nape above the neck joint, so the
  // connector stays seated even with the head turned relative to the chest.
  const hose: Point[] = [
    [0.117, -0.031, -0.044], [0.125, -0.038, -0.026], [0.13, -0.046, -0.009],
    [0.131, -0.049, 0.013], [0.13, -0.05, 0.036], [0.126, -0.051, 0.057],
    [0.12, -0.051, 0.076], [0.111, -0.05, 0.097], [0.097, -0.048, 0.116],
    [0.074, -0.046, 0.133], [0.061, -0.045, 0.131], [0.047, -0.044, 0.111],
  ]
  g.cord(graphite, hose, 0.009, 8)
  g.case(p.webbing, [0.061, -0.046, 0.131], [0.019, 0.02, 0.008], 0.6, -0.22)
  g.case(buckle, [0.064, -0.046, 0.138], [0.012, 0.014, 0.009], 0.6, -0.22)
  for (const i of [1, 5, 8]) {
    const [x, y, z] = hose[i], [a, b, c] = hose[i + 1]
    g.cord(i === 1 ? buckle : p.edge, [hose[i], [(x + a) / 2, (y + b) / 2, (z + c) / 2]],
      [0.0117, 0.0107], 8)
  }
}

// Each turn has a dark return under the next. The inner turn cups the
// neck while the outer turns rest on the shoulders, clear of the jaw hinge.
function scarf(g: Tailor) {
  const p = kit.rider
  for (let i = 0; i < 4; i++) {
    const y = 0.5 - 0.031 * i
    const w = 0.146 + 0.027 * i, d = 0.157 + 0.017 * i
    g.shell(i === 0 || i === 3 ? p.lining : p.textile, [
      [y + 0.046, w - 0.047, d - 0.052, 0, 0, 0.45],
      [y + 0.038, w - 0.019, d - 0.022, 0, 0, 0.82],
      [y + 0.029, w - 0.007, d - 0.005, 0, 0, 1.25],
      [y + 0.016, w - 0.004, d - 0.004],
      [y + 0.005, w - 0.007, d - 0.009, 0, 0, 0.72],
      [y - 0.009, w, d, 0, 0, 1.07],
      [y - 0.027, w - 0.006, d - 0.008],
      [y - 0.052, w - 0.042, d - 0.051, 0, 0, 0.48],
    ], {
      sides: 32, wrinkle: 0.003,
      deform(v, a, t) {
        const front = Math.max(0, cos(a)) ** 3
        const bias = i % 2 ? -0.017 : 0.014
        v.y += bias * sin(a + i * 0.67) + 0.009 * cos(3 * a - 2 * t + 1.2 * i)
          + 0.004 * sin(7 * a + 4 * t) - front * (0.022 + 0.014 * i) + 0.009 * i * sin(a) ** 2
        if (i === 3) v.y += 0.013 * front
        if (i === 0) v.y -= 0.013 * Math.max(0, -cos(a)) ** 2
        v.z += 0.007 * sin(2 * a + t) - 0.011 + 0.005 * cos(a * 5 + 3 * t)
        v.x += 0.005 * sin(4 * a - 3 * t + i)
      },
    })
  }
}

export function headgear(g: Tailor, kind: Kind) {
  const p = kit[kind]
  g.at('chest')
  if (kind === 'rider') {
    scarf(g)
    hood(g)
    return
  }
  if (kind === 'captain') {
    for (let j = 0; j < 5; j++) {
      const y = 0.494 - j * 0.027
      const w = 0.138 + j * 0.024, d = 0.144 + j * 0.015
      g.shell(j === 0 || j === 4 ? p.lining : p.textile, [
        [y + 0.047, w - 0.026, d - 0.023, 0, 0, 0.41], [y + 0.023, w - 0.011, d - 0.007],
        [y + 0.006, w, d, 0, 0, 1.09], [y - 0.009, w, d - 0.003],
        [y - 0.021, w - 0.015, d - 0.015, 0, 0, 0.52],
      ], {
        wrinkle: 0.005, sides: 33,
        deform(v, a) {
          v.y -= Math.max(Math.cos(a), 0) ** 4 * (0.029 + j * 0.022)
          v.y += 0.034 * Math.sin(a + j * 0.55) + 0.015 * Math.cos(3 * a - j * 0.92)
          v.y += 0.007 * Math.sin(7 * a + j * 0.71)
          v.x += 0.009 * Math.cos(4 * a - j * 0.75)
          v.y += j * 0.009 * Math.sin(a) ** 2
          v.z += 0.009 * Math.sin(a * 2)
        },
      })
    }
    for (let j = 0; j < 3; j++) {
      const x = -0.189 + j * 0.023
      g.oval(j === 1 ? brass : p.edge, [x, 0.38 + j * 0.007, -0.145 - j * 0.01], [0.013, 0.011, 0.01], 10, 5)
    }
  } else {
    rim(g, black, 0.475, 0.148, 0.141, 0.092)
    rim(g, p.edge, 0.478, 0.166, 0.158, 0.027)
    rim(g, p.shell, 0.453, 0.181, 0.169, 0.037)
  }
  helmet(g, kind)
}
