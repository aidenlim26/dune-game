import { buckle, earth, graphite, kit, rim, umber } from './wardrobe'
import { cloth, grain, hide, incise, metal } from './tailor'
import type { Tailor } from './tailor'
import type { Kind } from '../shared'
import { gloves } from './gloves'
import { weapon } from './weapon'
import { buckleFrame, inset, panel, stud, tape, type Cut } from './harness'

const braid = cloth(0x736859)
const gasket = hide(0x1a1b1e)
const gunmetal = metal(0x25282b)
const { abs, cos, sin, PI } = Math

// Sweep the armhole above the biceps. Each lower leaf slides under the
// previous one, keeping the outside profile close to a relaxed deltoid.
function pauldron(g: Tailor, kind: Kind, s: number) {
  const p = kit[kind], lord = kind === 'captain', rider = kind === 'rider', heavy = kind === 'heavy'
  const count = lord ? 3 : heavy ? 2 : rider ? 1 : 0
  const edge = kind === 'guard' ? p.lining : p.edge
  const cap: Cut = (u, v, d) => {
    const t = u * 2 - 1, a = s * PI / 2 + t * (1.75 - .063*v)
    const reaching = heavy ? .046 : lord ? .029 : rider ? .064 : .038
    // A rounded cap rather than an extruded band. The lip descends to
    // a point on the deltoid, leaving a curved cutout at the armpit.
    const theta = .028 + v * (1.522 + reaching * 10 - .42*t*t)
    const radius = .115 + d
    return [(.036 * (v-1) + .012) * s + sin(a)*radius*sin(theta),
      (.092 + d)*cos(theta) - .004 - .006*t*t*(1-v),
      -cos(a) * (radius+.017)*sin(theta)]
  }
  for (let i = count - 1; i >= 0; i--) {
    const leaf: Cut = (u, v, d) => {
      const t = u * 2 - 1, a = s * PI/2 + t * (1.65 - .116 * i)
      const r = .108 - .006 * i + .004 * sin(PI*v) - .009 * v - .016 * t ** 6 + d
      const pitch = lord ? .048 : .037
      const dip = heavy ? .038 * (1 - abs(t)) : .031 * (1 - t*t)
      return [sin(a) * r, .019 - i * pitch - .078 * v - dip + .015 * t * s, -cos(a) * (r+.018)]
    }
    panel(g, lord ? incise(p.shell,grain.reeds) : p.shell, leaf, .312, .082, 13, 3, .008)
    tape(g, graphite, leaf, [.02,.877], [.98,.877], .052, .0018, 16)
    g.cord(edge, Array.from({length: 12},(_,j) => leaf(.028 + .944 * j/11, .95, .0015)), .0029, 5)
    if (lord) {
      for (const u of [.07, .93]) {
        tape(g, p.edge, leaf, [u,.17], [u,.86], .009, .0017, 3)
      }
    }
  }
  panel(g, p.shell, cap, .356, .146, 18, 7, .009)
  const lip = Array.from({length: 16},(_,i) => cap(.021 + i * .958/15,.957,.002))
  g.cord(edge,lip,.0033,5)
  tape(g, heavy ? graphite : p.webbing, cap, [.023,.907], [.977,.907], .018, .0015, 21)
  if (rider || lord) {
    const shield: Cut = (u,v,d) => {
      const a = abs(u * 2 - 1)
      const r = .04 * a ** 2
      return cap(.051 + u * .898, .112 + v * .746 + (1 - 2 * v) * (r + .13 * a ** 4), d + .0045)
    }
    panel(g, lord ? [0x51585a,.354,.61] : p.shell,shield,.262,.115,15,5,.0058)
    if (rider) {
      tape(g,p.edge,shield,[.054,.73],[.47,.83],.027,.001,9)
      tape(g,p.edge,shield,[.47,.83],[.947,.73],.027,.001,9)
      for (const v of [.39,.55,.69]) tape(g, p.webbing,shield,[.74,v],[.812,v+.014],.018,.0015,2)
    }
    for (const u of [.136,.864]) stud(g,edge,shield(u,.702,.001),.0045,s*PI/2+(u-.5)*2.8)
  } else if (!heavy) {
    // Three worn diagonal strokes over soft ivory sleeves.
    for (let i = 0; i < 3; i++) {
      const start = .5 - .172 * s + .055 * i
      tape(g,p.red,cap,[start,.114],[start + s * .094,.896 - .084 * i],.029,.002,10)
    }
    const patch: Cut = (u,v,d) => {
      const a = s * PI/2 + (u-.5) * 2.23
      const r = .096 - .018 * v + d
      return [sin(a)*r,-.018 - .089*v + .035*(u*2-1)**2*v,-cos(a)*(r+.006)]
    }
    panel(g, p.lining, patch,.196,.086,12,3,.008)
    tape(g, p.shell, patch,[.04,.891],[.96,.891],.072,.002,12)
  }
}

