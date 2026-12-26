import { black, brass, buckle, graphite, kit, rim, steel } from './wardrobe'
import { cloth, eyeHeight, hide, metal, tau } from './tailor'
import type { Finish, Point, Section, Tailor } from './tailor'
import type { Kind } from '../shared'

const shadow = hide(0x121318)
const lens: Finish = [0x17272e, 0.13, 0.32]

/** The opening follows a shaded eye socket, with a shallow corneal arc.
 * Only the slit and lashes close during the blink. The wraps stay rigid. */
function eyes(g: Tailor) {
  g.shell([0x684538, 0.51, 0], [
    [0.066, 0.091, 0.122, 0, 0, 0.33], [0.044, 0.1, 0.138, 0, 0, 0.56],
    [0.033, 0.101, 0.133, 0, 0, 0.72], [0.027, 0.101, 0.13, 0, 0, 0.37],
    [0.019, 0.103, 0.131, 0, 0, 0.56], [0.012, 0.103, 0.136, 0, 0, 0.82],
    [-0.007, 0.098, 0.131, 0, 0, 0.63], [-0.031, 0.081, 0.114, 0, 0, 0.48],
  ], {
    arc: 2.91, sides: 52,
    deform(v, a) {
      v.y += 0.004 * Math.abs(Math.sin(a))
      const bridge = Math.max(0, 1 - Math.abs(v.y - eyeHeight) * 31)
      v.z -= Math.cos(a) ** 32 * (0.005 + 0.007 * bridge)
      v.light *= 0.81 + 0.17 * Math.cos(7 * a + 0.87)
    },
  })
  for (const s of [-1, 1]) {
    g.at('head')
    const brow: Point[] = [], crease: Point[] = []
    for (let i = 0; i < 7; i++) {
      const t = i / 6
      const x = 0.01 + t * 0.05
      const z = -0.138 * Math.sqrt(1 - (x / 0.1) ** 2)
      brow.push([s * x, 0.033 + Math.sin(t * 2.3) * 0.01, z - 0.001])
      crease.push([s * x, 0.019 - Math.sin(t * 2.58) * 0.006, z + 0.001])
    }
    g.cord(hide(0x242122), brow, [0.002, 0.004, 0.0037, 0.003, 0.0025, 0.002, 0.0005], 6)
    g.cord(hide(0x68453a), crease, [0.0001, 0.0005, 0.001, 0.001, 0.0012, 0.0008, 0.0002], 5)
    const point = (u: number, v: number): Point => {
      const d = (u - 0.5) * 2
      const x = s * 0.034 + d * 0.0157
      const lid = (0.00456 - 0.0015 * v) * (1 - d * d) ** 0.74
      const y = s * d * 0.0021 + (1 - v * 2) * lid
      const z = -0.134 * Math.sqrt(1 - (x / 0.103) ** 2) - 0.0038 * (1 - d * d)
      return [x, y, z]
    }
    g.at('eyes')
    g.panel([0x7c8b8c, 0.174, 0.01], 14, 3, 0.034, 0.009, (u, v) => {
      const [x, y, z] = point(u, v)
      return { x, y, z, light: 0.23 + 0.39 * v }
    })
    const upper: Point[] = [], lower: Point[] = []
    for (let i = 0; i <= 9; i++) {
      upper.push(point(i / 9, 0))
      lower.push(point(i / 9, 1))
    }
    g.cord([0x191718, 0.431, 0], upper, 0.00164, 5)
    g.cord([0x66473b, 0.431, 0], lower, 0.00083, 5)
    const x = 0.0335 * s, z = -0.1312
    g.oval([0x1e383c, 0.162, 0.051], [x, 0, z], [0.0064, 0.0039, 0.0037], 14, 6)
    g.oval([0x5898a7, 0.194, 0.02], [x, -0.0002, z - 0.0015], [0.0053, 0.0031, 0.003], 12, 6)
    g.oval([0x0e171b, 0.13, 0], [x, 0, z - 0.004], [0.0032, 0.003, 0.0017], 9, 5)
    g.oval([0xc4edef, 0.13, 0], [x - 0.002, 0.0011, z - 0.0055], [0.00128, 0.00103, 0.00061], 7, 4)
  }
  g.at('head')
}

