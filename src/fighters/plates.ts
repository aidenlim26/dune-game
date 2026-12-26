import { cloth, hide, metal } from './tailor'
import type { Point, Tailor } from './tailor'
import { inset, panel, stud, tape, type Cut } from './harness'
import type { Kind } from '../shared'
import type { Palette } from './wardrobe'

const { abs, cos, sin, PI, max, min } = Math
const seal = hide(0x191b1e)
const thread = cloth(0xd6b480)
const burnished = metal(0x9d7955)
const clamp = (t: number) => min(1, max(0, t))
const rounded = (x: number) => Math.sign(x) * abs(x) ** 0.81

/** Shared rib cage under the pattern pieces. Angles start at the sternum.
 * The armholes slope inward to clear a raised blade. */
function body(angle: number, y: number, lift: number): Point {
  const rib = clamp((y - 0.122) / 0.212)
  const shoulder = clamp((y - 0.392) / 0.074)
  const w = 0.155 + 0.049 * rib - 0.032 * shoulder
  const d = 0.116 + 0.022 * rib - 0.024 * shoulder
  return [rounded(sin(angle)) * (w + lift), y, -rounded(cos(angle)) * (d + lift) - 0.007 * rib]
}

function lining(g: Tailor, p: Palette, lift: number) {
  g.panel(p.under, 24, 6, 1.11, 0.436, (u, v) => {
    const a = (u - 0.5) * 2 * PI
    const y = 0.463 - v * 0.434 - 0.023 * sin(a) ** 2 * (1 - v)
    const [x, , z] = body(a, y, lift)
    return { x, y, z, light: 0.71 + 0.13 * sin(v * 7) }
  }, true)
}

export function breastplate(g: Tailor, kind: Kind, p: Palette) {
  if (kind === 'guard') return carrier(g, p)
  lining(g, p, kind === 'heavy' ? 0.012 : 0)
  if (kind === 'heavy') return pressureHull(g, p)
  if (kind === 'captain') return corselet(g, p)
  pressureJacket(g, p)
}

/** A padded carrier with a rigid insert. The side buckles stay on the canvas
 * as the top corners of the insert turn in towards the collar. */
