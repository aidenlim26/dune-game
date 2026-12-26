import { brass, buckle, earth, graphite, kit, rim, umber } from './wardrobe'
import { cloth, hide, metal } from './tailor'
import type { Finish, Tailor } from './tailor'
import type { Kind } from '../shared'
import { gloves } from './gloves'
import { weapon } from './weapon'
import { buckleFrame, inset, panel, stud, tape, type Cut } from './harness'

const thread = cloth(0xd4b789)
const braid = cloth(0x9f815e)
const gasket = hide(0x1a1b1e)
const gunmetal = metal(0x25282b)
const { abs, cos, sin, PI } = Math
const rounded = (x: number, e: number) => Math.sign(x) * abs(x) ** e

// Two short passes through each row, pulled tight at the middle. Each end
// disappears into the lacquer. Both the sleeves and the splints use this cut.
function lacing(g: Tailor, face: Cut, u: number, size: number, thread: Finish) {
  for (const sign of [-1, 1]) {
    g.panel(thread, 2, 4, 0.008, 0.035, (x, y) => {
      const across = sign * (0.95 - 0.64 * y) + (x - 0.5) * 0.82
      const lift = sin(y * PI) * (x === 0.5 ? 0.006 : 0.003) - 0.001
      const [px, py, pz] = face(u + size * across, 0.24 + 0.55 * y, lift)
      return { x: px, y: py, z: pz, light: 0.52 + 0.65 * sin(y * PI) }
    })
  }
}

function lamellarShoulder(g: Tailor, s: number) {
  const p = kit.captain
  // A domed yoke carries four flatter, flared courses. Draw the lower
  // edge back into the sleeve at both ends, clear of the armpit.
  for (let i = 0; i < 5; i++) {
    const face: Cut = (u, v, d) => {
      const t = 2 * u - 1
      const a = s * PI / 2 + t * (1.65 - i * 0.056)
      const crown = i ? 0 : (1 - v) ** 2
      const width = 0.101 + i * 0.003 + 0.012 * v - 0.073 * crown
      return [
        s * (0.017 + 0.005 * v) + rounded(sin(a), 0.56) * (width + d),
        0.052 - i * 0.04 - 0.057 * v + 0.039 * crown + (0.018 * t ** 4 - 0.006 * cos(PI * t)) * (1 - crown) - 0.011 * crown * t ** 2,
        -rounded(cos(a), 0.67) * (width + 0.012 + d) + 0.011 * v,
      ]
    }
    panel(g, p.shell, face, 0.36, i ? 0.057 : 0.103, 16, i ? 2 : 5, 0.012)
    tape(g, i === 4 ? brass : p.edge, face, [0.027, 0.834], [0.973, 0.834], i === 4 ? 0.084 : 0.047, 0.0017, 20)
    for (const u of [0.154, 0.321, 0.679, 0.846]) {
      if (i === 0) stud(g, brass, face(u, 0.66, 0.001), 0.006, s * PI / 2 + (u - 0.5) * 3.3)
      else lacing(g, face, u, 0.022, i === 4 ? p.edge : p.red)
    }
  }
}

