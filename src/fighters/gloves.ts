import { buckle, graphite, kit, umber } from './wardrobe'
import { cloth, hide, tau } from './tailor'
import { fingers } from './digits'
import { inset, panel, tape, type Cut } from './harness'
import type { Finish, Tailor } from './tailor'
import type { Kind } from '../shared'

const stitching = cloth(0xba976a)
const edge = hide(0x75563f)
const sole = hide(0x211f1e)
const { cos, sin, abs, PI } = Math

// Roll the padding over the flexor side of the handle. The inside follows
// the oval grip (19 x 23 mm radii). The back swells at the knuckles, then
// falls away at the little finger. A knuckle guard shares the same cut.
function gripFinger(g: Tailor, kind: Kind, leather: Finish, i: number) {
  const p = kit[kind]
  const height = [0.034, 0.0116, -0.0106, -0.031][i]
  const r = [0.0109, 0.0112, 0.0106, 0.0095][i]
  const arc = [4.888, 4.95, 4.927, 4.877][i]
  // Match the slight waist in the grip below the top wrap.
  const radius = 0.019 - 0.00032 * i
  const finger: Cut = (u, v, d) => {
    const a = 2.385 - v * arc, b = (u - 0.5) * tau
    const bend = sin(PI * v)
    const tip = Math.max(0, (v - 0.922) / 0.078)
    const pad = Math.sqrt(Math.max(0.0001, 1 - tip * tip))
    const knuckle = Math.max(0, 1 - abs(v - 0.183) * 6)
    const thickness = r * (1.112 + 0.28 * knuckle - 0.108 * v)
    const swell = thickness * (1 + pad * cos(b)) + d
    const y = height + 0.00042 * bend * (1.5 - i) - (0.0024 - i * 0.00088) * v
    return [
      sin(a) * (radius + swell),
      y - r * sin(b) * pad * (1.019 - 0.029 * v),
      -cos(a) * (radius + 0.004 + swell),
    ]
  }
  g.panel(leather, kind === 'rider' ? 10 : 8, 14, 0.07, 0.156, (u, t) => {
    // Put the final two rings on the radius of the pad.
    const v = t > 0.91 ? (t === 1 ? 1 : 0.98) : t * (0.922 * 14 / 12)
    const [x, y, z] = finger(u, v, 0)
    return { x, y, z, light: 0.82 - 0.21 * cos(u * tau) - 0.08 * cos(6 * PI * v) }
  }, true)
  const knuckle = inset(finger, 0.344, 0.656, 0.094, 0.311, 0.004)
  panel(g, p.shell, knuckle, 0.019, 0.037, 3, 3, 0.005)
  const pad = inset(finger, 0.337, 0.663, 0.703, 0.913, 0.002)
  panel(g, kind === 'rider' ? umber : p.webbing, pad, 0.019, 0.03, 3, 2, 0.003)
  tape(g, kind === 'rider' ? edge : graphite, pad, [0.21, 0.199], [0.21, 0.865], 0.073, 0.0008, 3)
  tape(g, sole, finger, [0.26, 0.655], [0.74, 0.655], 0.021, 0.0007, 6)
}

function gripThumb(g: Tailor, kind: Kind, leather: Finish) {
  const p = kit[kind]
  // The thumb opposes the index outside the finger wrap. Its fleshy root
  // stays on the palm and its tip clears the hooked end of the crossguard.
  const thumb: Cut = (u, v, d) => {
    const a = -2.915 + 2.432 * v, b = (u - 0.5) * tau
    const tip = Math.max(0, (v - 0.815) / 0.185)
    const pad = Math.sqrt(Math.max(0.0001, 1 - tip * tip))
    const r = (0.019 - 0.0065 * v) * pad
    const reach = 0.0548 - 0.011 * Math.max(0, 1 - 3.18 * v) ** 2 + r * cos(b) + d
    return [sin(a) * reach, 0.027 + 0.013 * sin(v * 4.13) + r * sin(b), -cos(a) * reach]
  }
  g.panel(leather, 10, 10, 0.094, 0.139, (u, v) => {
    const [x, y, z] = thumb(u, v, 0)
    return { x, y, z, light: 0.89 - 0.118 * cos(u * tau) }
  }, true)
  const back = inset(thumb, 0.303, 0.687, 0.178, 0.647, 0.0034)
  panel(g, kind === 'rider' ? umber : p.shell, back, 0.043, 0.076, 4, 6, 0.005)
  for (const v of [0.658, 0.715]) tape(g, sole, thumb, [0.325, v], [0.675, v], 0.026, 0.0014, 6)
  tape(g, kind === 'rider' ? edge : p.webbing, back, [0.174, 0.1], [0.23, 0.9], 0.064, 0.0014, 6)
}