function carrier(g: Tailor, p: Palette) {
  const vest: Cut = (u, v, d) => body((u - 0.5) * PI * 2, 0.451 - 0.408 * v, 0.006 + d)
  panel(g, p.textile, vest, 1.116, 0.405, 32, 9, 0.009)
  const bib: Cut = (u, v, d) => {
    const t = 2 * u - 1
    const cut = clamp((0.38 - v) / 0.38)
    const corner = abs(t) ** 5
    const a = t * (0.848 - cut * 0.353 - 0.118 * v ** 3)
    const y = 0.453 - 0.216 * v - corner * (0.025 * (1 - v) - 0.029 * v)
    const keel = 0.021 * (1 - abs(t)) + 0.003 * sin(PI * v)
    return body(a, y, 0.029 + d + keel)
  }
  panel(g, seal, bib, 0.366, 0.215, 16, 8, 0.018)
  const insert = inset(bib, 0.018, 0.982, 0.01, 0.954, 0.009)
  panel(g, p.shell, insert, 0.353, 0.208, 16, 8, 0.013)
  // Narrow reinforcement strips turn down the chamfers. A small top latch
  // catches the collar while the corners leave the padded straps exposed.
  const latch: Cut = (u, v, d) => insert(0.5 + (u - 0.5) * (0.344 - v * 0.107),
    0.026 + v * 0.279 - 0.043 * abs(2 * u - 1), 0.007 + d)
  panel(g, p.edge, latch, 0.102, 0.059, 6, 3, 0.009)
  panel(g, p.webbing, inset(latch, 0.117, 0.883, 0.17, 0.87, 0.006), 0.081, 0.042, 6, 2, 0.006)
  panel(g, p.shell, inset(latch, 0.218, 0.782, 0.319, 0.69, 0.01), 0.057, 0.022, 4, 2, 0.005)
  for (const u of [0.108, 0.892]) {
    tape(g, p.edge, insert, [u, 0.12], [u, 0.83], 0.013, 0.002, 8)
    stud(g, p.edge, insert(u, 0.878, 0.002), 0.006, 1.5 * (u - 0.5))
  }
  const stamp = inset(insert, 0.194, 0.361, 0.533, 0.791, 0.002)
  for (let i = 0; i < 3; i++) {
    const u = 0.157 + 0.258 * i
    tape(g, i ? p.webbing : p.red, stamp, [u, 0.06], [u + 0.169, 1], 0.145, 0.002, 4)
  }
  for (const s of [-1, 1]) {
    const yoke: Cut = (u, v, d) => {
      const a = s * (0.673 + 0.354 * v) + (u - 0.5) * 0.332
      return body(a, 0.463 - v * 0.218, d + 0.027 + 0.012 * (1 - v))
    }
    panel(g, p.lining, yoke, 0.067, 0.226, 4, 7, 0.016)
    for (const u of [0.118, 0.882]) tape(g, p.textile, yoke, [u, 0.111], [u, 0.9], 0.036, 0.0014, 8)
    const lock = inset(yoke, -0.055, 1.055, 0.382, 0.664, 0.007)
    panel(g, seal, lock, 0.068, 0.063, 3, 3, 0.009)
    panel(g, p.edge, inset(lock, 0.181, 0.819, 0.148, 0.855, 0.007), 0.043, 0.044, 3, 2, 0.006)
    tape(g, p.shell, lock, [0.272, 0.543], [0.728, 0.543], 0.135, 0.01)
    const side: Cut = (u, v, d) => body(1.72 * s + (u - 0.5) * 1.305,
      0.297 - 0.187 * v - 0.03 * sin(PI * u), d + 0.02)
    panel(g, p.lining, side, 0.202, 0.183, 8, 4, 0.014)
    for (let j = 0; j < 3; j++) {
      const strip = inset(side, -0.112, 1.112, 0.109 + j * 0.291, 0.295 + j * 0.291, 0.006)
      panel(g, p.textile, strip, 0.253, 0.035, 10, 1, 0.006)
      for (const u of [0.224, 0.499, 0.774]) {
        tape(g, p.lining, strip, [u, 0.13], [u, 0.87], 0.015, 0.0013, 1)
      }
    }
  }
  // Two unconnected abdominal leaves tuck under the lower breastplate.
  for (let j = 0; j < 2; j++) {
    const leaf: Cut = (u, v, d) => {
      const t = 2 * u - 1
      const y = 0.266 - j * 0.077 - v * 0.098 + t ** 4 * (0.016 + 0.021 * v)
      return body(t * (0.984 - 0.074 * j), y, 0.018 + d + v * 0.015 + (1 - abs(t) ** 1.6) * 0.016)
    }
    panel(g, p.shell, leaf, 0.332, 0.098, 16, 4, 0.013)
    tape(g, p.edge, leaf, [0.074, 0.82], [0.926, 0.82], 0.048, 0.002, 16)
  }
}

/** The dark suit has a continuous flexible waist. A single row of vertices
 * at the crown of each fold catches the grazing light through the shell. */
