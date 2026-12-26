import { BLADE, BLADE_ROOT } from '../combat/path'
import { buckle, graphite, kit, steel, umber } from './wardrobe'
import { grain as motif, hide, metal, tau } from './tailor'
import type { Finish, Point, Tailor } from './tailor'
import type { Kind } from '../shared'

interface Grind {
  width: number
  thick: number
  body: Finish
  edge: Finish
}

const grinds: Record<Kind, Grind> = {
  rider: {
    width: 0.048, thick: 0.0064,
    body: [0xdccdab, 0.34, 0.1], edge: [0xfff8dd, 0.23, 0.13],
  },
  guard: {
    width: 0.041, thick: 0.0055,
    body: metal(0xa4a5a1), edge: [0xf9f6e7, 0.23, 0.61],
  },
  heavy: {
    width: 0.041, thick: 0.006,
    body: [0x39393b, .42, .59, motif.file], edge: [0x979793, 0.27, 0.67],
  },
  captain: {
    width: 0.037, thick: 0.005,
    body: metal(0x959389), edge: [0xfffae9, 0.21, 0.59],
  },
}

export function bladeEnd(kind: Kind): Point {
  const blade = BLADE[kind]
  return [0, blade.length, blade.point]
}
export const bladeStart: Point = [0, BLADE_ROOT, 0]

const gold: Finish = [0xc3a171, 0.254, 0.68]
const bronze = metal(0x72563e)
const silver: Finish = [0xada999, .314, .706]
const pewter: Finish = [0x766f63, .419, .671]
const recess = metal(0x352e2c)
const iron = metal(0x34343a)
const blackNickel: Finish = [0x222425, .364, .54, motif.file]
const saw: Finish = [0x929187, .334, .63, motif.file]
const pearl: Finish = [0xf7f3df, 0.28, 0.12]
const nacre: Finish = [0xbebdaf, 0.31, 0.12]

const ramp = (v: number, start: number, end: number) => Math.max(0, Math.min(1, (v - start) / (end - start)))
const peak = (v: number, centre: number, span: number) => Math.max(0, 1 - Math.abs(v - centre) / span)

// Each station runs from cutting edge to spine. A sample sets the material
// of the facet to its right. The two sides meet at height zero on both edges.
type Sample = [across: number, height: number, light: number, finish: Finish]

function ivory(v: number): Sample[] {
  const { body, edge } = grinds.rider
  // Two sweeping cuts flare around a short gold needle. The cuts gradually
  // shallow out and the same ridges continue as pale growth lines to the tip.
  const cut = 1 - ramp(v, 0.2, 0.47)
  const crest = 0.037 + 0.06 * Math.sin(9 * v - 0.4) + 0.012 * Math.sin(31 * v)
  const flare = Math.sin(peak(v, 0.126, 0.081) * Math.PI / 2)
  const leaf = 0.023 + 0.116 * flare + 0.053 * peak(v, 0.253, 0.051)
    + 0.066 * peak(v, 0, 0.066) + 0.057 * (1 - cut)
  // Open the vanishing hairlines back out into broad, shallow facets. A
  // knife-edge groove continued to the point would sparkle at a distance.
  const vein = 0.003 + cut * 0.023 + 0.032 * ramp(v, 0.47, 0.66)
  const line = v < 0.46 ? bronze : body, centre = v < 0.32 ? gold : pearl
  const left = crest - leaf, right = crest + leaf
  const grain = Math.sin(24 * v + Math.sin(9 * v))
  const flash = 1 + 0.11 * grain + 0.08 * Math.sin(47 * v)
  const shoulder = -0.268 + 0.013 * grain + 0.036 * Math.sin(8 * v)
  // The branches flare at different distances from the socket.
  const branch = left - vein - (0.2 + 0.62 * peak(v, 0.055, 0.22)) * (left - vein - shoulder)
  const barb = right + vein + (0.28 + 0.52 * peak(v, 0.19, 0.078)) * (0.316 - right - vein)
  const depth = cut * 0.083
  return [
    [-0.5, 0, 2.1, edge], [-0.474, 0.163, 1.55, pearl],
    [-0.363, 0.484 + grain * 0.02, 1.28, nacre], [-0.339, 0.58, 1.14, pearl],
    [shoulder, 0.67, flash, body],
    [branch - vein * 0.56, 0.844 - depth, 0.94, v < 0.22 ? bronze : pearl],
    [branch, 0.847 - depth * 1.49, 1.17 - cut * 0.43, pearl],
    [left - vein, 0.957 - depth, 1.12 - cut * 0.35, line],
    [left, 0.959 - 2 * depth, 1.14 - cut * 0.51, body],
    [crest - leaf * 0.29, 0.989, 1.13, centre],
    [crest, 1, 1.31, centre],
    [crest + leaf * 0.29, 0.989, 1.03, pearl],
    [right, 0.955 - 1.92 * depth, 1.17 - 0.6 * cut, line],
    [right + vein, 0.952 - 0.36 * depth, 1.1 - 0.24 * cut, body],
    [barb, 0.935 - depth, 0.94 * flash, v < 0.3 ? bronze : body],
    [barb + vein * 0.5, 0.936 - depth * 0.52, 1.17, pearl],
    [0.316, 0.91, 0.94 * flash, nacre],
    [0.349, 0.96, 1.23, pearl], [0.389, 0.92, 1.58, nacre],
    [0.468, 0.34, 1.06 * flash, edge], [0.5, 0, 1.94, edge],
  ]
}