function grip(g: Tailor, kind: Kind, leather: Finish) {
  const p = kit[kind], rider = kind === 'rider'
  g.at('handR')
  const palm: Cut = (u, v, d) => {
    const a = tau * (u - 0.5), t = 2 * v - 1
    const fullness = Math.sqrt(Math.max(0.0001, 1 - t ** 4))
    const x = 0.014 + sin(a) * ((0.044 - 0.003 * t) * fullness + d)
    const z = 0.044 - cos(a) * ((0.04 - 0.003 * t) * fullness + d)
    // The palm cups the grip. Leave the core of the hilt clear.
    return [x, -0.049 * t, Math.max(z, 0.023 - 0.36 * Math.max(0, x - 0.005))]
  }
  g.panel(leather, 20, 10, 0.249, 0.113, (u, v) => {
    const [x, y, z] = palm(u, 0.5 - 0.5 * cos(PI * v), 0)
    return { x, y, z, light: 0.86 + 0.14 * sin(PI * v) }
  }, true)
  const heel: Cut = (u, v, d) => palm(0.012 + 0.331 * u,
    0.156 + 0.53 * v + 0.166 * (u - 0.5) + 0.101 * sin(PI * u), d + 0.005)
  panel(g, rider ? umber : p.webbing, heel, 0.082, 0.055, 9, 4, 0.006)
  // A crescent reinforcement sits below the thumb web. It narrows towards
  // the wrist to leave room for the cuff as the grip rolls to camera.
  const welt: Cut = (u, v, d) => heel(0.068 + 0.854 * u,
    0.634 + 0.308 * v - 0.223 * sin(PI * u), d + 0.003)
  panel(g, rider ? edge : graphite, welt, 0.07, 0.017, 9, 1, 0.004)
  if (rider) {
    for (let i = 0; i < 9; i++) {
      const u = 0.064 + 0.098 * i
      tape(g, stitching, welt, [u, 0.52], [u + 0.059, 0.543], 0.052, 0.0012, 1)
    }
  }
  const back: Cut = (u, v, d) => palm(0.662 + 0.297 * u,
    0.143 + 0.692 * v - 0.082 * (u - 0.5), d + 0.004)
  panel(g, p.shell, back, 0.073, 0.076, 8, 4, 0.006)
  for (const v of [0.284, 0.501, 0.718]) {
    tape(g, sole, back, [0.084, v], [0.822, v + (0.5 - v) * 0.422], 0.045, 0.0014, 8)
  }
  for (let i = 0; i < 4; i++) gripFinger(g, kind, leather, i)
  gripThumb(g, kind, leather)
}