function pressureHull(g: Tailor, p: Palette) {
  g.panel(p.webbing, 32, 32, 1.14, 0.249, (u, v) => {
    const a = (u - 0.5) * 2 * PI
    const y = 0.317 - v * 0.248 - 0.059 * cos(a) ** 4 * (1 - 0.54 * v)
    const ridge = sin(v * PI * 8) ** 2
    const [x, , z] = body(a, y, 0.014 + 0.011 * ridge)
    return { x, y, z, light: 0.57 + 0.61 * ridge }
  }, true)
  // The flared shoulder leaves rotate into the rear cowling. Under them the
  // sternum is a slotted pressure valve with progressively shorter louvers.
  for (const s of [-1, 1]) {
    const wing: Cut = (u, v, d) => {
      const t = s > 0 ? u : 1 - u
      const a = 0.147 + 0.046 * sin(v * PI) + t * (2.803 - 0.413 * (1 - v) ** 2)
      const front = max(0, cos(a)), back = max(0, -cos(a))
      const y = 0.466 - 0.18 * v - 0.03 * sin(a) ** 2 * (1 - v)
        - v * (0.088 * front ** 3 + 0.061 * back ** 3)
      const ramp = 0.022 + 0.009 * sin(PI * v) + 0.023 * front ** 4 + 0.019 * back ** 4
      return body(s * a, y, d + ramp)
    }
    panel(g, seal, wing, 0.571, 0.252, 19, 7, 0.024)
    const shell = inset(wing, 0.007, 0.993, 0, 0.94, 0.009)
    panel(g, p.shell, shell, 0.555, 0.224, 19, 8, 0.016)
    // A broad raised leading edge curves from the collar to the lower tip.
    const chine: Cut = (u, v, d) => {
      const t = s > 0 ? u : 1 - u
      const a = 0.012 + t * (0.327 - 0.267 * v) + 0.011 * sin(v * PI)
      const lift = 0.007 + 0.009 * sin(PI * t) * sin(PI * v)
      return shell(s > 0 ? a : 1 - a, 0.058 + 0.913 * v + 0.082 * t * (1 - v), d + lift)
    }
    panel(g, p.shell, chine, 0.127, 0.227, 7, 8, 0.011)
    const stop = s > 0 ? 0.061 : 0.939
    tape(g, p.edge, chine, [stop, 0.129], [stop, 0.878], 0.035, 0.002, 9)
    const manifold: Cut = (u, v, d) => {
      const t = s > 0 ? u : 1 - u
      const a = 0.739 + 0.151 * t - 0.05 * v
      return shell(s > 0 ? a : 1 - a, 0.138 + 0.699 * v + t * 0.072, 0.008 + d)
    }
    panel(g, seal, manifold, 0.084, 0.156, 5, 5, 0.009)
    for (let i = 0; i < 5; i++) {
      const y = 0.092 + 0.171 * i
      panel(g, p.shell, inset(manifold, 0.06, 0.94, y, y + 0.106, 0.007), 0.07, 0.017, 4, 1, 0.009)
    }
    // The lower scutes slot behind the shell and close around the waist.
    for (let i = 0; i < 2; i++) {
      const scute: Cut = (u, v, d) => {
        const t = s > 0 ? u : 1 - u
        const a = 0.627 + 0.082 * v + t * 1.779
        const y = 0.27 - 0.084 * i - 0.098 * v - 0.055 * cos(a) ** 2
        return body(s * a, y, 0.027 + 0.008 * v + d)
      }
      panel(g, p.shell, scute, 0.356, 0.122, 12, 3, 0.013)
      const u = s > 0 ? 0.143 : 0.857
      tape(g, seal, scute, [u, 0.249], [u, 0.825], 0.059, 0.002, 3)
    }
  }
  for (const a of [0, PI]) {
    const spine: Cut = (u, v, d) => {
      const t = u * 2 - 1
      const w = a ? 0.323 - 0.16 * v : 0.139 + 0.024 * sin(v * PI) - 0.045 * v ** 3
      const y = 0.457 - (a ? 0.352 : 0.281) * v + t * t * 0.022 * v
      return body(a + t * w, y, (a ? 0.062 : 0.064) + d - 0.021 * v ** 2)
    }
    panel(g, seal, spine, 0.122, 0.288, 6, 9, 0.029)
    const count = a ? 7 : 5
    for (let i = 0; i < count; i++) {
      const v = 0.13 + 0.80 * i / count
      const slot = inset(spine, 0.131, 0.869, v, v + 0.575 / count, 0.009)
      panel(g, p.shell, slot, 0.059, 0.031, 4, 2, 0.009)
      if (!i) tape(g, a ? p.edge : p.red, slot, [0.155, 0.55], [0.845, 0.55], 0.133, 0.002, 4)
    }
  }
}

/** A turned lip covers the edge of the next course. The paired laces have
 * their own rounded section with dark ends where they enter the plate. */
export function lamella(
  g: Tailor, p: Palette, face: Cut, width: number, height: number, cols: number, ties: number[], last: boolean,
) {
  const scale: Cut = (u, v, d) => face(u, v, 0.005 + 0.012 * v + d)
  panel(g, p.shell, scale, width, height, cols, 2, 0.009)
  tape(g, last ? p.edge : p.webbing, scale, [0.026, 0.814], [0.974, 0.814],
    last ? 0.091 : 0.059, 0.0016, cols + 2)
  const offset = 0.006 / width
  for (const x of ties) {
    for (const s of [-1, 1]) {
      g.panel(last ? p.edge : p.textile, 2, 3, 0.009, height * 0.706, (u, v) => {
        const a = x + offset * ((u - 0.5) * 1.54 + s * (1.681 - v * 1.107))
        const bow = sin(PI * v), crown = sin(PI * u)
        const [px, y, z] = scale(a, 0.078 + 0.72 * v, 0.006 * bow + 0.003 * crown - 0.002)
        return { x: px, y, z, light: 0.52 + 0.36 * bow + 0.398 * crown }
      })
    }
  }
}

