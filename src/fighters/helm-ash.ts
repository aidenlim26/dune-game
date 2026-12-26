import { hide, metal, type Finish, type Section, type Tailor } from './tailor'
import { graphite, kit } from './wardrobe'

const { cos, sin, PI } = Math
const lens: Finish = [0x161918, 0.136, 0.52]
const rubber = hide(0x151616)
const iron = metal(0x373735)
const soot: Finish = [0x242628, 0.32, 0.34]
const arch: Section[] = [
  [0.006, 0.113, 0.145], [0, 0.143, 0.173], [-0.009, 0.146, 0.175],
  [-0.015, 0.145, 0.174], [-0.021, 0.127, 0.154],
]
const flange: Section[] = [[0, 0.144, 0.174], [-0.004, 0.146, 0.176]]

/** Ash Guard. The high point of the shell is behind the ears. Wide overlapping
 * segments close the pressure suit at the back. The ribs and split glass read
 * by their changing highlights even under a monochrome sun. */
export function ash(g: Tailor) {
  const p = kit.heavy
  g.shell(rubber, [
    [0.121, 0.053, 0.059], [0.077, 0.105, 0.121], [0.03, 0.118, 0.142],
    [-0.018, 0.121, 0.145], [-0.088, 0.103, 0.137], [-0.122, 0.092, 0.108],
    [-0.158, 0.089, 0.097], [-0.166, 0.058, 0.06],
  ], { sides: 22, exponent: 0.8 })
  g.shell(p.shell, [
    [0.146, 0.0001, 0.0002, 0, 0.054], [0.142, 0.046, 0.067, 0, 0.051],
    [0.133, 0.078, 0.109, 0, 0.045], [0.117, 0.106, 0.148, 0, 0.038],
    [0.096, 0.127, 0.17, 0, 0.029], [0.069, 0.139, 0.184, 0, 0.023],
    [0.048, 0.14, 0.187, 0, 0.019, 1.23], [0.039, 0.139, 0.184, 0, 0.019],
    [0.034, 0.127, 0.17, 0, 0.018, 0.48],
  ], {
    sides: 40, exponent: 0.88,
    deform(v, a, t) {
      const lateral = sin(a) ** 2
      // The central keels break up the long reflection on the back.
      v.y += 0.026 * lateral * t - 0.021 * t ** 4 * cos(a)
      const rib = (0.5 + 0.5 * cos(10 * a)) ** 3 * lateral
      v.x *= 1 + 0.052 * rib
      v.y += 0.007 * rib
      v.light *= 0.75 + 0.25 * rib
    },
  })
  // The rim at the rear of each plate turns in to overlap the next. The
  // final segment tapers into the collar without extending into the back.
  for (let j = 0; j < 4; j++) {
    const top = 0.056 - 0.042 * j
    const w = 0.142 - 0.0037 * j ** 2, d = 0.199 - 0.0065 * j ** 2
    const arc = 4.03 - 0.095 * j
    g.shell(j % 2 ? iron : soot, [
      [top + 0.023, w - 0.023, d - 0.029], [top - 0.012, w + 0.001, d],
      [top - 0.028, w, d - 0.004, 0, 0, 1.16], [top - 0.038, w - 0.006, d - 0.015],
      [top - 0.04, w - 0.022, d - 0.032, 0, 0, 0.45],
    ], {
      sides: 24, angle: PI, arc, exponent: 0.78,
      deform(v, a, t) {
        v.z += 0.019 * sin(a) ** 2 * (1 - t)
        v.y += 0.029 * cos(2 * a) + 0.01 * (1 - t)
        v.light *= 0.82 + 0.14 * cos(6 * a)
      },
    })
  }
  for (const s of [-1, 1]) {
    // A continuous polished aperture narrows as it wraps onto the temple.
    for (const rim of [true, false]) {
      g.panel(rim ? graphite : lens, 18, 8, 0.21, 0.098, (u, v) => {
        const x = s > 0 ? u : 1 - u
        const a = (rim ? 0.015 : 0.045) + x * (rim ? 1.374 : 1.313)
        const span = sin(PI * x) ** 0.65
        const z = 0.146 + 0.018 * sin(PI * v) + 0.011 * span - (rim ? 0.004 : 0)
        return {
          x: s * (0.126 + 0.012 * sin(PI * v) + 0.007 * span - (rim ? 0.004 : 0) - 0.037 * x ** 6) * sin(a),
          y: -0.021 + 0.057 * x + (0.047 + 0.05 * span + (rim ? 0.025 : 0)) * (0.5 - v),
          z: -z * cos(a),
          light: 1.07 - v * 0.49,
        }
      })
    }
    // Tapered lateral intakes. Every lip shares the same mould line
    // so it stays seated against the cheek through the turn of the jaw.
    for (let j = 0; j < 6; j++) {
      const a = 0.163 + j * 0.168
      const drop = 0.126 - 0.010 * j
      g.shell(j % 2 ? iron : p.shell, [
        [-0.017, 0.109, 0.149], [-0.04, 0.134, 0.161, 0, 0, 1.15],
        [-0.07, 0.136, 0.164], [-drop, 0.108, 0.143], [-drop - 0.012, 0.09, 0.119, 0, 0, 0.48],
      ], {
        angle: s * a, arc: 0.226, sides: 4, exponent: 0.81,
        deform(v, angle, t) {
          const rib = 0.5 + 0.5 * cos((s * angle - a) * 28)
          v.y += 0.051 * (1 - t) * j / 5
          v.z += 0.024 * t - 0.009 * rib
          v.x *= 1 + 0.07 * rib
          v.light *= 0.3 + 0.69 * rib
        },
      })
    }
    // Capture the ends of the gills inside a solid arch. Its flange
    // runs into the first rear plate just behind the glass.
    for (const lip of [false, true]) {
      g.shell(lip ? p.edge : iron, lip ? flange : arch, {
        sides: 13, angle: s * 0.718, arc: 1.37, exponent: 0.86,
        deform(v, angle) {
          const a = Math.abs(angle)
          v.y += 0.052 * sin(a) ** 2 - 0.042
          v.x *= 1 - 0.119 * (a / 1.45) ** 8
        },
      })
    }
  }
  // A rigid central spine carries the air inlet below the split lens.
  g.shell(soot, [
    [0.053, 0.015, 0.013, 0, -0.141], [0.029, 0.017, 0.021, 0, -0.149, 1.23],
    [-0.019, 0.011, 0.023, 0, -0.151], [-0.052, 0.025, 0.034, 0, -0.149],
    [-0.081, 0.026, 0.036, 0, -0.144, 0.91], [-0.12, 0.021, 0.028, 0, -0.124],
    [-0.142, 0.015, 0.017, 0, -0.098],
  ], { sides: 10, exponent: 1.37 })
  g.shell(rubber, [
    [-0.083, 0.052, 0.039, 0, -0.132], [-0.128, 0.044, 0.028, 0, -0.115],
    [-0.142, 0.037, 0.033, 0, -0.091],
  ], { exponent: 0.72, sides: 14 })
}
