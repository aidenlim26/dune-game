import { brass, graphite, kit } from './wardrobe'
import { hide, metal, type Finish, type Point, type Tailor } from './tailor'
import { inset, panel, stud, tape, type Cut } from './harness'

const { PI, cos, sin } = Math
const p = kit.captain
const lacquer: Finish = [0x481910, 0.264, 0.29]
const ink: Finish = [0x231f22, 0.287, 0.45]
const red = hide(0x952d20)
const darkGold = metal(0x9f5b30)
const obsidian: Finish = [0x16161a, 0.15, 0.28]

/** A folded crest with a narrow, polished bevel. Its edges turn back into
 * the crown. The crescent shape leaves the rank paint on the bowl exposed. */
function crest(g: Tailor, s: number) {
  const vane: Cut = (u, v, d) => {
    const t = s > 0 ? u : 1 - u
    const width = 0.039 * (1 - t ** 3) + 0.004
    const x = 0.011 + 0.164 * t - width * (1 - v) * (0.35 + 0.47 * t)
    const y = 0.071 + 0.037 * t + 0.128 * t ** 2 + (1 - v) * width
    return [s * x, y, -0.157 + 0.084 * t * t + 0.016 * v - d]
  }
  panel(g, p.edge, vane, 0.215, 0.036, 10, 2, 0.006)
  panel(g, darkGold, inset(vane, 0, 1, 0.28, 0.84, 0.0018), 0.21, 0.034, 10, 1, 0.002)
  tape(g, brass, vane, [0, 0.2], [1, 0.2], 0.116, 0.0018, 12)
}

function neckGuard(g: Tailor) {
  // Nested iron lames over a recessed red binding. Increase the overlap at
  // the shoulder and turn the last course down to avoid exposing the lining.
  for (let j = 0; j < 5; j++) {
    const width = 0.141 + j * 0.012
    const y = 0.047 - 0.04 * j
    const side = (v: { y: number, z: number }, a: number) => {
      v.y += 0.024 * cos(a) + 0.012 * sin(a) ** 2
      v.z += 0.006 * j * sin(a) ** 2
    }
    const cut = { arc: 4.35 - 0.088 * j, angle: PI, sides: 22, deform: side }
    g.shell(j === 4 ? lacquer : ink, [
      [y + 0.032, width - 0.022, width - 0.006], [y, width, width + 0.02],
      [y - 0.023, width + 0.012, width + 0.027, 0, 0, 1.13],
      [y - 0.029, width + 0.01, width + 0.026],
      [y - 0.031, width - 0.001, width + 0.014, 0, 0, 0.5],
    ], cut)
    g.shell(j === 0 || j === 4 ? p.edge : darkGold, [
      [y - 0.021, width + 0.012, width + 0.028],
      [y - 0.025, width + 0.013, width + 0.029, 0, 0, 1.16],
    ], cut)
    // Three pairs of tied boards stay visible along the nape on a turn.
    if (j === 4) continue
    for (const a of [-1.55, -0.8, -0.165, 0.165, 0.8, 1.55]) {
      const lace = (t: number, lift: number): Point => {
        const x = -(width + lift) * sin(a), z = (width + lift + 0.018) * cos(a)
        const v = { y: y - t * 0.04, z: z + 0.006 * t * sin(a) ** 2 }
        side(v, PI + a)
        return [x, v.y, v.z]
      }
      g.cord(red, [lace(0, -0.002), lace(0.4, 0.014), lace(0.64, 0.015), lace(1, 0.012)], 0.004, 4)
    }
  }
  for (const s of [-1, 1]) {
    // The forward corners fold back into wings raised above the eye slot.
    const wing: Cut = (u, v, d) => {
      const t = s > 0 ? u : 1 - u
      const rise = t * t * (1 - v)
      return [
        s * (0.106 + t * (0.088 - 0.031 * v) + d * 0.32),
        0.066 + 0.063 * rise - 0.106 * v + 0.025 * t,
        -0.089 + 0.043 * t + 0.012 * v - 0.041 * sin(t * PI) - d,
      ]
    }
    panel(g, p.edge, wing, 0.099, 0.105, 7, 3, 0.008)
    panel(g, lacquer, inset(wing, 0.07, 0.93, 0.065, 0.934, 0.0025), 0.092, 0.094, 6, 3, 0.003)
    const pivot = wing(0.5, 0.62, 0.004)
    stud(g, brass, pivot, 0.016, s * 0.46)
    stud(g, ink, wing(0.5, 0.62, 0.013), 0.009, s * 0.46)
  }
}