// The rank dye uses the shell, its binding, and the two rider hides here.
// Keep the team armband on its own woven pattern below the shoulder.
function pauldron(g: Tailor, kind: Kind, s: number) {
  if (kind === 'captain') return lamellarShoulder(g, s)
  const p = kit[kind], rider = kind === 'rider', heavy = kind === 'heavy'
  const radius = heavy ? 0.122 : rider ? 0.095 : 0.104
  const span = heavy ? 0.218 : rider ? 0.175 : 0.198
  const dome: Cut = (u, v, d) => {
    const t = u * 2 - 1, a = s * PI / 2 + t * (1.82 + 0.12 * v)
    const rear = s * t
    const rise = (1 - v) ** (heavy ? 4 : 2.75)
    const r = radius - (radius - 0.035) * rise + 0.005 * sin(PI * v) + d
    const slope = heavy ? 0.038 * rear : 0.016 * rear
    const power = heavy ? 0.57 : rider ? 0.91 : 0.79
    return [
      s * (0.015 + (heavy ? 0.011 : 0) * v) + rounded(sin(a), power) * r,
      0.094 - span * v - slope * v + 0.044 * v * t ** 4 - 0.015 * rise * t * t,
      -rounded(cos(a), power) * (r + 0.014) + (heavy ? 0.025 : 0.008) * v,
    ]
  }
  panel(g, rider ? p.shell : heavy ? gunmetal : p.textile, dome, radius * 3.8, span, 16, 7, 0.014)
  const trim = rider ? earth : p.edge
  tape(g, trim, dome, [0.034, 0.925], [0.966, 0.925], 0.036, 0.0024, 22)
  if (rider) {
    // A bias-cut sun cover runs over the shoulder seam and under the hide.
    const cover: Cut = (u, v, d) => dome(0.033 + 0.934 * u,
      0.075 + v * (0.314 + 0.049 * sin(u * 7 + s)), d + 0.005)
    panel(g, p.textile, cover, 0.311, 0.073, 16, 4, 0.007)
    tape(g, braid, cover, [0.04, 0.82], [0.96, 0.82], 0.052, 0.002, 18)
    const facing: Cut = (u, v, d) => dome(0.106 + 0.788 * u,
      0.345 + 0.54 * v + 0.069 * abs(2 * u - 1) ** 3 - 0.069 * s * (u - 0.5), d + 0.009)
    panel(g, s > 0 ? hide(0x423935) : hide(0x393532), facing, 0.294, 0.104, 14, 4, 0.011)
    for (const v of [0.12, 0.87]) tape(g, earth, facing, [0.04, v], [0.96, v], 0.038, 0.0016, 18)
    for (const u of [0.095, 0.905]) {
      stud(g, p.edge, facing(u, 0.66, 0.001), 0.006, s * PI / 2 + (u - 0.5) * 2.95)
    }
    // The angled web continues the shorter diagonal on the bracer.
    const strap: Cut = (u, v, d) => facing(0.5 + s * (0.145 - 0.31 * v) + 0.109 * (u - 0.5), v, d + 0.004)
    panel(g, p.webbing, strap, 0.032, 0.14, 2, 6, 0.006)
    for (const u of [0.15, 0.85]) tape(g, braid, strap, [u, 0.09], [u, 0.91], 0.048, 0.0014, 7)
    if (s > 0) {
      for (let i = 0; i < 3; i++) {
        const u = 0.279 + i * 0.039
        tape(g, p.lining, facing, [u, 0.214], [u + 0.083, 0.53], 0.019, 0.0016, 3)
      }
    }
    return
  }
  // The shroud shows between two bone plates. The heavier suit has one
  // swept carapace over a recessed bank of transverse ribs instead.
  const cap: Cut = (u, v, d) => {
    const corner = abs(2 * u - 1)
    const end = heavy ? 0.79 - 0.24 * corner + 0.085 * s * (u - 0.5) : 0.65 - 0.113 * corner ** 2
    const ridge = heavy ? 0.019 * Math.max(0, 1 - 2.75 * corner) * sin(v * PI) : 0
    return dome(0.038 + u * 0.924, 0.06 + v * end, 0.011 + ridge + d)
  }
  panel(g, p.shell, cap, 0.368, 0.164, 18, 6, 0.014)
  tape(g, trim, cap, [0.049, 0.908], [0.951, 0.908], 0.035, 0.0027, 22)
  if (heavy) {
    for (let i = 0; i < 4; i++) {
      const v = 0.33 + 0.104 * i
      const vent: Cut = (u, t, d) => cap(0.5 + (u - 0.5) * (0.268 - 0.029 * i), v + 0.071 * t, d + 0.004)
      panel(g, gasket, vent, 0.106, 0.012, 4, 1, 0.004)
      tape(g, buckle, vent, [0.082, 0.72], [0.918, 0.72], 0.19, 0.001, 6)
    }
  } else {
    const skirt: Cut = (u, v, d) => dome(0.074 + 0.852 * u, 0.712 + 0.221 * v - 0.085 * (2 * u - 1) ** 2,
      0.005 + 0.006 * v + d)
    panel(g, p.shell, skirt, 0.327, 0.049, 15, 2, 0.012)
    for (const u of [0.195, 0.805]) {
      const flap = inset(cap, u - 0.045, u + 0.045, 0.58, 0.988, 0.004)
      panel(g, p.edge, flap, 0.036, 0.049, 2, 2, 0.005)
      stud(g, buckle, flap(0.5, 0.64, 0.001), 0.006, s * PI / 2 + (u - 0.5) * 3.49)
    }
  }
}