function hood(g: Tailor) {
  const p = kit.rider
  g.at('head')
  g.oval(black, [0, -0.004, 0], [0.096, 0.133, 0.118], 24, 12)
  // Woven face veil. A projecting ridge at the nose carries the silhouette.
  for (let i = 0; i < 5; i++) {
    const y = -0.017 - i * 0.026, w = 0.099 - 0.003 * i
    const d = 0.138 - 0.005 * i
    g.shell(i % 2 ? cloth(0x574f42) : cloth(0x493f36), [
      [y + 0.016, w - 0.005, d - 0.014, 0, 0, 0.45],
      [y + 0.01, w + 0.001, d + 0.001, 0, 0, 1.17],
      [y + 0.006, w, d + 0.002],
      [y + 0.002, w, d - 0.001, 0, 0, 0.87],
      [y - 0.003, w, d],
      [y - 0.022, w - 0.004, d - 0.009, 0, 0, 0.61],
      [y - 0.03, w - 0.008, d - 0.013, 0, 0, 0.37],
    ], {
      sides: 36, wrinkle: 0.0035,
      deform(v, a) {
        v.y += 0.015 * Math.sin(a + i * 0.81) + 0.021 * Math.cos(a) ** 8 * (1 - i * 0.33)
          + 0.0025 * Math.sin(a * 6 + i)
        v.z -= 0.019 * Math.max(0, Math.cos(a)) ** 20 * (1 - i * 0.23)
          + 0.0015 * Math.cos(a * 12 + i)
      },
    })
  }
  eyes(g)
  // Bias the brow down towards the nose, with an irregular cloth fold.
  for (let j = 0; j < 2; j++) {
    const y = 0.051 + j * 0.025
    g.shell(j === 0 ? cloth(0x372e29) : cloth(0x49403a), [
      [y + 0.038, 0.088, 0.122], [y + 0.022, 0.1, 0.142],
      [y + 0.009, 0.108, 0.149], [y - 0.006, 0.106, 0.151, 0, 0, 0.76],
      [y - 0.012, 0.092, 0.131, 0, 0, 0.34],
    ], {
      arc: 2.42, sides: 26, wrinkle: 0.002,
      deform(v, a) {
        v.y += -0.01 * Math.max(0, Math.cos(a)) ** 8 + 0.009 * Math.sin(a * 2 + j * 1.8)
        v.x *= 0.97 - j * 0.145
        v.z += j * 0.016 + 0.008 * Math.sin(a) ** 2
      },
    })
  }
  // Hand-cut opening. The lip projects over the brow as a short peak.
  const rows = [
    [0.16, 0.001, 0.001, 0.022, 0], [0.151, 0.053, 0.067, 0.016, 0],
    [0.142, 0.08, 0.106, 0.003, 0], [0.123, 0.103, 0.141, -0.003, 0],
    [0.107, 0.111, 0.16, -0.008, 0.055], [0.095, 0.116, 0.167, -0.009, 0.24],
    [0.077, 0.119, 0.169, -0.009, 0.51], [0.061, 0.116, 0.159, -0.004, 0.724],
    [0.037, 0.118, 0.156, -0.001, 0.823], [0.008, 0.12, 0.154, -0.002, 0.831],
    [-0.013, 0.121, 0.155, -0.002, 0.765], [-0.042, 0.127, 0.157, 0, 0.682],
    [-0.076, 0.135, 0.155, 0.001, 0.59], [-0.103, 0.144, 0.154, 0.009, 0.36],
    [-0.123, 0.149, 0.151, 0.009, 0.19], [-0.15, 0.16, 0.155, 0.009, 0.115],
    [-0.164, 0.148, 0.142, 0.011, 0.058], [-0.187, 0.127, 0.125, 0.002, 0.025],
    [-0.207, 0.092, 0.101, -0.003, 0],
  ] as const
  function surface(u: number, v: number, inset: number) {
    const [y, rx, rz, z, opening] = rows[Math.round(v * (rows.length - 1))]
    const a = opening + (tau - 2 * opening) * u
    const diagonal = Math.sin(a * 4.6 + v * 17 + 0.41 * Math.cos(a * 6 - v * 8))
    const fold = (0.0013 + 0.009 * v) * (
      Math.sin(a * 4 - v * 3.9) + 0.72 * Math.sin(a * 7 + v * 2.9)
      + 0.42 * Math.cos(a * 13 + v * 4.7) - 0.71 * diagonal ** 4
      + 0.17 * Math.sin(a * 17 + v * 5.9)
    )
    const x = Math.sin(a) * (rx + fold - inset)
    return {
      x, y: y + x * 0.073 + 0.008 * Math.sin(a * 5 + 0.4) * v
        - 0.048 * Math.max(0, Math.cos(a)) ** 3 * v ** 3,
      z: z - Math.cos(a) * (rz + fold - inset),
      light: (1.11 + 16 * fold - 0.22 * v - 0.123 * diagonal ** 6) * (inset ? 0.53 : 1),
    }
  }
  g.panel(p.textile, 60, rows.length - 1, 0.82, 0.42, (u, v) => surface(u, v, 0))
  // Band of darker cloth just inside the hood, then two braided seams.
  for (const s of [0, 1]) {
    const path: Point[] = [], thread: Point[] = []
    g.panel(p.lining, 4, rows.length - 1, 0.042, 0.38, (u, v) => {
      const edge = surface(s, v, 0)
      return { x: edge.x * (1 - u * 0.18), y: edge.y - 0.014 * u, z: edge.z + 0.041 * u, light: 1 - u * 0.82 }
    })
    for (let j = 3; j < rows.length; j++) {
      const v = j / (rows.length - 1)
      const a = surface(s, v, 0), b = surface(s ? 0.981 : 0.019, v, -0.002)
      path.push([a.x, a.y, a.z])
      thread.push([b.x, b.y, b.z])
    }
    g.cord(p.lining, path, 0.0052)
    g.cord(cloth(0xd3ba94), thread, 0.0015, 5)
  }
  // The rear seam is pulled to one side by a pair of crossed head wraps.
  // Sample the same cloth sections as the hood to keep the folds attached.
  const seam: Point[] = []
  for (let i = 1; i < rows.length; i++) {
    const a = surface(0.52 - i * 0.0041, i / (rows.length - 1), -0.001)
    seam.push([a.x, a.y, a.z])
  }
  g.cord(p.lining, seam, 0.0019)
  for (const layer of [0, 1]) {
    const bias = layer ? 0.179 : -0.136
    const bind = (u: number, v: number, depth: number) => {
      const drape = Math.sin(u * Math.PI)
      const sag = 0.101 * drape + 0.021 * Math.sin(u * 11 - 4 * layer)
      const width = 0.134 + 0.028 * drape
      const t = (0.38 + 0.051 * layer + bias * (u - 0.5) + sag + width * v) * (rows.length - 1)
      const section = Math.floor(t), k = t - section
      const angle = 0.098 + 0.815 * u + 0.017 * v * (layer ? 1 : -1)
      const crease = Math.sin(v * 8.74 + u * 5.4 + 0.83 * Math.cos(u * 9.21))
      const lift = 0.009 + 0.008 * layer + depth + 0.004 * crease + 0.006 * Math.sin(v * Math.PI)
      const inset = 0.009 - (0.009 + lift) * Math.min(1, 2.41 * drape)
      const a = surface(angle, section / (rows.length - 1), inset)
      const b = surface(angle, (section + 1) / (rows.length - 1), inset)
      return {
        x: a.x + (b.x - a.x) * k,
        y: a.y + (b.y - a.y) * k,
        z: a.z + (b.z - a.z) * k,
        light: (0.84 + crease * 0.137 + 0.24 * Math.sin(v * Math.PI)) * (v === 0 || v === 1 ? 0.53 : 1),
      }
    }
    g.panel(layer ? p.textile : cloth(0x876d54), 38, 7, 0.66, 0.069, (u, v) =>
      bind(u, v, v === 0 || v === 1 ? -0.009 : 0))
    if (layer) {
      g.panel(cloth(0x755138), 38, 1, 0.66, 0.007, (u, v) => bind(u, 0.69 + v * 0.074, 0.002))
      g.panel(cloth(0xd7b689), 38, 1, 0.66, 0.003, (u, v) => bind(u, 0.779 + v * 0.034, 0.0016))
    }
  }
  // Reinforced seam over the crown, with wind-creased transverse gathers.
  for (let j = 0; j < 2; j++) {
    const path: Point[] = []
    for (let i = 3; i < rows.length - 2; i++) {
      const a = surface(j ? 0.743 + i * 0.002 : 0.25 - i * 0.002, i / (rows.length - 1), -0.001)
      path.push([a.x, a.y, a.z])
    }
    g.cord(p.lining, path, 0.0019, 5)
  }
  // A side-fed air line follows the tension in the wrap to a cheek clasp.
  g.cord(graphite, [
    [0, -0.013, -0.153], [0.025, -0.024, -0.153], [0.058, -0.034, -0.144],
    [0.081, -0.034, -0.133], [0.106, -0.032, -0.112], [0.127, -0.035, -0.071],
    [0.132, -0.04, -0.048],
  ], 0.0046, 8)
  g.cord(p.edge, [[0.076, -0.034, -0.136], [0.083, -0.034, -0.132]], 0.0069, 8)
  g.oval(buckle, [0.006, -0.018, -0.149], [0.017, 0.013, 0.012], 12, 6)
  g.oval(p.edge, [0.006, -0.018, -0.16], [0.011, 0.009, 0.004], 12, 6)
  g.oval(shadow, [0.006, -0.018, -0.163], [0.006, 0.005, 0.002], 10, 5)
  g.cord(graphite, [
    [0.132, -0.04, -0.048], [0.134, -0.049, -0.028],
    [0.136, -0.073, 0.006], [0.144, -0.107, 0.05], [0.116, -0.172, 0.093],
  ], [0.007, 0.01, 0.011, 0.01, 0.004], 8)
  g.case(metal(0x8c6c4a), [0.132, -0.04, -0.048], [0.009, 0.022, 0.015], -0.23, 0.18)
  g.case(graphite, [0.141, -0.041, -0.051], [0.004, 0.018, 0.009], -0.23, 0.18)
  for (const y of [-0.031, -0.05]) g.oval(steel, [0.145, y, -0.051], [0.002, 0.002, 0.002], 5, 3)
}

