import { brass, buckle, earth, graphite, kit, rim, umber } from './wardrobe'
import { cloth, hide } from './tailor'
import type { Finish, Section, Tailor } from './tailor'
import type { Kind } from '../shared'
import { gloves } from './gloves'
import { weapon } from './weapon'
import { panel, stud, tape, type Cut } from './harness'

const thread = cloth(0xbd9b6f)
const rounded = (x: number, e: number) => Math.sign(x) * Math.abs(x) ** e

// The wrist tapers much faster on its inner side. Trace each reinforcement
// on the actual sections of the bracer rather than floating it above a cone.
const bracer: Section[] = [
  [0.039, 0.048, 0.06, 0, 0, 0.62], [0.014, 0.066, 0.064],
  [-0.035, 0.074, 0.078], [-0.071, 0.077, 0.078, 0, 0, 1.09],
  [-0.179, 0.063, 0.06], [-0.226, 0.055, 0.055],
  [-0.243, 0.046, 0.044, 0, 0, 0.48],
]

function forearm(g: Tailor, kind: Kind, s: number, mat: Finish) {
  const angle = s * 1.43
  const p = kit[kind]
  const lip = (a: number) => s * 0.012 * Math.abs(Math.sin(a)) ** 6
  const drop = (a: number, t: number) => (1 - t) * Math.cos(a) ** 2 * 0.065
  g.shell(mat, bracer, {
    angle, sides: 16, arc: 3.48, exponent: 0.8,
    deform(v, a, t) {
      v.x += lip(a)
      v.y -= drop(a, t)
    },
  })
  const face: Cut = (u, v, d) => {
    const a = angle + (2 * u - 1) * (1.119 - 0.158 * v)
    const level = 1.24 + 3.54 * v + (2 * u - 1) ** 2 * (0.43 - 0.57 * v)
    const i = Math.floor(level), k = level - i
    const [y, w, h] = bracer[i], [y2, w2, h2] = bracer[i + 1]
    return [
      rounded(Math.sin(a), 0.8) * (w + (w2 - w) * k + d + 0.004) + lip(a),
      y + (y2 - y) * k - drop(a, level / (bracer.length - 1)),
      -rounded(Math.cos(a), 0.8) * (h + (h2 - h) * k + d + 0.004),
    ]
  }
  if (kind === 'rider') {
    panel(g, s > 0 ? hide(0x473931) : umber, face, 0.164, 0.215, 8, 7, 0.007)
    for (const u of [0.063, 0.937]) {
      tape(g, earth, face, [u, 0.048], [u, 0.94], 0.104, 0.001, 8)
      for (let n = 0; n < 12; n++) {
        const t = 0.089 + n * 0.068
        tape(g, thread, face, [u, t], [u + 0.006, t + 0.044], 0.011, 0.002, 1)
      }
    }
    const band: Cut = (u, v, d) => face(u, 0.68 + 0.13 * v + s * (u - 0.5) * 0.157, d + 0.005)
    panel(g, p.webbing, band, 0.177, 0.029, 10, 1, 0.004)
    for (const u of [0.22, 0.78]) {
      stud(g, p.edge, band(u, 0.5, 0.0007), 0.0054, angle + (u - 0.5) * 2)
    }
    tape(g, buckle, face, [0.525, 0.082], [0.525, 0.641], 0.12, 0.001, 6)
    tape(g, p.edge, face, [0.525, 0.082], [0.525, 0.641], 0.036, 0.0026, 6)
    if (s > 0) {
      for (let i = 0; i < 3; i++) {
        tape(g, p.edge, face, [0.37, 0.17 + 0.042 * i], [0.48, 0.2 + 0.042 * i], 0.013, 0.002, 1)
      }
    }
  } else {
    for (const u of [0.14, 0.5, 0.86]) {
      tape(g, buckle, face, [u, 0.08], [u, 0.95], 0.05, -0.002, 7)
    }
  }
}

function pauldron(g: Tailor, s: number) {
  const p = kit.rider
  const face: Cut = (u, v, d) => {
    const a = s * Math.PI / 2 + (u - 0.5) * 2.69
    const row = 0.17 + v * 0.66
    const taper = 0.037 * Math.max(0, 0.57 - row)
    return [
      0.014 * s + rounded(Math.sin(a), 0.82) * (0.104 + d - taper),
      0.094 - 0.178 * row - 0.025 * row * Math.abs(Math.sin(a)) - 0.015 * Math.cos(a * 2) ** 2 * (1 - v),
      -rounded(Math.cos(a), 0.82) * (0.117 + d - taper),
    ]
  }
  panel(g, s > 0 ? hide(0x423935) : hide(0x393532), face, 0.256, 0.116, 12, 3, 0.008)
  for (const v of [0.092, 0.93]) tape(g, earth, face, [0.04, v], [0.96, v], 0.048, 0.001, 12)
  for (const u of [0.092, 0.908]) {
    stud(g, p.edge, face(u, 0.762, 0.001), 0.0055, s * Math.PI / 2 + (u - 0.5) * 2.69)
  }
  if (s > 0) {
    for (let i = 0; i < 3; i++) {
      const u = 0.564 + i * 0.039
      tape(g, p.lining, face, [u, 0.219], [u + 0.082, 0.564], 0.017, 0.001, 3)
    }
  }
}

