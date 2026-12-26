import { MathUtils } from 'three'
import { kit } from './wardrobe'
import { cloth } from './tailor'
import type { Finish, Part, Tailor } from './tailor'

export const lengths = { cloth: 1.025, tail: 0.873 }
type Chain = keyof typeof lengths
type Cut = 'rider' | 'heavy'
const { sin, cos, exp } = Math
const ease = MathUtils.smoothstep

function falloff(x: number, width: number) {
  return exp(-(x * x) / (width * width))
}

// A pulled pleat has a deep narrow throat with a softer roll on one side.
// Offset the two so the light breaks at the lip of the fold.
function pleat(x: number, width: number) {
  return 0.7 * falloff(x - width, width * 1.42) - falloff(x, width * 0.63)
}

// Repeatable irregularity in worn yarn and stitch lengths.
function thread(u: number) {
  return 0.5 + 0.5 * sin(157.7 * u + 31.2 * cos(u * 156))
}

function point(chain: Chain, x: number, y: number, z: number, light: number) {
  const span = Math.max(0, Math.min(5, -5 * y / lengths[chain]))
  const i = Math.min(4, Math.floor(span))
  return { x, y, z, light: Math.max(0.12, light), joint: (chain + i) as Part, blend: span - i }
}

type Surface = (u: number, v: number) => ReturnType<typeof point>

/** Cut on the bias. Narrow tears affect only the last few centimetres so
 * that the weave above them keeps running along the grain. */
function hem(u: number, lord: boolean, tail: boolean) {
  const cut = tail ? 0.77 + 0.148 * u + 0.028 * sin(9 * u)
    : lord ? 0.917 - 0.079 * (u * 2 - 1) ** 2
      : 0.795 - 0.304 * u + 0.076 * sin(4.36 * u - 0.83) + 0.024 * sin(12 * u)
  const wear = tail ? -0.076 * falloff(u - 0.58, 0.046)
    : -0.071 * falloff(u - 0.205, 0.017) - 0.04 * falloff(u - 0.707, 0.021)
      - 0.022 * falloff(u - 0.245, 0.039)
  return { cut, wear: (lord ? 0.31 : 1) * (wear + 0.018 * (thread(u) - 0.5) + 0.008 * sin(u * 36)) }
}

function cloak(u: number, v: number, lord: boolean) {
  const { cut, wear } = hem(u, lord, false)
  const t = v * cut + v ** 6 * wear
  const w = 2 * u - 1, shoulder = 1 - ease(t, 0.087, 0.4)
  const width = 0.174 + 0.052 * ease(t, 0, 0.135) + 0.027 * ease(t, 0.18, 0.7)
  const x = w * width - 0.055 * t + 0.022 * sin(t * 8.6 - u * 3.2) * t
    + w ** 9 * (0.014 * sin(t * 16) + 0.004 * sin(t * 35))
  const y = -0.117 - t * lengths.cloth + 0.011 * w * w * shoulder
  // Uneven gathers at the shoulder fan out and flatten at different rates.
  // The lower crossfold cuts across them as the wind lifts the long corner.
  const s = u + 0.033 * sin(6.7 * t + u * 4) + 0.008 * sin(14 * t - 6 * u)
  const diagonal = t + u * 0.29 - 0.054 * cos(5 * u - t * 7)
  const folds = 0.032 * pleat(s - 0.11 + 0.07 * t, 0.06)
    + (0.019 + 0.012 * cos(t * 9)) * pleat(s - 0.237 - 0.096 * t, 0.042)
    + 0.038 * pleat(s - 0.454 + 0.087 * t, 0.079)
    + (0.027 - 0.015 * t) * pleat(s - 0.584 - 0.074 * t, 0.036)
    + 0.037 * pleat(s - 0.765 + 0.059 * t, 0.067)
    + 0.018 * pleat(s - 0.884 - 0.07 * t, 0.039)
    + 0.025 * pleat(diagonal - 0.51, 0.064) * sin(Math.PI * u)
    + 0.013 * pleat(diagonal - 0.742 - 0.09 * w, 0.038) * falloff(u - 0.39, 0.36)
    + 0.004 * sin(83 * s + 13 * t) + 0.002 * cos(128 * s - 19 * t)
  const edge = Math.min(u, 1 - u)
  const depth = folds * (0.61 + 0.39 * ease(t, 0.01, 0.226))
  // Turn the weapon-side edge over the jacket's shoulder hose.
  const turn = Math.max(0, w) ** 2 * ease(t, 0, 0.035) * (1 - ease(t, 0.077, 0.23))
  const z = 0.002 - 0.033 * ease(t, 0.082, 0.37) + 0.057 * turn
    - w * w * (0.012 + 0.092 * shoulder) - 0.031 * w ** 6 * (1 - ease(t, 0, 0.111)) + depth
    + 0.024 * sin(13.5 * t + u * 3) * t - 0.014 * falloff(edge, 0.029)
  const light = 0.96 + folds * 9.5 + 0.048 * sin(116 * s - 24 * t)
    - 0.51 * (1 - ease(t + 0.12 * w * w + 0.036 * w, 0.108, 0.186)) - 0.19 * falloff(edge, 0.028)
    + 0.17 * ease(v, 0.82, 1) * thread(u)
  return point('cloth', x, y, z, light)
}