function wraps(g: Tailor, kind: Kind, s: number) {
  const p = kit[kind], rider = kind === 'rider', heavy = kind === 'heavy'
  const inside: Cut = (u, v, d) => {
    const a = -s * PI / 2 + (u - 0.5) * 3.78
    const r = 0.069 - 0.021 * v + d
    return [sin(a) * r, -0.046 - 0.178 * v, -cos(a) * (r + 0.003)]
  }
  const count = 4
  for (let i = 0; i < count; i++) {
    const fold: Cut = (u, v, d) => {
      const pleat = heavy ? 0 : (0.048 * sin(5 * u + 1.44 * i) + 0.052 * (u - 0.5)) * s
      const gather = 0.002 * cos(8 * u + i) * (1 - v)
      return inside(u, (i + 1.23 * v - 0.11) / count + pleat, d + gather + 0.004 * v - 0.005 * (2 * u - 1) ** 6)
    }
    const mat = heavy ? graphite : rider ? (i === 2 ? braid : p.textile) : i % 2 ? p.lining : p.textile
    panel(g, mat, fold, 0.217, 0.214 / count, heavy ? 8 : 10, 1, 0.007)
  }
  if (rider) {
    const strap: Cut = (u, v, d) => inside(0.5 + 0.926 * (u - 0.5),
      0.688 + 0.191 * v + 0.128 * s * (u - 0.5), d + 0.008 - 0.013 * (2 * u - 1) ** 10)
    panel(g, p.webbing, strap, 0.198, 0.034, 16, 1, 0.009)
    for (const v of [0.17, 0.83]) tape(g, earth, strap, [0.032, v], [0.968, v], 0.054, 0.0016, 19)
    const u = s > 0 ? 0.685 : 0.282
    buckleFrame(g, s > 0 ? p.edge : buckle, inset(strap, u - 0.101, u + 0.101, -0.113, 1.113), 0.04, 0.041)
    stud(g, buckle, strap(u - 0.158 * s, 0.5, 0.001), 0.0047, -s * 1.363)
    // Leather keeper over the free end, clear of the wrist joint.
    const tab = u - 0.238 * s
    panel(g, umber, inset(strap, tab - 0.031, tab + 0.031, -0.08, 1.1, 0.004), 0.013, 0.041, 1, 1, 0.005)
  }
}