// Inner face visible to the rider. The folds follow one tapered sleeve,
// so they cannot drift across the bracer as the forearm turns.
function wraps(g: Tailor, kind: Kind, s: number) {
  const p = kit[kind], rider = kind === 'rider', heavy = kind === 'heavy'
  const inside: Cut = (u, v, d) => {
    const a = -s * PI / 2 + (u - 0.5) * 3.78
    const r = 0.069 - 0.021 * v + d
    return [sin(a) * r, -0.046 - 0.178 * v, -cos(a) * (r + 0.003)]
  }
  const count = heavy ? 6 : 4
  for (let i = 0; i < count; i++) {
    const fold: Cut = (u, v, d) => {
      const pleat = heavy ? 0 : (0.048 * sin(5 * u + 1.44 * i) + 0.052 * (u - 0.5)) * s
      const gather = 0.002 * cos(8 * u + i) * (1 - v)
      return inside(u, (i + 1.23 * v - 0.11) / count + pleat, d + gather + 0.004 * v - 0.005 * (2 * u - 1) ** 6)
    }
    const mat = heavy ? graphite : rider ? (i === 2 ? braid : p.textile) : i % 2 ? p.lining : p.textile
    panel(g, mat, fold, 0.217, 0.214 / count, heavy ? 10 : 12, 1, 0.007)
  }
  if (rider) {
    const strap: Cut = (u, v, d) => inside(0.5 + 0.926 * (u - 0.5),
      0.688 + 0.191 * v + 0.128 * s * (u - 0.5), d + 0.008 - 0.013 * (2 * u - 1) ** 10)
    panel(g, p.webbing, strap, 0.198, 0.034, 16, 1, 0.009)
    for (const v of [0.17, 0.83]) tape(g, earth, strap, [0.032, v], [0.968, v], 0.054, 0.0016, 19)
    const u = s > 0 ? 0.685 : 0.282
    buckleFrame(g, s > 0 ? p.edge : buckle, inset(strap, u - 0.101, u + 0.101, -0.113, 1.113), 0.04, 0.041)
    stud(g, buckle, strap(u - 0.158 * s, 0.5, 0.001), 0.0047, -s * 1.363)
    // Leather keeper over the free end, clear of the wrist joint.
    const tab = u - 0.238 * s
    panel(g, umber, inset(strap, tab - 0.031, tab + 0.031, -0.08, 1.1, 0.004), 0.013, 0.041, 1, 1, 0.005)
  }
}

