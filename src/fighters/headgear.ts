import { kit, rim } from './wardrobe'
import { grain, hide, incise, metal, type Finish, type Tailor } from './tailor'
import { inset, panel, stud, tape, type Cut } from './harness'
import { helmet } from './helmets'
import type { Kind } from '../shared'

const { abs, cos, sin, PI } = Math
const rubber = hide(0x211f1d)
const seam = metal(0x54483e)
const visor: Finish = [0x111416, .146, .42]

/** An enclosed pressure helmet. The crown, brow rails and jaw return
 * overlap a single continuous smoked strip, including at the temples. */
function desertHelmet(g: Tailor) {
  const p = kit.rider
  g.at('head', .957, .931)
  g.shell(rubber, [
    [.079, .066, .081], [.047, .092, .108], [-.026, .092, .106],
    [-.071, .079, .096], [-.098, .066, .09], [-.108, .059, .077],
  ], { sides: 24, exponent: .82 })
  g.shell(visor, [
    [.045, .088, .123], [.025, .096, .128], [-.002, .094, .128],
    [-.023, .09, .123],
  ], { sides: 32, arc: 3.32, exponent: .79,
    deform(v, a) { v.y += .013 * (1 - cos(a)) } })
  g.shell(p.shell, [
    [.132, .0001, .0001, 0, .009], [.13, .029, .035, 0, .009], [.123, .052, .064, 0, .009],
    [.108, .071, .088, 0, .007], [.088, .087, .108, 0, .005], [.068, .096, .12, 0, .004],
    [.041, .099, .127, 0, .002], [.031, .099, .13], [.028, .096, .124, 0, 0, .47],
  ], { sides: 32, exponent: .88, deform(v, a, t) {
    v.y -= .072 * t ** 4 * Math.max(0, -cos(a))
    v.z += .008 * Math.min(0, cos(a)) * t
  } })
  // Two stepped bands sweep upward at the lateral junction of the visor.
  for (let i = 0; i < 2; i++) {
    const cut: Cut = (u, v, d) => {
      const a = (2 * u - 1) * 1.16
      const r = .004 * i + d
      return [sin(a) * (.106 + r),
        .058 - .017 * i - .016 * v + .016 * abs(a) ** 2,
        -cos(a) * (.127 + r) - .006 - .003 * v]
    }
    panel(g, i ? p.edge : p.shell, cut, .24, .017, 26, 2, .0035)
    tape(g, seam, cut, [.02, .89], [.98, .89], .102, .0006, 24)
  }
  const mask: Cut = (u, v, d) => {
    const a = (u * 2 - 1) * 1.93
    const side = abs(a) / 1.93
    const keel = Math.max(0, 1 - abs(a) * 1.47)
    const top = -.012 + side ** 1.68 * .084
    const chin = -.137 + side ** 1.58 * .096
    return [sin(a) * (.099 - .027 * v ** 2 + d),
      top + v * (chin - top), -cos(a) * (.125 - .012 * v + d) - .009 - .012 * keel - .008 * v]
  }
  panel(g, p.shell, mask, .402, .123, 36, 7, .008)
  for (const v of [.045, .415, .754, .94]) {
    tape(g, v === .94 ? p.edge : seam, mask, [.015, v], [.985, v], .016, .0013, 34)
  }
  for (const s of [-1, 1]) {
    const lip = .5 + .092 * s
    tape(g, p.edge, mask, [lip, .43], [lip - .014 * s, .948], .011, .0024, 4)
    for (let j = 0; j < 4; j++) tape(g, seam, mask,
      [lip + .021 * s * j, .555], [lip + .021 * s * j, .626], .007, .0015, 1)
    const temple: Cut = (u, v, d) => {
      const t = s > 0 ? u : 1 - u
      const a = .815 + t * (1.54 - .56 * v) + .17 * v
      const y = .117 - .025 * t - .188 * v + .042 * t * v + .013 * sin(PI * v)
      const r = .106 - .041 * (1 - v) ** 5 - .018 * v ** 4 + d
      return [s * sin(a) * r, y, .006 - cos(a) * r * 1.39]
    }
    panel(g, p.edge, temple, .132, .182, 10, 7, .007)
    panel(g, p.shell, inset(temple, .045, .955, .04, .962, .002), .12, .17, 9, 7, .003)
    const lead = s > 0 ? .11 : .89
    tape(g, seam, temple, [lead, .14], [lead, .77], .013, .0028, 8)
    stud(g, seam, temple(lead, .735, .003), .0035, s * 1.19)
    const a = 1.45 * s
    const rail = [[.298, .21], [.22, .42], [.24, .71], [.65, .9]]
    g.cord(seam, rail.map(([x,v]) => temple(s > 0 ? x : 1 - x, v, .003)), .0014, 5)
    g.cord(p.edge, [temple(s > 0 ? .78 : .22, .65, 0), mask(.5 + .305 * s, .755, .005),
      mask(.5 + .176 * s, .966, .002)], [.01, .009, .004], 7)
    stud(g, p.edge, mask(.5 + .275 * s, .64, .002), .0046, a)
  }
  // Reinforced rear rim and recessed neck seal are visible in chase view.
  const nape: Cut = (u, v, d) => {
    const a = PI + (u - .5) * 3.13
    return [sin(a) * (.101 - v * v * .02 + d), .049 - v * .132 + cos(a) * v * .012,
      .004 - cos(a) * (.12 - v * .019 + d)]
  }
  panel(g, p.shell, nape, .328, .13, 22, 6, .007)
  for (let i = 0; i < 3; i++) {
    const v = .295 + i * .212
    const c: Cut = (u, t, d) => nape(.044 + .912 * u, v + .19 * t - .136 * abs(2 * u - 1), d + .004)
    panel(g, i === 2 ? p.edge : p.shell, c, .294, .025, 20, 1, .0045)
    tape(g, seam, c, [.024, .87], [.976, .87], .09, .001, 19)
  }
  for (const s of [-1, 1]) {
    g.cord(seam, [[s * .041, .058, -.119],[s * .038, .09, -.096],[s * .035, .113, -.064],
      [s * .03, .125, -.016],[s * .029, .126, .027],[s * .032, .116, .073],
      [s * .043, .094, .101],[s * .048, .059, .114],[s * .051, .031, .11]], .00135, 5)
  }
  g.case(seam, [0, -.063, .11], [.021, .011, .007])
  g.case(p.edge, [0, -.062, .116], [.013, .006, .002])
}