function mask(g: Tailor) {
  // A broad lacquered half-mask sits below the sunken brow. Its cheek
  // plane pulls up and back into the hinges. The bridge projects farther
  // than the chin and clears the recessed mouth.
  g.shell(obsidian, [
    [0.047, 0.108, 0.123], [0.022, 0.118, 0.131], [-0.014, 0.107, 0.123],
  ], { sides: 18, arc: 3.25, exponent: 0.81 })
  g.shell(ink, [
    [0.021, 0.096, 0.12], [-0.021, 0.101, 0.133], [-0.047, 0.096, 0.134],
    [-0.084, 0.082, 0.123], [-0.113, 0.062, 0.108], [-0.139, 0.031, 0.081],
  ], { sides: 16, exponent: 0.81 })
  for (const s of [-1, 1]) {
    const cheek: Cut = (u, v, d) => {
      const t = s > 0 ? u : 1 - u
      const a = 0.174 + 1.19 * t + 0.13 * v
      const ridge = 0.013 * sin(PI * v)
      return [
        s * (0.109 - 0.025 * v + d + ridge) * sin(a),
        -0.021 + 0.061 * t - v * (0.089 - 0.012 * t),
        -(0.141 - 0.014 * v + d + ridge) * cos(a) - 0.017 * v,
      ]
    }
    panel(g, lacquer, cheek, 0.145, 0.093, 9, 4, 0.005)
    panel(g, ink, inset(cheek, 0, 1, 0.433, 1, 0.003), 0.145, 0.051, 9, 1, 0.004)
    tape(g, p.edge, cheek, [0, 0.077], [1, 0.077], 0.038, 0.002, 9)
    tape(g, darkGold, cheek, [0, 0.84], [1, 0.84], 0.042, 0.004, 9)
    g.cord(red, [
      [s * 0.114, -0.008, -0.044], [s * 0.111, -0.04, -0.056],
      [s * 0.079, -0.102, -0.089], [s * 0.035, -0.128, -0.092],
      [s * 0.014, -0.125, -0.085],
    ], [0.006, 0.009, 0.008, 0.007, 0.004])
  }
  g.shell(lacquer, [
    [0.019, 0.007, 0.01, 0, -0.123], [-0.016, 0.016, 0.026, 0, -0.127],
    [-0.036, 0.034, 0.03, 0, -0.132, 0.95], [-0.048, 0.039, 0.029, 0, -0.135, 1.26],
    [-0.059, 0.035, 0.019, 0, -0.126, 0.44],
  ], { sides: 10, exponent: 1.15 })
  g.shell(lacquer, [
    [-0.073, 0.044, 0.012, 0, -0.125], [-0.08, 0.052, 0.027, 0, -0.116, 1.14],
    [-0.116, 0.042, 0.027, 0, -0.104], [-0.127, 0.033, 0.023, 0, -0.089],
  ], { sides: 12, exponent: 0.76 })
}

/** Vermilion Court. A fluted iron bowl, swept brim and gilded vanes. */
export function court(g: Tailor) {
  g.oval(graphite, [0, 0, 0.008], [0.104, 0.14, 0.12], 14, 9)
  g.shell(p.shell, [
    [0.198, 0.002, 0.002, 0, 0.015], [0.189, 0.038, 0.042, 0, 0.012],
    [0.16, 0.077, 0.085, 0, 0.01], [0.111, 0.11, 0.122, 0, 0.008],
    [0.065, 0.127, 0.136, 0, 0.008], [0.037, 0.13, 0.14, 0, 0.008, 0.84],
  ], {
    sides: 56,
    deform(v, a, t) {
      const flute = Math.max(0, cos(a * 14))
      const ridge = 0.008 * flute * sin(PI * t)
      v.x += ridge * sin(a)
      v.z -= ridge * cos(a)
      v.light *= 0.67 + 0.55 * flute
    },
  })
  g.shell(darkGold, [
    [0.201, 0.001, 0.001, 0, 0.012], [0.2, 0.027, 0.032, 0, 0.012],
    [0.187, 0.042, 0.045, 0, 0.012, 1.13], [0.182, 0.039, 0.045, 0, 0.012],
  ], { sides: 16 })
  neckGuard(g)
  mask(g)
  const brim = {
    sides: 26, arc: 3.38,
    deform(v: { y: number }, a: number) { v.y += 0.026 * sin(a) ** 2 },
  }
  g.shell(ink, [
    [0.085, 0.106, 0.118], [0.052, 0.147, 0.171],
    [0.036, 0.158, 0.182, 0, 0, 1.18], [0.029, 0.154, 0.176],
    [0.035, 0.119, 0.123, 0, 0, 0.35],
  ], brim)
  g.shell(p.edge, [
    [0.042, 0.155, 0.18], [0.036, 0.159, 0.183], [0.03, 0.157, 0.18],
  ], brim)
  g.shell(ink, [
    [0.043, 0.123, 0.141], [0.024, 0.114, 0.137, 0, 0, 0.73],
    [0.014, 0.104, 0.121, 0, 0, 0.58],
  ], {
    sides: 18, arc: 3.12, exponent: 0.8,
    deform(v, a) { v.y += 0.03 * sin(a) ** 2 },
  })
  for (const s of [-1, 1]) crest(g, s)
  g.case(darkGold, [0, 0.091, -0.145], [0.027, 0.027, 0.017], 0, PI / 4)
  g.case(ink, [0, 0.091, -0.162], [0.019, 0.019, 0.004], 0, PI / 4)
  stud(g, brass, [0, 0.091, -0.166], 0.009, 0)
  stud(g, darkGold, [0, -0.12, -0.108], 0.014, 0)
}