function steelSection(kind: Exclude<Kind, 'rider'>, v: number): Sample[] {
  const { body, edge } = grinds[kind]
  const captain = kind === 'captain', heavy = kind === 'heavy'
  const end = ramp(v, heavy ? 0.65 : 0.58, heavy ? 0.81 : 0.86)
  const axis = heavy ? 0.185 : captain ? 0.085 + 0.043 * Math.sin(7 * v) : 0
  const groove = (heavy ? 0.122 : captain ? 0.115 : 0.146) * (1 - 0.94 * end)
  const base = 0.72 + 0.22 * end
  // A black milled face on the cleaver, a satin finish on the long
  // sabre and a shallow channel on the straight military sword.
  const pitch = .33/12
  const stamp = peak(v,5*pitch,2*pitch) + .54*peak(v,9*pitch,pitch)
  const inlay = groove * (heavy ? .69 : .116 + .41 * stamp)
  const accent = heavy ? blackNickel : captain ? steel : buckle
  const lip = heavy ? body : edge
  const back = kind === 'guard' && v < .804 ? saw : heavy ? blackNickel : steel
  return [
    [-0.5, 0, 1.85, edge], [-0.46, 0.19, 1.24, body],
    [heavy ? -0.19 : -0.29, 0.83, 0.94, heavy ? body : steel],
    [axis - groove, 1, 1.19, lip],
    [axis - groove * 0.81, base, 0.68, end === 1 ? body : iron],
    [axis - inlay, base - 0.027, 0.97, end === 1 ? body : accent],
    [axis + inlay, base - 0.027, 1.4, end === 1 ? body : iron],
    [axis + groove * 0.81, base, 0.67, lip],
    [axis + groove, 1, 1.37, heavy ? iron : body],
    [heavy ? 0.434 : 0.344, 0.87, 0.91, back],
    [0.5, 0, 1.72, edge],
  ]
}