export function headgear(g: Tailor, kind: Kind) {
  const p = kit[kind], lord = kind === 'captain', guard = kind === 'guard'
  g.at('chest')
  g.shell(incise(guard ? p.lining : p.under, grain.bellows), [
    [.625, .056, .064, 0, -.022], [.588, .07, .077, 0, -.015], [.541, .075, .076, 0, -.018],
    [.505, .077, .082, 0, -.009], [.46, .095, .089], [.418, .127, .103],
  ], { wrinkle: .0024, sides: 22 })
  // The outer gorget sits on the clavicle. Its rear lip rises behind the
  // headset while the front drops clear of the chin during a dodge.
  const collar: Cut = (u, v, d) => {
    const a = (u - .5) * PI * 2
    const side = sin(a) ** 2
    const nape = Math.max(0, -cos(a))
    const drop = Math.max(0, cos(a)) ** 5
    const w = (lord || guard ? .112 : .102) + v * .066 + d
    const back = lord ? .02 * (1 - v) + .014 * v : 0
    return [sin(a) * w, .504 + nape * (lord ? .08 : .032) + side * .01
      - .044 * drop - v * (.046 + (lord ? .111 : .067) * nape + .033 * drop),
      -cos(a) * (.108 + .041 * v + (.009 - back) * nape + d)]
  }
  const edge = lord ? p.edge : kind === 'heavy' ? metal(0x565552) : kind === 'rider' ? seam : p.shell
  panel(g, lord ? incise(p.shell, grain.ribs) : guard ? p.textile : p.webbing, collar, .813, .085, 44, 6, .008)
  for (const v of kind === 'rider' ? [.082] : [.061,.932]) {
    g.cord(edge, Array.from({length: 37}, (_, i) => collar(i/36, v, .0018)), lord ? .0032 : .004, 5)
  }
  if (kind === 'rider') {
    rim(g, p.textile, .491, .098, .103, .027, .047, -.004, 24)
    desertHelmet(g)
  } else helmet(g, kind)
}
