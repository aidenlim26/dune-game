import { hide, type Finish, type Section, type Tailor } from './tailor'
import { graphite, kit, steel } from './wardrobe'
import { stud } from './harness'

const { cos, sin, PI } = Math
const smoke: Finish = [0x172126, 0.14, 0.41]
const rubber = hide(0x17171a)

/** The opaque front of the respirator faces down so blown sand cannot
 * collect in the intake. The cartridge seats inside a soft black gasket. */
function respirator(g: Tailor) {
  const p = kit.guard
  g.shell(p.shell, [
    [0.001, 0.014, 0.011, 0, -0.134], [-0.016, 0.036, 0.021, 0, -0.134, 1.23],
    [-0.063, 0.067, 0.038, 0, -0.128], [-0.082, 0.061, 0.036, 0, -0.129],
    [-0.122, 0.036, 0.028, 0, -0.106, 0.73], [-0.126, 0.016, 0.012, 0, -0.087],
  ], { sides: 16, exponent: 0.64 })
  g.shell(rubber, [
    [-0.026, 0.019, 0.008, 0, -0.151], [-0.033, 0.031, 0.011, 0, -0.156],
    [-0.077, 0.045, 0.012, 0, -0.159], [-0.111, 0.033, 0.015, 0, -0.134],
    [-0.121, 0.022, 0.01, 0, -0.117],
  ], { sides: 12, exponent: 0.49 })
  // Offset the flanges slightly. Their milled returns catch the light.
  for (let j = 0; j < 5; j++) {
    const y = -0.037 - 0.011 * j
    const z = -0.166 - 0.006 * sin(0.6 * j)
    const r = 0.026 + 0.003 * j
    g.shell(j === 0 ? p.edge : steel, [
      [y, r - 0.003, 0.005, 0, z + 0.004], [y - 0.004, r, 0.008, 0, z + 0.002, 1.22],
      [y - 0.006, r, 0.008, 0, z + 0.002], [y - 0.007, r - 0.003, 0.005, 0, z + 0.008, 0.42],
    ], { sides: 8, exponent: 0.43, arc: PI })
  }
}

/** Ivory Legion. A bone ceramic crown over a pressure hood, with a broad
 * single smoke lens that ends at the two bayonet locks on the temples. */
export function ivory(g: Tailor) {
  const p = kit.guard
  g.oval(graphite, [0, 0, 0.002], [0.118, 0.139, 0.12], 18, 11)
  // Flexible baffles below the jaw remain under the collar on a head turn.
  g.shell(rubber, [
    [-0.083, 0.091, 0.113], [-0.11, 0.114, 0.119], [-0.12, 0.104, 0.103],
    [-0.126, 0.11, 0.102, 0, 0, 1.17], [-0.134, 0.097, 0.094],
    [-0.141, 0.11, 0.098], [-0.155, 0.09, 0.092], [-0.17, 0.087, 0.086],
  ], { sides: 18 })
  g.shell(p.textile, [
    [0.091, 0.099, 0.118], [0.023, 0.129, 0.141], [-0.022, 0.133, 0.149],
    [-0.041, 0.126, 0.139, 0, 0, 0.6], [-0.056, 0.133, 0.144],
    [-0.087, 0.119, 0.137], [-0.097, 0.126, 0.136, 0, 0, 1.12],
    [-0.132, 0.107, 0.116], [-0.144, 0.084, 0.089],
  ], {
    sides: 21, angle: PI, arc: 4.01, wrinkle: 0.004,
    deform(v, a, t) { v.y += sin(3 * a + 6 * t) * 0.009 + 0.013 * cos(a) },
  })
  g.shell(p.shell, [
    [0.159, 0.0002, 0.0004, 0, 0.013], [0.157, 0.039, 0.053, 0, 0.012],
    [0.151, 0.059, 0.079, 0, 0.011], [0.143, 0.074, 0.094, 0, 0.011],
    [0.131, 0.09, 0.114, 0, 0.007], [0.116, 0.101, 0.128, 0, 0.004],
    [0.099, 0.112, 0.137, 0, 0.003],
    [0.082, 0.12, 0.144, 0, 0.003], [0.065, 0.126, 0.156, 0, 0.001, 1.18],
    [0.055, 0.128, 0.158, 0, 0.002], [0.048, 0.117, 0.139, 0, 0.002, 0.37],
  ], {
    sides: 36, exponent: 0.86,
    deform(v, a, t) { v.y -= t ** 4 * (0.043 * (1 - cos(a)) + 0.009 * cos(3 * a)) },
  })
  const glass: Section[] = [
    [0.069, 0.111, 0.132], [0.045, 0.122, 0.147], [0.007, 0.126, 0.153],
    [-0.032, 0.12, 0.146], [-0.055, 0.11, 0.129],
  ]
  for (const seal of [true, false]) {
    g.shell(seal ? rubber : smoke, glass, {
      sides: 28, arc: seal ? 3.31 : 3.16, exponent: 0.88,
      deform(v, a, t) {
        v.y += 0.017 * sin(a) ** 2 * (2 * t - 1) + (seal ? 0.012 * (1 - 2 * t) : 0)
        v.y += 0.013 * t * cos(3 * a)
        v.light *= 1.19 - 0.68 * t
        if (seal) { v.z *= 0.989; v.x *= 0.99 }
      },
    })
  }
  g.shell(p.shell, [
    [-0.037, 0.111, 0.13], [-0.05, 0.128, 0.144, 0, 0, 1.22],
    [-0.075, 0.122, 0.142], [-0.11, 0.094, 0.116],
    [-0.12, 0.075, 0.105, 0, 0, 0.64],
  ], {
    sides: 26, arc: 3.91, exponent: 0.78,
    deform(v, a, t) { v.y += (0.026 * sin(a) ** 2 + 0.015 * cos(3 * a)) * (1 - t) },
  })
  for (const s of [-1, 1]) {
    g.shell(p.shell, [
      [0.051, 0.115, 0.132], [0.027, 0.137, 0.151, 0, 0, 1.13],
      [-0.034, 0.139, 0.149], [-0.069, 0.128, 0.137], [-0.087, 0.106, 0.114],
    ], {
      sides: 10, arc: 0.87, angle: s * 1.62,
      deform(v, a, t) { v.y -= 0.033 * cos(a); v.z -= 0.042 * t ** 2 },
    })
    for (const [mat, x, r] of [[rubber, 0.132, 0.031], [p.edge, 0.136, 0.026], [p.shell, 0.139, 0.019]] as const) {
      stud(g, mat, [s * x, -0.016, -0.014], r, s * PI / 2)
    }
    const a = 0.77 * s
    stud(g, graphite, [s * 0.088, -0.072, -0.112], 0.008, a)
    stud(g, steel, [s * 0.09, -0.072, -0.115], 0.004, a)
    g.cord(p.edge, [
      [s * 0.132, -0.042, 0.022], [s * 0.131, -0.072, 0.011],
      [s * 0.119, -0.092, 0.004], [s * 0.104, -0.111, -0.038],
      [s * 0.083, -0.12, -0.062], [s * 0.064, -0.118, -0.049],
    ], [0.014, 0.012, 0.01, 0.011, 0.008, 0.007], 7)
  }
  respirator(g)
}