function station(kind: Kind, v: number) {
  const b = BLADE[kind], grind = grinds[kind]
  const spine = b.point * v ** 3 - b.bend * Math.sin(v * Math.PI)
  let width: number
  if (kind === 'rider') {
    // Cinched heel, full belly, long sweeping point.
    width = (0.97 + 0.12 * Math.sin(5.9 * v) - 0.143 * peak(v, 0.061, 0.112)) * (1 - v ** 3.32)
  } else if (kind === 'heavy') {
    // The clipped end leaves the square spine full-thickness until the last grind.
    const clip = ramp(v, 0.874, 1)
    width = (1.036 - .076 * v) * (1 - clip)
  } else if (kind === 'captain') {
    width = (1 - .15 * v) * (1 - v ** 6.3)
  } else {
    const teeth = v > .126 && v < .505 ? .112 * (.5 + .5 * Math.cos((v-.127)*Math.PI*96)) : 0
    width = (1.01 - .093*ramp(v,.071,.115) - .14*v - teeth) * (1-ramp(v,.82,1))
  }
  const thick = grind.thick * (1 - 0.33 * v) * (1 - v ** 5.4)
  const section = kind === 'rider' ? ivory(v) : steelSection(kind, v)
  return section.map(([across, height, light, finish]) => ({
    x: height * thick, y: bladeStart[1] + v * (b.length - bladeStart[1]),
    z: spine + across * width * grind.width,
    light: light * (0.82 + 0.34 * ramp(v, 0.025, 0.26) + (kind === 'rider' ? 0.24 : 0.1) * v), finish,
  }))
}

function forge(g: Tailor, kind: Kind) {
  // Spend the closest rings at the carved heel, then space them out along the flats.
  const rider = kind === 'rider'
  const near = rider ? 21 : 12, far = rider ? 18 : 15
  const steps = Array.from({ length: near + far + 1 }, (_, i) =>
    i <= near ? i * 0.33 / near : 0.33 + 0.666 * (i - near) / far)
  if (kind === 'heavy') steps.push(0.797, 0.874)
  if (kind === 'guard') {
    steps.push(.071,.115,.82)
    // Eighteen tiny scallops. Cross sections on both sides still share
    // both sharpened vertices at every station, even through the serrations.
    for (let i=0;i<=36;i++) steps.push(.127+i/96)
  }
  const rings = steps.sort((a, b) => a - b).map(v => station(kind, v))
  const last = rings.length - 1, n = rings[0].length - 1
  const [x, y, z] = bladeEnd(kind)
  const tip = { x, y, z, light: 1.65 }
  for (const side of [-1, 1]) {
    const vertex = (row: number, i: number) => {
      const p = rings[row][side < 0 ? i : n - i]
      return { x: side * p.x, y: p.y, z: p.z, light: p.light }
    }
    // Keep the flats sharp but use the exact same edge vertices across every
    // change in finish. There are no decals or overlapping faces on the blade.
    for (let i = 0; i < n; i++) {
      const col = side < 0 ? i : n - 1 - i
      for (let first = 0; first < last;) {
        const material = rings[first][col].finish
        let end = first + 1
        while (end < last && rings[end][col].finish === material) end++
        const a = vertex(first, i), b = vertex(first, i + 1)
        const width = Math.hypot(a.x - b.x, a.z - b.z)
        g.panel(material, 1, end - first, width, rings[end][col].y - a.y,
          (u, t) => vertex(first + Math.round(t * (end - first)), i + u))
        first = end
      }
    }
    // Pair adjacent fan triangles. Collapsing a whole last row into a point
    // would produce a zero-area triangle and an undefined normal per facet.
    for (let i = 0; i < n; i += 2) {
      const fan = [vertex(last, i), vertex(last, i + 1), tip, vertex(last, i + 2)]
      const finish = rings[last][side < 0 ? i : n - i - 1].finish
      g.panel(finish, 1, 1, 0.002, 0.003, (u, v) => fan[2 * v + u])
    }
  }
}

// Crossguard stations in millimetres, from the finger hook to the back spur.
type GuardStation = [z: number, y: number, halfWidth: number, halfHeight: number]
const guards: Record<Exclude<Kind, 'captain'>, GuardStation[]> = {
  rider: [
    [-42, 53, 1, 1.5], [-41, 58, 4, 4], [-37, 65, 7, 6],
    [-30, 72, 13, 9], [0, 78, 21, 14], [26, 79, 14, 9],
    [31, 85, 9, 7], [36, 95, 5, 4], [37, 101, 1, 1],
  ],
  guard: [
    [-47, 72, 5, 4], [-41, 73, 8, 7], [0, 77, 21, 13],
    [41, 73, 8, 7], [47, 72, 5, 4],
  ],
  heavy: [
    [-35, 72, 11, 7], [-29, 76, 17, 11], [0, 78, 21, 14],
    [29, 76, 17, 11], [35, 72, 11, 7],
  ],
}