function bracer(g: Tailor, kind: Kind, s: number) {
  const p = kit[kind], lord = kind === 'captain', heavy = kind === 'heavy', guard = kind === 'guard'
  const forearm: Cut = (u, v, d) => {
    const t = 2*u - 1
    const a = s * 1.386 + t * (1.704 - .18 * v)
    const r = .079 - .022 * v + .004 * sin(PI*v) - .009 * t ** 6 + d
    return [r*sin(a),-.023 - .199*v - .031*t*t*(1-1.5*v) + .017*t*s,-(r+.002)*cos(a)]
  }
  panel(g, guard ? p.textile : p.webbing,forearm,.238,.201,11,5,.009)
  if (lord) {
    for (let j = 2; j >= 0; j--) {
      const vane: Cut = (u,v,d) => forearm(.041 + u*.918,
        .052 + j*.267 + .3*v + .17*s*(.5-u) + .048*sin(PI*u), .005+d)
      panel(g, incise(p.shell, j === 1 ? grain.reeds : grain.rings),vane,.211,.077,12,3,.005)
      g.cord(p.edge, Array.from({length: 11},(_,i) => vane(.024 + i*.952/10,.945,.0006)),.0028,5)
    }
  } else if (heavy) {
    for (let j = 0; j < 8; j++) {
      const strip = inset(forearm,.036,.962,.025 + j*.12,.141 + j*.12,.005)
      panel(g, j % 2 ? p.shell : gunmetal,strip,.231,.022,8,1,.0043)
    }
    const rail = inset(forearm,.61,.706,.061,.957,.012)
    panel(g, p.edge,rail,.023,.172,2,5,.005)
    for (const v of [.104,.885]) stud(g,gunmetal,rail(.5,v,.001),.004,s*1.6)
  } else {
    const cover: Cut = (u,v,d) => forearm(.098 + .806*u,.049 + .884*v + .043*abs(2*u-1)**2, d+.006)
    panel(g, p.shell,cover,.188,.181,13,6,.006)
    const insetPanel: Cut = (u,v,d) => {
      const t = u*2-1
      return cover(.218 + .544*u,.072 + .852*v + .072*t*t*(1-2*v),d+.003)
    }
    panel(g,guard ? incise(p.edge,grain.bellows) : p.shell,insetPanel,.098,.151,8,5,.004)
    for (const u of [.168,.832]) {
      tape(g, guard ? p.edge : p.webbing,cover,[u,.095],[u,.91],.012,.0011,6)
      for (const v of [.161,.851]) stud(g,gunmetal,cover(u,v,.002),.003,s*1.386+(u-.5)*2.81)
    }
    if (!guard) {
      for (let i = 0; i < 5; i++) tape(g, p.webbing,insetPanel,
        [.47,.36 + i*.075],[.561,.398 + i*.075],.019,.001,1)
    }
  }
}

// A hinged outer sleeve cut away under the arm. Keep the raised seam and
// the inset within the lip so the elbow can fold into the checking pose.
function upperSleeve(g: Tailor, s: number) {
  const p = kit.rider
  const face: Cut = (u, v, d) => {
    const t = 2 * u - 1
    const a = s * 1.128 + t * (1.601 - .367 * v)
    const r = .101 - .022 * v - .009 * t ** 4 + d
    const y = -.073 - .194 * v + .037 * t * t * v - .019 * s * t * v
    return [sin(a) * r, y, -cos(a) * (r + .006)]
  }
  panel(g, p.lining, face, .241, .198, 10, 4, .007)
  const insetFace: Cut = (u, v, d) => face(.036 + .928 * u,
    .045 + .872 * v - .125 * v * (u*2-1)**2, .005 + d)
  panel(g, p.shell, insetFace, .223, .166, 10, 4, .006)
  for (const u of [.152, .848]) {
    tape(g, p.webbing, insetFace, [u, .103], [u, .885], .012, .0011, 5)
    stud(g, p.webbing, insetFace(u, .834, .001), .0034, s * 1.128 + (2*u-1)*1.32)
  }
  for (const v of [.347, .414]) tape(g, p.edge, insetFace, [.18,v], [.771,v+.258*s], .014, .0014, 8)
  tape(g, p.edge, face, [.07,.945], [.934,.945], .022, .002, 14)
}