function bracer(g: Tailor, kind: Kind, s: number) {
  const p = kit[kind], rider = kind === 'rider', heavy = kind === 'heavy'
  const face: Cut = (u, v, d) => {
    const t = 2 * u - 1
    const a = s * 1.492 + t * (1.754 - 0.063 * v)
    const taper = 0.08 - 0.024 * v - 0.018 * Math.max(0, 1 - 4 * v) ** 2
    const crown = heavy ? 0.017 * (1 - abs(t)) : 0.009 * cos(t * PI / 2)
    const power = heavy ? 0.64 : 0.84
    return [
      s * crown + rounded(sin(a), power) * (taper + d),
      0.031 - 0.257 * v - (1 - v) * (0.083 * abs(t) ** 1.67 + 0.014 * s * t),
      -rounded(cos(a), power) * (taper + 0.005 + d),
    ]
  }
  const mat = rider ? hide(0x503f34) : heavy ? gunmetal : kind === 'captain' ? p.webbing : p.shell
  panel(g, mat, face, 0.249, 0.249, 16, 7, 0.012)
  if (kind === 'captain') {
    for (let i = 0; i < 4; i++) {
      const splint: Cut = (u, v, d) => face(0.033 + u * 0.934, 0.044 + i * 0.224 + 0.259 * v,
        d + 0.005 + 0.009 * v)
      panel(g, p.shell, splint, 0.218, 0.059, 14, 2, 0.01)
      tape(g, brass, splint, [0.034, 0.841], [0.966, 0.841], 0.061, 0.0018, 16)
      for (const u of [0.244, 0.756]) lacing(g, splint, u, 0.033, p.red)
    }
    return
  }
  if (rider) {
    // Run a flexible line along the inside return. The two leather
    // keepers hold it against the bracer instead of crossing the elbow.
    const line = s > 0 ? 0.058 : 0.942
    g.cord(gasket, [0.054, 0.112, 0.267, 0.468, 0.741, 0.901, 0.979].map(v =>
      face(line, v, v < 0.1 || v > 0.93 ? -0.009 : 0.004)), 0.007, 7)
    g.cord(buckle, [face(line, 0.059, -0.009), face(line, 0.105, 0.003), face(line, 0.134, 0.004)],
      [0.008, 0.011, 0.007], 7)
    for (const v of [0.224, 0.839]) {
      const keeper: Cut = (u, t, d) => face(line + (u - 0.5) * 0.107, v + 0.074 * t,
        0.013 * sin(PI * u) + d)
      panel(g, earth, keeper, 0.022, 0.015, 4, 1, 0.004)
    }
    const facing: Cut = (u, v, d) => face(0.095 + 0.81 * u, 0.123 + 0.803 * v
      + 0.091 * (2 * u - 1) ** 2 * (1 - v), d + 0.006)
    panel(g, s > 0 ? umber : p.shell, facing, 0.19, 0.2, 12, 6, 0.008)
    for (const u of [0.067, 0.933]) {
      tape(g, earth, facing, [u, 0.049], [u, 0.94], 0.083, 0.0016, 8)
      for (let i = 0; i < 11; i++) {
        const v = 0.073 + i * 0.077
        tape(g, thread, facing, [u, v], [u + 0.006, v + 0.047], 0.009, 0.0027, 1)
      }
    }
    for (const side of [-1, 1]) {
      const rail: Cut = (u, v, d) => facing(0.5 + side * (0.193 - 0.117 * v) + (u - 0.5) * 0.115,
        0.094 + 0.759 * v, d + 0.006)
      panel(g, graphite, rail, 0.023, 0.156, 2, 6, 0.007)
      tape(g, buckle, rail, [0.5, 0.061], [0.5, 0.93], 0.347, 0.0016, 6)
    }
    const band: Cut = (u, v, d) => facing(u, 0.7 + 0.15 * v - s * (u - 0.5) * 0.16, d + 0.009)
    panel(g, p.webbing, band, 0.167, 0.03, 12, 1, 0.009)
    for (const u of [0.184, 0.816]) stud(g, p.edge, band(u, 0.5, 0.001), 0.005, s * 1.492 + (u - 0.5) * 2.74)
    return
  }
  // Leave the dark channels between the flutes open. Each rib tapers
  // independently, and the outside pair stop short of the elbow.
  for (const i of [-1, 0, 1]) {
    const flute: Cut = (u, v, d) => {
      const width = heavy ? 0.259 : 0.208
      const top = (heavy ? 0.072 : 0.107) + 0.139 * abs(i)
      const depth = heavy ? 0.01 + 0.004 * (1 - abs(i)) : 0.005
      return face(0.5 + i * (0.283 - 0.04 * v) + (u - 0.5) * width * (1 - 0.179 * v),
        top + (0.909 - top) * v + 0.036 * abs(u * 2 - 1) * (1 - 2 * v), d + depth)
    }
    panel(g, p.shell, flute, 0.053, 0.186, 4, 5, heavy ? 0.014 : 0.007)
    if (heavy) tape(g, p.edge, flute, [0.5, 0.096], [0.5, 0.823], 0.058, 0.002, 7)
    else stud(g, p.edge, flute(0.5, 0.829, 0.001), 0.0054, s * 1.492 + i * 0.857)
  }
}