function crossguard(g: Tailor, kind: Kind, trim: Finish) {
  if (kind === 'captain') {
    // Small oval disc over the wrapped two-hand hilt.
    g.shell(iron, [
      [.086,.017,.019],[.082,.039,.045],[.078,.045,.052,0,0,1.38],
      [.071,.045,.052],[.067,.037,.043],[.064,.017,.022],
    ], { sides:24 })
    g.shell(trim, [[.078,.0453,.0524],[.076,.0459,.0529,0,0,1.37],[.073,.0454,.0524]], {sides:24})
    return
  }
  const path = guards[kind]
  const core = kind === 'guard' ? kit.guard.shell : kind === 'rider' ? pewter : iron
  const edge = kind === 'rider' ? silver : steel
  const shape = [
    [-1, -0.42, 0.82], [-0.86, -0.78, 1.28], [-0.48, -1, 0.65],
    [0.48, -1, 0.65], [0.86, -0.78, 1.28], [1, -0.42, 0.82],
    [1, 0.42, 0.88], [0.92, 0.75, 1.48], [0.48, 1, 1.02],
    [-0.48, 1, 1.02], [-0.92, 0.75, 1.48], [-1, 0.42, 0.88],
  ]
  function corner(row: number, col: number) {
    const [z, y, w, h] = path[row]
    const [x, dy, light] = shape[col % shape.length]
    return { x: x * w / 1000, y: (y + dy * h) / 1000, z: z / 1000, light }
  }
  const last = path.length - 1
  for (const [a, b, finish] of [[0, 5, trim], [5, 6, core], [6, 11, edge], [11, 12, core]] as const) {
    g.panel(finish, b - a, last, (b - a) * 0.012, (path[last][0] - path[0][0]) / 1000,
      (u, v) => corner(Math.round(v * last), Math.round(a + u * (b - a))))
  }
  for (const row of [0, last]) {
    const [z, y] = path[row]
    const centre = { x: 0, y: y / 1000, z: z / 1000, light: 1 }
    for (let i = 0; i < 12; i += 2) {
      const fan = [corner(row, i + (row ? 0 : 2)), corner(row, i + 1), centre, corner(row, i + (row ? 2 : 0))]
      g.panel(trim, 1, 1, 0.01, 0.01, (u, v) => fan[u + 2 * v])
    }
  }
}