// A loose end of the shoulder wrap runs across the back on its own chain.
function wrap(u: number, v: number, lord: boolean) {
  const { cut, wear } = hem(u, lord, true)
  const t = v * cut + v ** 6 * wear
  const w = 2 * u - 1
  const s = u + 0.09 * sin(8 * t + 2 * u) - t * 0.18
  const fold = 0.017 * pleat(s - 0.19, 0.127) + 0.012 * pleat(s - 0.37, 0.089)
    + 0.018 * pleat(s - 0.655, 0.148) + 0.004 * sin(39 * s - t * 3)
  const x = 0.078 - 0.138 * t + 0.031 * sin(7 * t + 0.46) + w * (0.036 + 0.037 * sin(t * 3.7))
  const y = -0.109 - 0.738 * t
  const z = 0.026 + 0.031 * ease(t, 0.053, 0.16) + 0.035 * ease(t, 0.32, 0.65) + fold
    - w * 0.024 * cos(t * 6.6) + 0.012 * sin(16 * t) * t
  const light = 1.04 + 14 * fold + 0.14 * sin(4 * t) - 0.26 * w ** 8 - 0.68 * (1 - ease(t, 0.082, 0.19))
  return point('tail', x, y, z, light)
}

/** A shorter, turned-over section bridges the shoulder blades. Its draped
 * lower lip hides the two attachments and casts a shadow on the gathers. */
function yoke(u: number, v: number) {
  const w = 2 * u - 1, arch = 1 - w * w
  const drop = 0.081 + 0.107 * arch - 0.042 * w + 0.019 * sin(7 * u - 0.74)
  const x = w * (0.128 + 0.076 * ease(v, 0, 0.72)) - 0.009 * v
  const s = v + (0.088 * w + 0.083 * sin(5 * u + v)) * sin(Math.PI * v)
  const fold = 0.021 * pleat(s - 0.19, 0.143) + 0.023 * pleat(s - 0.435 - 0.12 * w, 0.095)
    + 0.017 * pleat(s - 0.707 + 0.078 * sin(u * 5), 0.086)
    + 0.011 * pleat(s - 0.872 + 0.115 * w, 0.055) * falloff(w - 0.36, 0.68)
    - 0.015 * falloff(u + v * 0.14 - 0.372, 0.028) * falloff(v - 0.43, 0.33)
    + 0.006 * sin(36 * s + 6 * u) + 0.003 * cos(15 * s - 31 * u)
  const y = 0.042 - 0.054 * w * w - drop * v ** 1.27 + fold * cos(1.57 * v)
  const z = -0.173 + 0.224 * (1 - (1 - v) ** 3) - (0.151 - 0.044 * v) * w * w
    + fold * sin(1.57 * v) - 0.084 * w ** 8 * ease(v, 0.3, 0.88) - 0.008 * ease(v, 0.934, 1)
  return point('cloth', x, y, z, 0.97 + 16 * fold - 0.27 * ease(v, 0.938, 1) - 0.39 * (1 - ease(v, 0.13, 0.33)))
}

// The woven edging turns back under the top layer. Its first row reuses
// every point on the lip, including the exact weights of the cloth chain.
function binding(g: Tailor, cols: number, mat: Finish) {
  g.panel(mat, cols, 4, 0.54, 0.036, (u, v) => {
    const a = yoke(1 - u, 1)
    const dy = 0.013 * sin(v * 1.93)
    const dz = 0.002 * sin(Math.PI * v * 2) - 0.02 * v ** 4
    const shade = 0.94 + 0.38 * sin(v * 5.1) - 0.26 * v + 0.09 * thread(u)
    return point('cloth', a.x, a.y - dy, a.z + dz, shade)
  })
  // A line of short, sun-bleached pick stitches follows the folded binding.
  const yarn = cloth(0x615d54)
  for (let i = 1; i < cols - 1; i++) {
    const a = yoke(1 - i / cols, 1), b = yoke(1 - (i + 1) / cols, 1)
    const wear = thread(i / cols)
    g.panel(yarn, 1, 1, 0.007, 0.002, (u, v) => {
      const f = 0.15 + (0.39 + wear * 0.32) * u
      const x = a.x + (b.x - a.x) * f
      const y = a.y + (b.y - a.y) * f - 0.0047 - v * 0.0022
      const z = a.z + (b.z - a.z) * f + 0.0026
      return point('cloth', x, y, z, 0.68 + 0.49 * wear)
    })
  }
}