function sleeves(g: Tailor, kind: Kind) {
  const p = kit[kind], rider = kind === 'rider', heavy = kind === 'heavy'
  for (const s of [-1, 1]) {
    const side = s === -1 ? 'L' : 'R'
    g.at(`upper${side}`)
    g.shell(p.under, [
      [0.093, 0.003, 0.003], [0.082, 0.05, 0.06], [0.042, 0.082, 0.091],
      [-0.021, 0.089, 0.097], [-0.048, 0.089, 0.093], [-0.097, 0.074, 0.083],
      [-0.146, 0.071, 0.076], [-0.193, 0.068, 0.074], [-0.211, 0.061, 0.069],
      [-0.226, 0.067, 0.071], [-0.237, 0.059, 0.065, 0, 0, 0.57],
      [-0.25, 0.065, 0.066], [-0.263, 0.061, 0.062], [-0.279, 0.057, 0.056],
      [-0.296, 0.053, 0.057], [-0.326, 0.05, 0.048],
    ], {
      wrinkle: heavy ? 0.001 : 0.0045, sides: heavy ? 12 : 14,
      deform(v, a, t) { v.y += 0.008 * sin(2 * a + t * 23) * sin(PI * t) },
    })
    if (heavy) {
      for (let i = 0; i < 3; i++) {
        rim(g, graphite, -0.215 - i * 0.024, 0.073 - i * 0.003, 0.077 - i * 0.004, 0.02, 0, 0, 12)
      }
    }
    rim(g, gasket, -0.169, 0.079, 0.083, 0.06, s * 0.088)
    rim(g, rider ? p.lining : p.red, -0.167, 0.082, 0.086, rider ? 0.045 : 0.029, s * 0.088)
    pauldron(g, kind, s)
    g.at(`lower${side}`)
    g.oval(p.under, [0, 0, 0], [0.055, 0.057, 0.061], 12, 6)
    g.shell(p.under, [
      [0, 0.053, 0.052], [-0.022, 0.057, 0.062], [-0.066, 0.065, 0.068],
      [-0.101, 0.059, 0.062], [-0.159, 0.05, 0.052],
      [-0.205, 0.042, 0.044], [-0.252, 0.039, 0.041], [-0.274, 0.035, 0.036],
    ], { wrinkle: 0.002, sides: 12 })
    wraps(g, kind, s)
    bracer(g, kind, s)
    rim(g, gasket, -0.234, 0.055, 0.057, 0.036)
    rim(g, p.edge, -0.232, 0.057, 0.059, 0.008, 0, 0, rider ? 18 : 14)
    rim(g, rider ? p.lining : p.webbing, -0.257, 0.048, 0.049, 0.026, -0.072 * s)
    g.at(`wrist${side}`)
    g.shell(graphite, [
      [0.022, 0.034, 0.034], [0.013, 0.038, 0.038], [0, 0.037, 0.037],
      [-0.016, 0.036, 0.035], [-0.029, 0.033, 0.034], [-0.048, 0.031, 0.03],
      [-0.066, 0.027, 0.028], [-0.083, 0.02, 0.021],
    ], { sides: 12, wrinkle: 0.001 })
    for (let i = 0; i < 2; i++) {
      const r = 0.04 - 0.0025 * i
      rim(g, rider ? umber : p.webbing, -0.008 - 0.015 * i, r, r, 0.013, 0, 0, rider ? 12 : 10)
    }
  }
}

export function arms(g: Tailor, kind: Kind) {
  sleeves(g, kind)
  gloves(g, kind)
  weapon(g, kind)
}