function socket(g: Tailor, kind: Kind, trim: Finish) {
  const rider = kind === 'rider', heavy = kind === 'heavy'
  const facing = rider ? pewter : iron
  const depth = rider ? .026 : heavy ? .024 : .022
  const sides = rider ? 24 : 16
  const exponent = rider ? 0.82 : 0.53
  // The two cheeks of the socket climb the blade. Keep the top ring inside
  // the tang and the bottom one inside the guard, even on the recurved blade.
  g.shell(facing, [
    [0.115, 0.002, 0.003], [0.116, 0.013, depth - 0.002, 0, 0, 1.34],
    [0.11, 0.016, depth, 0, 0, 1.13], [0.099, 0.0215, depth + 0.001],
    [0.088, 0.022, depth], [0.076, 0.016, 0.02],
  ], { exponent, sides, deform(p, a, v) {
    p.y += (rider ? 0.023 : 0.013) * Math.abs(Math.sin(a)) ** 5 * (1 - v) ** 1.8
    p.z -= BLADE[kind].bend * (p.y - 0.09) * 4.8
  } })
  g.shell(trim, [
    [0.106, 0.013, depth - 0.005], [0.104, 0.022, depth + 0.002, 0, 0, 1.43],
    [0.1, 0.023, depth + 0.002], [0.098, 0.017, depth - 0.004, 0, 0, 0.6],
  ], { exponent, sides, deform(p, a) {
    p.y += 0.005 * Math.cos(a * 4)
    p.z -= BLADE[kind].bend * 0.048
  } })
  g.shell(recess, [
    [0.096, 0.019, depth - 0.003], [0.093, 0.023, depth + 0.002], [0.085, 0.023, depth + 0.002],
    [0.082, 0.014, 0.024],
  ], { exponent, sides })
  const cabochon = rider ? bronze : iron
  for (const side of [-1, 1]) {
    // Turn the bezel so the polished rim faces out across the flats.
    const centre = kind === 'captain' ? 0.098 : 0.094
    const offset = kind === 'captain' ? 0.004 : 0
    g.shell(trim, [
      [0.026, 0.005, 0.005], [0.027, 0.008, 0.008, 0, 0, 1.52],
      [0.025, 0.011, 0.011], [0.016, 0.014, 0.014, 0, 0, 0.52],
    ], { sides: rider ? 14 : 8, exponent, deform(p) {
      const x = p.x
      p.x = side * (p.y + offset)
      p.y = centre - side * x
    } })
    g.oval(cabochon, [side * (0.025 + offset), centre, 0], [0.004, 0.007, 0.007], 8, 4)
    if (rider) {
      for (const z of [-0.016, 0.016]) {
        g.oval(gold, [side * 0.019, 0.091, z], [0.003, 0.0034, 0.0034], 6, 3)
      }
    }
  }
}

/** A fitted metal tang, about 38 by 46 mm inside the closed glove. The
 * incisions are paired cuts on either side of the palm swell. The narrow
 * bands and flared end stop are separate from the carved ivory heel. */
function knifeHandle(g: Tailor) {
  function cast(a: number, t: number, d: number): Point {
    const swelling = Math.cos(t * tau)
    const radius = .0193 + .0013 * swelling + .00052 * Math.cos(a * 6 + 1.28*t) + d
    return [Math.sin(a) * radius, .066 - .129 * t, -Math.cos(a) * (radius+.004)]
  }
  g.panel([0x665749, .396, .563, motif.rings], 28, 13, .133, .129, (u, v) => {
    const [x,y,z] = cast(tau * u, v, 0)
    return {x,y,z,light: .88 + .164 * Math.cos(u * tau * 6 + v)}
  }, true)
  for (const s of [-1,1]) {
    // A broad silver spine, cut back to dark bronze on alternating leaves.
    const vein = (t: number) => s * (1.48 - .185 * Math.sin(t*tau))
    for (const side of [-1,1]) {
      g.cord(silver, Array.from({ length: 13 }, (_,i) => {
        const t = .039 + i*.077
        return cast(vein(t) + side * (.126+.131*Math.sin(t*Math.PI)),t,.00048)
      }), .00116, 5)
      for (let j = 0; j < 6; j++) {
        const t = .084 + .144*j
        const point = (u: number, d: number) => cast(vein(t) + side * (.245+u*.994),
          t + .088*Math.sin(1.62*u), d)
        g.cord(j%2 ? pewter : bronze,[point(0,.0004),point(.34,.00048),point(.67,.00056),point(1,.0003)],
          [.00068,.0014,.00117,.00045],4)
      }
    }
    for (const t of [.167,.481,.81]) {
      g.oval(gold,cast(vein(t),t,.00076),[.0014,.0038,.0016],7,4)
    }
  }
  for (const y of [-.058,.06]) {
    g.shell(silver, [
      [y+.005,.02,.024],[y+.003,.022,.026,0,0,1.25],[y-.003,.022,.026],
      [y-.005,.02,.024,0,0,.6],
    ], {sides: 22})
    g.shell(recess, [[y+.001,.0223,.0263],[y-.0005,.0223,.0263]],{sides:22})
  }
  // The end cap curls forward over the little finger.
  g.shell(pewter, [
    [-.061,.019,.022],[-.064,.024,.028],[-.071,.023,.03,0,-.002],
    [-.079,.019,.027,0,-.005],[-.085,.01,.016,0,-.012],
    [-.087,.0001,.0001,0,-.017],
  ], {sides:24, exponent:.793})
  for (const s of [-1,1]) {
    g.cord(silver,[[s*.022,-.065,.011],[s*.021,-.074,.012],[s*.016,-.081,.006],
      [s*.009,-.085,-.006],[0,-.087,-.017]],.00155,6)
  }
}