function sleeves(g: Tailor, kind: Kind) {
  const p = kit[kind], rider = kind === 'rider', heavy = kind === 'heavy'
  for (const s of [-1, 1]) {
    const side = s === -1 ? 'L' : 'R'
    g.at(`upper${side}`, heavy ? .735 : rider ? .707 : .692, .813)
    g.shell(p.under, [
      [0.071, 0.003, 0.003], [0.054, 0.044, 0.056], [0.023, 0.069, 0.081],
      [-0.021, 0.089, 0.097], [-0.048, 0.089, 0.093], [-0.097, 0.074, 0.083],
      [-0.146, 0.071, 0.076], [-0.193, 0.068, 0.074], [-0.211, 0.061, 0.069],
      [-0.226, 0.067, 0.071], [-0.237, 0.059, 0.065, 0, 0, 0.57],
      [-0.25, 0.065, 0.066], [-0.263, 0.061, 0.062], [-0.279, 0.057, 0.056],
      [-0.296, 0.053, 0.057], [-0.326, 0.05, 0.048],
    ], {
      wrinkle: heavy ? 0.001 : 0.0045, sides: heavy ? 12 : 14,
      deform(v, a, t) { v.y += 0.008 * sin(2 * a + t * 23) * sin(PI * t) },
    })
    if (heavy) {
      g.shell(incise(graphite,grain.bellows), [
        [-.178,.078,.082],[-.203,.079,.084],[-.241,.074,.08],[-.279,.067,.067],[-.285,.052,.052],
      ],{sides:12})
    }
    if (rider) upperSleeve(g, s)
    else if (kind === 'guard') {
      for (let i = 0; i < 4; i++) {
        const width = .083 - .0035 * i
        rim(g, p.textile, -.156 - i * .035, width, width + .004, .041, s * .118, 0, 14)
      }
    } else if (heavy) {
      rim(g, gasket, -.155, .081, .088, .046, s * .167, 0, 14)
      rim(g, p.textile, -.144, .085, .089, .017, s * .167, 0, 14)
    } else {
      for (const y of [-.196,-.228]) rim(g, p.under, y, .074, .078, .032, s * .163, 0, 14)
    }
    pauldron(g, kind, s)
    g.at(`lower${side}`, .766, .814)
    g.oval(p.under, [0, 0, 0], [0.055, 0.057, 0.061], 10, 5)
    g.shell(p.under, [
      [0, 0.053, 0.052], [-0.022, 0.057, 0.062], [-0.066, 0.065, 0.068],
      [-0.101, 0.059, 0.062], [-0.159, 0.05, 0.052],
      [-0.205, 0.042, 0.044], [-0.252, 0.039, 0.041], [-0.274, 0.035, 0.036],
    ], { wrinkle: 0.002, sides: 12 })
    wraps(g, kind, s)
    bracer(g, kind, s)
    rim(g, gasket, -0.234, 0.055, 0.057, 0.036, 0, 0, 12)
    rim(g, p.edge, -0.232, 0.057, 0.059, 0.008, 0, 0, 12)
    rim(g, rider ? p.lining : p.webbing, -0.257, 0.048, 0.049, 0.026, -0.072 * s, 0, 12)
    g.at(`wrist${side}`)
    g.shell(graphite, [
      [0.022, 0.034, 0.034], [0.013, 0.038, 0.038], [0, 0.037, 0.037],
      [-0.016, 0.036, 0.035], [-0.029, 0.033, 0.034], [-0.048, 0.031, 0.03],
      [-0.066, 0.027, 0.028], [-0.083, 0.02, 0.021],
    ], { sides: 12, wrinkle: 0.001 })
    for (let i = 0; i < 2; i++) {
      const r = 0.04 - 0.0025 * i
      rim(g, rider ? umber : p.webbing, -0.008 - 0.015 * i, r, r, 0.013, 0, 0, 10)
    }
  }
}

export function arms(g: Tailor, kind: Kind) {
  sleeves(g, kind)
  gloves(g, kind)
  weapon(g, kind)
}
