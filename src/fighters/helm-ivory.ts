import { kit } from './wardrobe'
import { grain, hide, metal, type Finish, type Tailor } from './tailor'
import { panel, stud, tape, type Cut } from './harness'

const { cos, sin, PI, abs } = Math
const p = kit.guard
const gasket = hide(0x252325)
const filter = metal(0x686764)
const rim = metal(0xaea899)
const smoke: Finish = [0x805c48, .166, .24, grain.shield]

function respirator(g: Tailor) {
  g.case(gasket, [0,-.089,-.126],[.055,.042,.028])
  const frame: Cut = (u,v,d) => {
    const a = 2 * u - 1
    const dip = abs(a) ** 4
    return [a * (.046 - .006 * v), -.047 - .084 * v + .012 * dip * (2 * v - 1),
      -.162 + .014 * a * a + .007 * v - .009 * sin(v * PI) - d]
  }
  panel(g, rim, frame, .094, .084, 14, 5, .009)
  for (let i = 0; i < 3; i++) {
    const c = .5 + (i - 1) * .231
    const slot: Cut = (u, v, d) => frame(c + (u - .5) * .128,
      .167 + v * .649 + .014 * (2 * u - 1) ** 4 * (1 - 2 * v), d + .0014)
    panel(g, gasket, slot, .012, .052, 2, 3, .001)
    for (let k = 0; k < 3; k++) tape(g, filter, slot, [.03,.62 + k * .123],[.97,.62 + k * .123],.043,.0007,1)
  }
  for (const s of [-1, 1]) {
    const u = .5 + .418 * s
    g.cord(filter, [frame(u,.035,0),frame(u,.2,.002),frame(u,.64,.002),frame(u,.91,0)], .004, 6)
    g.case(filter, [s * .052,-.087,-.127], [.012,.028,.014], -.51 * s)
    stud(g, rim, [s * .059,-.074,-.141], .006, -.63 * s)
  }
}

export function ivory(g: Tailor) {
  g.shell(gasket, [
    [.103,.045,.062], [.06,.089,.093], [.025,.093,.099], [-.042,.092,.101],
    [-.086,.076,.097], [-.117,.059,.074],
  ], { sides: 18 })
  // The deep bronze face shield runs from the forehead to below the eyes.
  // Ease it in over the bridge and carry the gasket to the filter corners.
  const glass: Cut = (u, v, d) => {
    const t = 2 * u - 1, corner = abs(t) ** 4
    const a = t * (1.24 - .338 * v ** 4 - .073 * (1-v) ** 4)
    const bridge = Math.max(0, 1 - abs(t) * 2.1)
    const top = .12 - .028 * corner
    const bottom = -.072 - .002 * corner + .044 * bridge
    const r = .104 - .031 * (1-v) ** 5 - .009 * v ** 5
    return [sin(a) * (r + d), top + v * (bottom - top),
      -cos(a) * (r * 1.253 + d) - .018 - .009 * v ** 4]
  }
  panel(g, smoke, glass, .259, .199, 28, 12, .005)
  // Leave space over the lens. The front of this ring follows the curve
  // of the visor, the back remains a continuous armoured skull.
  g.shell(p.shell, [
    [.134, .0001, .0001, 0, .004],[.131,.032,.042],[.122,.055,.071],
    [.103,.075,.094],[.083,.089,.112],[.055,.096,.118],[.027,.099,.121],
    [-.02,.099,.117],[-.054,.096,.109],[-.074,.082,.102],[-.085,.073,.09],
  ], { sides: 32, deform(v,a,t) {
    v.z += .045 * t * Math.max(0, cos(a))
    v.y += Math.max(0,cos(a)) ** 2 * .076 * t
  } })
  for (const s of [-1, 1]) {
    const wing: Cut = (u, v, d) => {
      const c = s > 0 ? u : 1 - u
      const a = 1.083 + 1.319 * c + .172 * sin(v*PI) - .24 * v ** 3
      const r = .106 - .033 * (1-v) ** 4 - .022 * v ** 5 + d
      return [s * sin(a) * r, .088 - v * (.211 - .066 * c) + .012 * c, -cos(a) * r * 1.28 - .026 * v ** 4]
    }
    panel(g, p.shell, wing, .158, .213, 9, 7, .008)
    const rail = Array.from({ length: 13 }, (_,i) => glass(s > 0 ? .993 : .007, i/12, 0))
    g.cord(gasket,rail,.008,6)
    g.cord(rim,rail.map(([x,y,z]) => [x + s * .006,y,z + .002]), .006,6)
    const jaw = [wing(.5,.48,.001), wing(.5,.685,.004), wing(.5,.872,.009),
      [s * .077,-.099,-.081] as [number,number,number], [s * .058,-.105,-.124] as [number,number,number]]
    g.cord(p.edge, jaw, [.015,.021,.02,.016,.012], 7)
    g.cord(filter, jaw.map(([x,y,z]) => [x + s * .013,y,z - .005]), .004, 5)
    g.case(p.edge,[s * .102,.004,.005],[.007,.045,.029])
    g.case(filter,[s * .108,.004,.011],[.004,.03,.018])
    stud(g, rim, [s * .112,.008,.011],.009, s * PI/2)
    g.cord(gasket, [glass(.5 + s * .41,.96,.001),glass(.5 + s*.26, .96, .001),
      glass(.5 + s * .11,.993,.001),glass(.5,.98,.001)], .005, 5)
  }
  respirator(g)
}