function grip(g: Tailor, kind: Kind, trim: Finish) {
  if (kind === 'rider') return knifeHandle(g)
  const captain = kind === 'captain', heavy = kind === 'heavy'
  const bottom = captain ? -0.196 : heavy ? -0.122 : -0.105
  const span = 0.057 - bottom
  const turns = captain ? 16 : heavy ? 9 : 11
  const leather = captain ? hide(0x171717) : kit[kind].webbing
  g.shell(heavy ? graphite : umber, [
    [0.078, 0.017, 0.021], [0.053, 0.016, 0.02],
    [-0.032, 0.0144, 0.0184], [bottom, 0.016, 0.02],
  ], { sides: 10 })
  // One continuous skived strip. Tuck each edge into the dark underwrap.
  const roll = [[0, -0.0028, 0.29], [0.16, 0.0028, 1.18], [0.25, 0.003, 1.16],
    [0.79, 0.002, 0.9], [0.985, -0.0026, 0.48]]
  const wire = captain ? 4 : 0
  function wrap(first: number, last: number, from: number, to: number, mat: Finish) {
    g.panel(mat, to - from, (last - first) * 10, (roll[to][0] - roll[from][0]) * span / turns,
      0.132 * (last - first), (u, v) => {
        const [f, height, light] = roll[from + Math.round(u * (to - from))]
        const t = (first + v * (last - first)) / turns
        const a = tau * turns * t
        const y = bottom + 0.007 + span * (t + (f - 0.5) / turns) + 0.0016 * Math.sin(a * 2)
        const r = 0.0167 + height + 0.0011 * Math.cos(t * tau)
        return { x: Math.sin(a) * r, y, z: -Math.cos(a) * (r + 0.004), light }
      })
  }
  if (wire) {
    wrap(0, wire, 0, 1, leather)
    wrap(0, wire, 1, 2, trim)
    wrap(0, wire, 2, 4, leather)
  }
  wrap(wire, turns, 0, 4, leather)
  // Trap the loose end of the wrap under a narrow ferrule against the guard.
  g.shell(recess, [
    [0.074, 0.014, 0.018], [0.067, 0.022, 0.027, 0, 0, 1.23],
    [0.059, 0.021, 0.026], [0.057, 0.014, 0.017],
  ], { sides: 12 })
  g.shell(trim, [
    [bottom + 0.012, 0.014, 0.017], [bottom + 0.009, 0.022, 0.027, 0, 0, 1.32],
    [bottom + 0.004, 0.022, 0.027], [bottom, 0.02, 0.025, 0, 0, 0.48],
    [bottom - 0.006, 0.022, 0.026, 0, 0, 1.29],
    [bottom - 0.01, 0.017, 0.021],
  ], { sides: 14 })
  g.shell(iron, [
    [bottom - 0.005, 0.018, 0.02], [bottom - 0.012, 0.021, 0.027],
    [bottom - 0.022, 0.019, 0.025],
    [bottom - 0.032, 0.012, 0.017], [bottom - 0.033, 0.001, 0.001],
  ], { exponent: heavy ? 0.42 : 0.78, sides: 12 })
  g.oval(trim, [0, bottom - 0.032, 0], [0.011, 0.005, 0.014], 10, 4)
}

export function weapon(g: Tailor, kind: Kind): void {
  const trim = kind === 'heavy' ? iron : kind === 'guard' ? buckle : kind === 'captain' ? metal(0x887758) : gold
  g.at('weapon')
  grip(g, kind, trim)
  crossguard(g, kind, trim)
  socket(g, kind, trim)
  forge(g, kind)
}