function sleeves(g: Tailor, kind: Kind) {
  const p = kit[kind], rider = kind === 'rider', lord = kind === 'captain'
  const gauntlet = rider ? hide(0x534339) : p.shell
  for (const s of [-1, 1]) {
    const side = s === -1 ? 'L' : 'R'
    g.at(`upper${side}`)
    g.shell(p.under, [
      [0.078, 0.003, 0.003], [0.063, 0.053, 0.056], [0.028, 0.084, 0.089],
      [-0.021, 0.089, 0.097], [-0.048, 0.089, 0.093], [-0.097, 0.074, 0.083],
      [-0.151, 0.07, 0.077], [-0.188, 0.069, 0.074], [-0.215, 0.062, 0.07],
      [-0.227, 0.067, 0.072], [-0.238, 0.061, 0.068, 0, 0, 0.57],
      [-0.25, 0.065, 0.066], [-0.263, 0.064, 0.062], [-0.279, 0.057, 0.056],
      [-0.296, 0.053, 0.057], [-0.326, 0.05, 0.048],
    ], { wrinkle: 0.005, sides: 16 })
    rim(g, graphite, -0.169, 0.078, 0.081, 0.062, s * 0.113)
    rim(g, rider ? p.lining : p.red, -0.162, 0.079, 0.082, rider ? 0.049 : 0.031, s * 0.114)
    const count = lord ? 5 : rider ? 1 : 2
    for (let j = 0; j < count; j++) {
      const y = 0.094 - (lord ? 0.042 : 0.069) * j
      const h = lord ? 0.066 : rider ? 0.178 : 0.145
      const r = (rider ? 0.098 : 0.114) + 0.005 * j
      const x = (lord ? 0.024 : 0.014) * s
      if (j === 0) {
        g.shell(p.under, [
          [y - 0.027, 0.005, 0.008], [y - 0.001, 0.034, 0.053, x],
          [y - 0.046, 0.071, 0.075, x, 0, 0.47],
        ], { sides: 12 })
      }
      g.shell(p.shell, [
        [y, 0.034 + (j ? 0.047 : 0), 0.053 + (j ? 0.045 : 0), x],
        [y - h * 0.28, r - 0.013, r, x, 0, 1.22],
        [y - h * 0.73, r, r + 0.014, x],
        [y - h * 0.93, r + 0.002, r + 0.011, x, 0, 1.12],
        [y - h, r - 0.008, r + 0.006, x, 0, 0.54],
      ], {
        angle: s * 1.57, arc: 3.92, sides: 14, exponent: lord ? 0.65 : 0.82,
        deform(v, a, t) { v.y -= Math.abs(Math.sin(a)) * t * 0.025 },
      })
      const trim = lord ? brass : rider ? earth : p.edge
      g.shell(trim, [
        [y - h * 0.82, r + 0.003, r + 0.016, x],
        [y - h * 0.95, r + 0.003, r + 0.014, x, 0, 1.21],
      ], {
        angle: s * 1.57, arc: 3.92, sides: 14, exponent: lord ? 0.65 : 0.82,
        deform(v, a) { v.y -= Math.abs(Math.sin(a)) * 0.021 },
      })
      if (lord) {
        for (const z of [-0.083, -0.058, 0.058, 0.083]) {
          g.oval(p.red, [x + s * (r - 0.012), y - 0.049, z], [0.009, 0.013, 0.007], 6, 4)
        }
      }
    }
    if (!lord) {
      if (rider) pauldron(g, s)
      g.case(p.edge, [s * (rider ? 0.119 : 0.133), -0.036, -0.004], [0.005, 0.024, 0.024], 0, 0)
      g.case(p.shell, [s * (rider ? 0.124 : 0.139), -0.035, -0.004], [0.004, 0.018, 0.018], 0, 0)
    }
    g.at(`lower${side}`)
    g.oval(graphite, [0, 0, 0], [0.055, 0.057, 0.061], 14, 8)
    g.shell(p.under, [
      [0, 0.053, 0.052], [-0.022, 0.057, 0.062], [-0.066, 0.065, 0.068],
      [-0.101, 0.062, 0.062], [-0.159, 0.05, 0.052],
      [-0.205, 0.042, 0.044], [-0.252, 0.039, 0.041], [-0.274, 0.035, 0.036],
    ], { wrinkle: 0.0025, sides: 16 })
    for (let i = 0; i < 5; i++) {
      const r = 0.07 - i * 0.005
      rim(g, rider ? (i % 2 ? umber : earth) : graphite, -0.069 - i * 0.036,
        r, r + 0.003, 0.043, s * (i % 2 ? -0.225 : 0.127))
    }
    forearm(g, kind, s, gauntlet)
    rim(g, graphite, -0.239, 0.054, 0.056, 0.032, 0.075 * s)
    rim(g, p.edge, -0.23, 0.055, 0.057, 0.008, 0.075 * s)
    rim(g, p.webbing, -0.26, 0.047, 0.048, 0.022, -0.072 * s)
    g.at(`wrist${side}`)
    g.shell(graphite, [
      [0.022, 0.034, 0.034], [0.013, 0.037, 0.037], [0, 0.035, 0.035],
      [-0.026, 0.034, 0.033], [-0.039, 0.032, 0.032], [-0.066, 0.027, 0.028],
      [-0.083, 0.02, 0.021],
    ], { sides: 12, wrinkle: 0.002 })
    rim(g, umber, -0.017, 0.036, 0.036, 0.012, 0, 0, 12)
  }
}

export function arms(g: Tailor, kind: Kind) {
  sleeves(g, kind)
  gloves(g, kind)
  weapon(g, kind)
}
