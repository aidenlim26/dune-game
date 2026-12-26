import { kit } from './wardrobe'
import { grain, hide, incise, metal, type Finish, type Point, type Tailor } from './tailor'
import { panel, tape, type Cut } from './harness'

const { PI, cos, sin, abs } = Math
const p = kit.captain
const copper = metal(0x76634a)
const shade = hide(0x171515)
const skin: Finish = [0x88533a, .556, .01]
const glint: Finish = [0xdccfba, .121, .08]

/** A shallow, rib-bound rain hat. Wire and rolled edge are geometry. The
 * fine horizontal rushes are relief and disappear under minification. */
function brim(g: Tailor) {
  const point = (a: number, t: number, d: number): Point => {
    const r = .229 * t
    return [r * sin(a), .176 - .122 * (t - .09 * t * (1 - t))
      - .007 * Math.max(0, 1 - t * 9) ** 2 + .0014 * cos(12 * a) * t + d,
      -cos(a) * r * .983 + .006]
  }
  g.panel(incise([p.shell[0], .64, .15], grain.rings), 60, 9, 1.438, .258, (u, t) => {
    const a = (u - .5) * PI * 2
    const [x, y, z] = point(a, .0002 + t * .9998, 0)
    return { x, y, z, light: .48 + .12 * cos(a * 12) + .09 * sin(a * 7) }
  }, true)
  g.shell(shade, [
    [.049, .228, .224, 0, .006], [.052, .21, .207, 0, .006],
    [.096, .118, .116, 0, .006], [.109, .065, .065],
  ], { sides: 36 })
  g.shell(copper, [
    [.056, .226, .222, 0, .006, .85], [.054, .231, .227, 0, .006, 1.33],
    [.05, .231, .227, 0, .006, .84], [.048, .225, .221, 0, .006, .47],
  ], { sides: 60 })
  for (let j = 0; j < 12; j++) {
    const a = j * PI / 6
    const line = Array.from({ length: 7 }, (_, i) => point(a + .011 * sin(2.7 * i + j), .075 + .925 * i / 6, .0008))
    g.cord(incise(p.edge, grain.rings), line, [.0015, .0022, .0026, .0023, .0027, .0024, .0033], 5)
  }
  g.shell(p.shell, [[.172, .001, .001], [.17, .014, .014], [.162, .024, .024], [.16, .022, .022]], { sides: 12 })
}

function gaze(g: Tailor) {
  g.shell(p.under, [
    [.104, .035, .055], [.082, .078, .089], [.055, .094, .105], [.014, .095, .104],
    [-.033, .087, .101], [-.082, .075, .091], [-.118, .063, .081],
  ], { sides: 22, wrinkle: .0017 })
  const skinFold: Cut = (u, v, d) => {
    const x = (u * 2 - 1) * .073, y = .055 - .072 * v
    const ridge = .0084 * Math.exp(-((x * 87) ** 2)) * v
    const socket = .0044 * Math.exp(-(((abs(x) - .031) * 48) ** 2)) * sin(v * PI)
    return [x, y, -.114 + .041 * (x / .073) ** 2 + .019 * (x / .073) ** 6 - ridge + socket - d]
  }
  panel(g, skin, skinFold, .156, .078, 22, 5, .007)
  for (const s of [-1, 1]) {
    const mid = .5 + s * .221
    const lid: Cut = (u, v, d) => {
      const a = u * 2 - 1, arch = 1 - .967 * a * a
      return skinFold(mid + .105 * a, .528 - .026 * a * s + (v - .59) * .134 * arch, d + .0019 * arch)
    }
    const brow: Cut = (u, v, d) => {
      const a = u * 2 - 1
      return skinFold(mid + a * .153, .311 - a * s * .076 + a * a * .025 + .094 * v, d + .0025)
    }
    panel(g, shade, brow, .044, .008, 6, 1, .0009)
    panel(g, [0xbd9881, .32, .035], lid, .032, .011, 8, 2, .0005)
    const [x,y,z] = lid(.5, .51, .0008)
    g.oval([0x382218, .257, .11], [x,y,z], [.0051, .005, .0019], 8, 4)
    g.oval([0x120f0e, .183, .11], [x,y,z - .0012], [.0026, .003, .001], 6, 4)
    g.oval(glint, [x + .0019, y + .0023, z - .0024], [.00085, .00086, .00058], 5, 3)
    g.cord(hide(0x432419), [lid(.008, .4, .001),lid(.2, .07, .001),lid(.5, .04, .001),
      lid(.73, .042, .001), lid(.992, .23, .001)], [.0003,.0011,.00125,.001,.0003], 5)
  }
}

function guard(g: Tailor) {
  // The central ridge drops to a narrow point. The outside wings rise all
  // the way to the temple, leaving only an almond-shaped opening for each eye.
  const mask: Cut = (u, v, d) => {
    const a = (u - .5) * 4.51, t = abs(a) / 2.255
    const peak = Math.max(0, 1 - t * 4.8)
    const brow = -.004 + .064 * Math.min(1, t ** 1.59 * 2.72) + .026 * peak
    const base = -.119 + .099 * t
    return [sin(a) * (.103 - .016 * v + d), brow + v * (base - brow),
      -cos(a) * (.122 + d - .015 * v) - .018 * peak - .012 * v]
  }
  panel(g, incise([0x42392e, .415, .48], grain.rings), mask, .494, .113, 36, 6, .008)
  for (const v of [.03, .962]) {
    g.cord(copper, Array.from({length: 29}, (_,i) => mask(i / 28, v, .001)), .0025, 5)
  }
  for (const s of [-1, 1]) {
    for (const x of [.03, .217, .337]) {
      const start = .5 + s * x
      const end = .5 + s * (x > .04 ? x - .109 : .014)
      tape(g, p.edge, mask, [start, .046], [end, .942], .009, .0017, 6)
    }
    // Chased lines radiate from the chin towards the ear.
    for (let i = 0; i < 7; i++) {
      const v = (i + 1) / 8
      tape(g, i % 2 ? shade : copper, mask, [.5 + .03 * s, v], [.5 + .207 * s, v * .86], .012, .002, 7)
    }
  }
  g.case(shade, [0, -.049, -.1342], [.009, .063, .0045])
  for (let i = 0; i < 10; i++) {
    tape(g, copper, mask, [.485, .105 + .084 * i], [.515, .105 + .084 * i], .026, .007, 2)
  }
  g.shell(incise(p.shell, grain.reeds), [
    [.077, .088, .11], [.05, .099, .115], [.034, .099, .116], [.032, .095, .112],
  ], { sides: 28, exponent: .82, deform(v, a) { v.y += .006 * Math.min(1, abs(a)) } })
}
export function court(g: Tailor) {
  gaze(g)
  guard(g)
  brim(g)
}