function corselet(g: Tailor, p: Palette) {
  const cuirass: Cut = (u, v, d) => {
    const a = (u - 0.5) * PI * 2
    const y = 0.44 - 0.354 * v - 0.024 * cos(a) ** 6 + 0.015 * sin(a) ** 4 * v
    return body(a, y, d + 0.009 + 0.012 * sin(v * PI) - 0.034 * max(0, cos(a)) ** 2 * (1 - clamp(v * 2)))
  }
  panel(g, p.lining, cuirass, 1.194, 0.367, 32, 6, 0.01)
  const ties = [0.083, 0.201, 0.348, 0.398, 0.451, 0.549, 0.602, 0.652, 0.799, 0.917]
  for (let i = 0; i < 6; i++) {
    const start = i / 6
    lamella(g, p, inset(cuirass, 0, 1, start, start + 0.193), 1.198, 0.07, 32, ties, i === 5)
  }
  // Clear the neck wrap with two raised leather suspension tabs.
  for (const s of [-1, 1]) {
    const tab: Cut = (u, v, d) => {
      const a = 0.5 + s * (0.141 - 0.029 * v) + 0.046 * (u - 0.5)
      return cuirass(a, 0.071 + v * 0.367 - 0.053 * (u * 2 - 1) ** 2 * v, 0.03 + d)
    }
    panel(g, p.webbing, tab, 0.059, 0.145, 4, 6, 0.012)
    tape(g, p.edge, tab, [0.106, 0.659], [0.894, 0.659], 0.06, 0.002)
    stud(g, p.edge, tab(0.5, 0.787, 0.002), 0.011, 0.706 * s)
  }
}

function pressureJacket(g: Tailor, p: Palette) {
  const placket: Cut = (u, v, d) => body((u - 0.5) * 0.473, 0.334 - 0.313 * v, 0.019 + d)
  panel(g, seal, placket, 0.102, 0.295, 6, 8, 0.013)
  panel(g, p.shell, inset(placket, 0.358, 0.642, 0.032, 0.966, 0.004), 0.028, 0.263, 2, 8, 0.005)
  for (const u of [0.224, 0.776]) {
    tape(g, burnished, placket, [u, 0.09], [u, 0.916], 0.042, 0.002, 9)
  }
  // The sun cover opens over a dark, ribbed bladder. Pleats and channels
  // run on the bias from the sternum towards the upper back.
  for (const s of [-1, 1]) {
    const jacket: Cut = (u, v, d) => {
      const t = s > 0 ? u : 1 - u
      const a = s * (0.249 - 0.102 * v + t * 2.889)
      const y = 0.454 - v * 0.391 - 0.041 * max(0, cos(a)) ** 3
      return body(a, y, d + 0.009 + 0.009 * sin(PI * v))
    }
    panel(g, p.shell, jacket, 0.527, 0.374, 18, 8, 0.011)
    for (let i = 0; i < 7; i++) {
      const v = 0.212 + 0.105 * i
      const end = 0.626 - 0.014 * i
      const rib = s > 0 ? inset(jacket, 0.017, end, v, v + 0.092)
        : inset(jacket, 1 - end, 0.983, v, v + 0.092)
      const pad: Cut = (u, v, d) => rib(u, v, 0.007 + 0.004 * sin(v * PI) + d)
      panel(g, i % 3 === 0 ? hide(0x544d43) : hide(0x4b463f), pad, 0.269, 0.032, 9, 2, 0.009)
    }
    const stay: Cut = (u, v, d) => {
      const a = s * (1.168 - 0.418 * v) + (u - 0.5) * (0.428 - 0.121 * v)
      const y = 0.417 - 0.37 * v + 0.022 * (u - 0.5) * s
      return body(a, y, 0.023 + 0.013 * sin(v * PI) + d)
    }
    panel(g, p.lining, stay, 0.068, 0.359, 4, 10, 0.013)
    const strip = inset(stay, 0.119, 0.881, 0.064, 0.963, 0.005)
    panel(g, p.webbing, strip, 0.05, 0.327, 3, 8, 0.005)
    for (const u of [0.089, 0.911]) tape(g, thread, strip, [u, 0.109], [u, 0.914], 0.042, 0.0015, 12)
    const clasp = inset(strip, -0.128, 1.128, 0.302, 0.476, 0.007)
    panel(g, seal, clasp, 0.068, 0.059, 3, 2, 0.007)
    tape(g, burnished, clasp, [0.129, 0.723], [0.871, 0.723], 0.112, 0.002)
    stud(g, p.edge, clasp(0.5, 0.35, 0.004), 0.008, s * 0.91)
  }
}