// The free hand has a flattened palm, wide across the knuckles, pinched at
// the wrist. The strap and the four short splints sit on its dorsal arch.
function check(g: Tailor, kind: Kind, leather: Finish) {
  const p = kit[kind], rider = kind === 'rider'
  g.at('handL')
  g.shell(leather, [
    [0.053, 0.0001, 0.0001], [0.043, 0.028, 0.024], [0.025, 0.036, 0.03],
    [0.007, 0.039, 0.027, -0.002], [-0.019, 0.045, 0.024, -0.003],
    [-0.042, 0.047, 0.022, -0.004], [-0.06, 0.046, 0.018, -0.004],
    [-0.069, 0.038, 0.009, -0.003], [-0.071, 0.014, 0.002],
  ], {
    sides: 16, exponent: 0.809,
    deform(v) {
      const z = v.y
      v.y = -v.z - 0.002
      v.z = z + 0.009 * (v.x / 0.045) ** 2
    },
  })
  g.oval(leather, [0.015, -0.01, -0.005], [0.028, 0.02, 0.04], 10, 5)
  const back: Cut = (u, v, d) => {
    const t = 2 * u - 1
    return [
      -0.003 + (0.032 + 0.012 * v) * t,
      0.027 - 0.008 * v - (0.007 + 0.0014 * v) * t * t - 0.004 * t ** 6 + d,
      0.008 - 0.069 * v + 0.011 * t * t,
    ]
  }
  panel(g, rider ? graphite : p.webbing, back, 0.086, 0.071, 8, 3, 0.008)
  for (const { i } of fingers) {
    const bridge: Cut = (u, v, d) => back(0.5 + (1.5 - i) * (0.203 + 0.039 * v)
      + (u - 0.5) * (0.172 + 0.055 * v), 0.253 + 0.74 * v, d + 0.004 + 0.003 * sin(PI * v))
    panel(g, p.shell, bridge, 0.017, 0.05, 2, 3, 0.007)
    tape(g, rider ? edge : graphite, bridge, [0.5, 0.239], [0.5, 0.788], 0.117, 0.001, 4)
  }
  const strap: Cut = (u, v, d) => {
    const a = 2.97 * (u - 0.5)
    const tuck = 0.006 * (2 * u - 1) ** 8
    return [sin(a) * (0.043 + d - tuck) - 0.002, cos(a) * (0.033 + d), 0.011 - 0.022 * v + 0.014 * (u - 0.5)]
  }
  panel(g, p.webbing, strap, 0.106, 0.023, 10, 1, 0.006)
  for (const v of [0.214, 0.786]) tape(g, rider ? edge : sole, strap, [0.075, v], [0.925, v], 0.054, 0.001, 12)
  if (rider) {
    const catchPlate = inset(strap, 0.336, 0.562, -0.051, 1.051, 0.0035)
    panel(g, p.edge, catchPlate, 0.027, 0.022, 3, 1, 0.004)
    panel(g, buckle, inset(catchPlate, 0.136, 0.864, 0.145, 0.855, 0.002), 0.018, 0.016, 2, 1, 0.0025)
    tape(g, p.edge, catchPlate, [0.345, 0.504], [0.655, 0.504], 0.156, 0.003, 2)
  }
  // All phalanx cuts stay in rest palm coordinates. Tailor subtracts the
  // existing joint offsets. The last point on each pad is the plant contact.
  for (const { root, name, end, tip, length, radius: r, spread } of fingers) {
    const [x, , z] = root, [a, , b] = tip
    g.at(name)
    g.cord(leather, [[x * 0.91, 0, z + 0.017], root, [x + spread * 0.31, 0.0005, z - length * 0.21],
      [a, 0, b + 0.004], [a, -0.001, b - 0.001]], [r, 1.06 * r, r, r * 0.95, r * 0.72], 8)
    const knuckle: Cut = (u, v, d) => {
      const t = 2 * u - 1
      return [x + spread * 0.35 * v + t * r * 0.89,
        r * (1.14 - 0.366 * t * t) + 0.005 * sin(v * PI) + d, z + 0.008 - 0.326 * length * v]
    }
    panel(g, p.shell, knuckle, 0.02, 0.029, 3, 3, 0.005)
    g.cord(sole, [[a, 0, b + 0.006], [a, 0, b + 0.002]], r + 0.0006, 8)
    g.at(end)
    g.oval(leather, tip, [r, r, r], 8, 4)
    g.cord(leather, [tip, [x + spread * 0.82, -0.004, z - length * 0.69],
      [x + spread, -0.011, z - length * 0.86], [x + spread, -0.019, z - length * 0.96],
      [x + spread, -0.025, z - length]], [r, r * 0.94, r * 0.88, r * 0.78, 0.0003], 8)
    g.cord(rider ? umber : p.webbing, [[a, 0.004, b - 0.002], [x + spread * 0.83, 0, z - length * 0.679],
      [x + spread, -0.01, z - length * 0.858]], [r * 0.54, r * 0.829, r * 0.65], 7)
  }
  g.at('thumbL')
  g.cord(leather, [
    [0.018, -0.009, -0.013], [0.041, -0.012, -0.019], [0.06, -0.018, -0.035],
    [0.07, -0.027, -0.056], [0.071, -0.034, -0.069], [0.069, -0.038, -0.076],
  ], [0.022, 0.018, 0.015, 0.013, 0.011, 0.0003], 8)
  g.cord(rider ? umber : p.webbing, [[0.046, -0.014, -0.023], [0.06, -0.017, -0.035],
    [0.066, -0.023, -0.049]], [0.011, 0.016, 0.011], 8)
  g.at('handL')
}

export function gloves(g: Tailor, kind: Kind) {
  const leather = kind === 'rider' ? hide(0x392e29) : graphite
  grip(g, kind, leather)
  check(g, kind, leather)
}