// Turn a narrow selvage along the hanging edge and catch light on its ridge.
function selvage(g: Tailor, chain: Chain, panel: Surface, rows: number, mat: Finish) {
  g.panel(mat, 3, rows, 0.015, lengths[chain], (u, v) => {
    const a = panel(0, v)
    const r = (chain === 'cloth' ? 0.007 : 0.004) * (1 - 0.86 * ease(v, 0.897, 1))
    return point(chain, a.x - r * sin(2.44 * u), a.y, a.z - r * u * u,
      0.73 + 0.54 * sin(Math.PI * u) + 0.11 * thread(v))
  })
}

// Tear small bunches of warp yarn out of the actual tessellated edge. Roots
// interpolate adjacent hem vertices so thin threads don't hover over creases.
function fringe(g: Tailor, chain: Chain, panel: Surface, cols: number, mat: Finish, scale: number) {
  for (let i = 0; i < cols; i++) {
    const a = panel(i / cols, 1), b = panel((i + 1) / cols, 1)
    const tuft = thread(i / cols)
    const count = 1 + Math.floor(tuft * 2.6)
    for (let j = 0; j < count; j++) {
      const seed = (i + 0.19 * j) / cols
      const r = thread(seed + 1.69), k = thread(seed + 0.788)
      const length = scale * (0.004 + 0.025 * tuft ** 2 + 0.012 * r)
      const center = (j + 0.32 + 0.31 * k) / count
      g.panel(mat, 1, 2, 0.002, length, (u, v) => {
        const f = center + (0.5 - u) * (0.42 + 0.41 * r) * (1 - 0.89 * v) / count
        const x = a.x + (b.x - a.x) * f + length * v * (k * 0.58 - 0.42)
        const y = a.y + (b.y - a.y) * f - length * v + (1 - v) * 0.003
        const z = a.z + (b.z - a.z) * f + length * v * (r - v * 0.69)
        return point(chain, x, y, z, 0.58 + 0.56 * k + 0.14 * v)
      })
    }
  }
}

// Short paired shoulder ties leave the shaped back and spinal closures
// uncovered. Each half folds over the attachment and settles independently.
function ties(g: Tailor) {
  const p = kit.rider
  for (const chain of ['cloth', 'tail'] as const) {
    const tail = chain === 'tail'
    const fabric = tail ? p.lining : p.textile
    const cols = tail ? 16 : 28, rows = tail ? 24 : 37
    const surface: Surface = (u,v) => {
      const t = 2*u-1
      const y = -.023 - v*(tail ? .453 : .623) + .032*v*t + .013 * v**8 * thread(u)
      const twist = .7*v + .23 * sin(6.2*v)
      const w = (tail ? .025 : .05) * (.46 + .54*ease(v,0,.29))
      const x = -.101 + t*w*cos(twist) - .021*v + .011*sin(9*v) + (tail ? .034 : 0)
      const roll = .006*sin(17*u+.88*sin(3*v)) + .0037*cos(28*u-v*6.2)
      const z = -.113 + .099*ease(v, .006, .19) + roll + t*w*sin(twist)
        + (tail ? .013 : 0) + .007*v*sin(17*v)
      return point(chain,x,y,z,.73 + roll*29 + .14*sin(8*u+3*v) - .18*t**8)
    }
    g.panel(fabric,cols,rows,tail ? .055 : .11,tail ? .453 : .623,(u,v)=>surface(1-u,v))
    selvage(g,chain,surface,rows,p.lining)
    fringe(g,chain,surface,cols,fabric,.49)
  }
}

export function cutMantle(g: Tailor, kind: Cut) {
  g.at('cloth0')
  if (kind === 'rider') return ties(g)
  const p = kit.heavy
  for (const chain of ['cloth', 'tail'] as const) {
    const tail = chain === 'tail'
    const surface: Surface = (u,v) => {
      const cut = tail ? wrap(u,v,false) : cloak(u,v,false)
      // Both layers begin inside the shoulder roll, above the first free row.
      return point(chain, cut.x*.914, cut.y+.046, cut.z*.792, cut.light)
    }
    const cols = tail ? 20 : 58, rows = tail ? 24 : 32
    const mat = tail ? p.lining : p.textile
    g.panel(mat, cols, rows, tail ? .132 : .57, lengths[chain], (u, v) => surface(1 - u, v))
    selvage(g, chain, surface, rows, tail ? p.textile : p.lining)
    fringe(g, chain, surface, cols, mat, 1)
  }
  const cols = 36
  g.panel(p.textile,cols,22,.48,.312,(u,v)=>yoke(1-u,v))
  binding(g,cols,p.lining)
}