function helmet(g: Tailor, kind: Exclude<Kind, 'rider'>) {
  const p = kit[kind], lord = kind === 'captain', heavy = kind === 'heavy'
  g.at('head')
  g.oval(graphite, [0, 0, 0.005], [0.108, 0.142, 0.118], 18, 11)
  // The three helmets have different brow lines, cheek volumes and occiputs.
  const shape: Section[] = [
    [0.151, 0.001, 0.002, 0, 0.017], [0.149, 0.043, 0.061, 0, 0.016],
    [0.133, 0.076, 0.091, 0, 0.016], [0.107, 0.099, 0.119, 0, 0.015],
    [0.077, 0.114, 0.131, 0, 0.005], [0.063, 0.122, 0.143, 0, 0.003, 1.18],
    [0.049, 0.123, 0.145, 0, 0.003], [0.043, 0.119, 0.139, 0, 0.005, 0.48],
  ]
  const top = {
    exponent: heavy ? 0.63 : 0.87, sides: 28,
    deform(v: { x: number; y: number; z: number }, a: number, t: number) {
      v.y -= (1 - Math.cos(a)) * 0.052 * t ** 3
      if (heavy) { v.x *= 1.093; v.y *= 0.88 }
      if (lord) { v.y += 0.035 * (1 - t); v.x *= 1 + 0.047 * Math.cos(12 * a) }
    },
  }
  g.shell(p.shell, shape, top)
  if (kind === 'guard') {
    for (const [angle, arc] of [[0.22, 0.1], [0.338, 0.046]]) {
      g.shell(p.red, shape, {
        ...top, angle, arc, sides: 4,
        deform(v, a, t) { top.deform(v, a, t); v.z -= 0.0018; v.y += 0.001 },
      })
    }
  }
  g.shell(lens, [
    [0.063, 0.109, 0.131], [0.041, 0.115, 0.139],
    [0.013, 0.116, 0.136], [-0.024, 0.103, 0.123],
  ], {
    arc: 3.62, sides: 24, exponent: 0.78,
    deform(v, a) { v.y -= 0.021 * (1 - Math.cos(a)) },
  })
  g.shell(lord ? p.edge : heavy ? metal(0xb36a3c) : steel, [
    [0.025, 0.117, 0.14], [0.022, 0.117, 0.14],
  ], {
    arc: 2.42, sides: 18, exponent: 0.78,
    deform(v, a) { v.y -= 0.01 * (1 - Math.cos(a)) },
  })
  g.shell(shadow, [
    [0.011, 0.093, 0.126], [-0.026, 0.103, 0.143],
    [-0.058, 0.091, 0.141], [-0.096, 0.071, 0.12], [-0.13, 0.054, 0.084],
  ], { sides: 18, exponent: 0.78 })
  g.shell(p.shell, [
    [0.055, 0.112, 0.139], [0.004, 0.122, 0.146],
    [-0.056, 0.118, 0.138], [-0.111, 0.112, 0.126], [-0.131, 0.094, 0.104],
  ], { angle: Math.PI, arc: 4.29, sides: 21, exponent: 0.84 })
  for (const s of [-1, 1]) {
    g.shell(p.shell, [
      [0.014, 0.111, 0.122, 0, 0, 0.43],
      [0.005, 0.122, 0.145], [-0.031, 0.127, 0.151],
      [-0.063, 0.106, 0.148], [-0.106, 0.083, 0.136],
      [-0.117, 0.069, 0.119, 0, 0, 0.59],
    ], {
      angle: 0.96 * s, arc: 1.26, exponent: 0.71, sides: 10,
      deform(v, a, t) { v.y -= 0.059 * Math.max(0, Math.cos(a)) ** 2 * (1 - t) },
    })
    g.case(p.edge, [s * 0.119, -0.002, -0.001], [0.014, 0.039, 0.026], -s * 0.14)
    g.case(buckle, [s * 0.132, -0.003, -0.004], [0.006, 0.024, 0.016], -s * 0.14)
    const nose = heavy ? 0.168 : 0.151
    g.cord(p.edge, [
      [s * 0.073, -0.002, -0.107], [s * 0.042, -0.025, -0.133],
      [s * 0.035, -0.043, -nose], [s * 0.025, -0.109, -0.126],
    ], [0.009, 0.012, 0.008, 0.006], 6)
    if (heavy) {
      g.oval(buckle, [s * 0.075, -0.063, -0.128], [0.039, 0.036, 0.037])
      g.cord(p.edge, [[s * 0.077, -0.062, -0.136], [s * 0.083, -0.066, -0.166]],
        [0.039, 0.034], 14)
      g.cord(shadow, [[s * 0.081, -0.065, -0.16], [s * 0.085, -0.067, -0.17]],
        [0.032, 0.029], 12)
      for (let j = -2; j < 3; j++) g.case(steel, [s * 0.085, -0.066 + 0.009 * j, -0.171],
        [0.026 - Math.abs(j) * 0.003, 0.0018, 0.002], -s * 0.16)
    }
  }
  for (let j = 0; j < 6; j++) {
    const z = -0.149 + 0.0041 * j - (heavy ? 0.01 : 0)
    g.case(j === 0 ? p.edge : buckle, [0, -0.046 - j * 0.012, z],
      [0.034 - 0.0025 * j, 0.002, 0.006])
  }
  if (lord) {
    // Hinged neck defence, lacquered brim and two swept bronze vanes.
    for (let j = 0; j < 5; j++) {
      const r = 0.142 + j * 0.012
      const y = 0.069 - j * 0.042
      const deform = (v: { y: number }, a: number) => { v.y += 0.022 * Math.cos(a) }
      g.shell(p.shell, [
        [y + 0.023, r - 0.029, r - 0.014], [y, r, r + 0.02],
        [y - 0.04, r + 0.014, r + 0.033], [y - 0.045, r + 0.003, r + 0.021],
      ], { angle: Math.PI, arc: 4.17, sides: 20, deform })
      g.shell(p.edge, [
        [y - 0.036, r + 0.014, r + 0.033], [y - 0.039, r + 0.015, r + 0.034],
      ], { angle: Math.PI, arc: 4.17, sides: 20, deform })
    }
    g.shell(p.edge, [
      [0.081, 0.115, 0.127], [0.067, 0.149, 0.173], [0.055, 0.154, 0.179],
      [0.051, 0.153, 0.178, 0, 0, 0.42],
    ], { arc: 3.53, sides: 26, deform(v, a) { v.y += 0.021 * Math.sin(a) ** 2 } })
    for (const s of [-1, 1]) {
      g.cord(p.edge, [
        [0, 0.081, -0.144], [s * 0.058, 0.093, -0.137], [s * 0.131, 0.134, -0.115],
        [s * 0.185, 0.182, -0.083], [s * 0.212, 0.232, -0.047],
      ], [0.011, 0.019, 0.014, 0.009, 0.0004], 5)
    }
    g.case(brass, [0, 0.106, -0.143], [0.028, 0.028, 0.008], 0, Math.PI / 4)
    g.case(p.shell, [0, 0.106, -0.15], [0.018, 0.018, 0.005], 0, Math.PI / 4)
  }
}

export function headgear(g: Tailor, kind: Kind) {
  const p = kit[kind]
  g.at('chest')
  if (kind === 'rider' || kind === 'captain') {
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
  if (kind === 'rider') hood(g)
  else helmet(g, kind)
}
