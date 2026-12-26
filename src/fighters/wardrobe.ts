import type { Kind } from '../shared'
import { cloth, enamel, grain, hide, incise, metal } from './tailor'
import type { Finish, Point, Tailor } from './tailor'
import { inset, panel, stud, tape } from './harness'
import type { Cut } from './harness'
import { breastplate } from './plates'

export const graphite = hide(0x242529)
export const black = cloth(0x17181c)
export const brass = metal(0xaa9169)
export const steel = metal(0x858383)
export const buckle = metal(0x494849)
export const earth = hide(0x594e43)
export const umber = hide(0x403a35)

export interface Palette {
  shell: Finish
  edge: Finish
  under: Finish
  webbing: Finish
  textile: Finish
  lining: Finish
  red: Finish
}
export const kit: Record<Kind, Palette> = {
  rider: {
    shell: [0xa69a89, .455, .325], edge: [0xbeb19b, .402, .45], under: cloth(0x4b4844),
    webbing: hide(0x63594e), textile: cloth(0x8d8376), lining: cloth(0x6c6156), red: hide(0x643a2c),
  },
  guard: {
    shell: enamel(0xd7d5ce), edge: enamel(0xb8b5af), under: cloth(0x7b7874),
    webbing: hide(0x393734), textile: cloth(0xb5b3ad), lining: cloth(0x928e85), red: hide(0x821d18),
  },
  heavy: {
    shell: [0x3b4041, .343, .52], edge: metal(0x707675), under: cloth(0x202223),
    webbing: hide(0x1d2022), textile: cloth(0x2c2e2f), lining: cloth(0x242627), red: cloth(0x393635),
  },
  captain: {
    shell: [0x49473d, .424, .46], edge: metal(0x8c8069), under: cloth(0x171819),
    webbing: hide(0x292520), textile: cloth(0x302e29), lining: cloth(0x202124), red: cloth(0x4b4336),
  },
}

/** A moulded lip hides the join between two adjoining pieces. */
export function rim(
  g: Tailor, mat: Finish, y: number, rx: number, rz: number, height: number,
  lean = 0, z = 0, sides = 16,
) {
  const h = height * 0.5
  g.shell(mat, [
    [y + h, rx - 0.006, rz - 0.006, 0, z, 0.72],
    [y + h * 0.68, rx, rz, 0, z, 1.25],
    [y - h * 0.7, rx, rz, 0, z],
    [y - h, rx - 0.006, rz - 0.006, 0, z, 0.58],
  ], { sides, deform(p) { p.y += p.x * lean } })
}

const { cos, sin, abs, PI } = Math
const canvas = cloth(0x766454)
const { max,min } = Math
const flax = cloth(0xd5b482)
const soot = hide(0x35302a)

function belt(g: Tailor, kind: Kind) {
  const p = kit[kind], heavy = kind === 'heavy', rider = kind === 'rider', lord = kind === 'captain'
  g.at('hips')
  g.shell(p.under, [
    [.168,.14,.11], [.112,.155,.117], [.052,.165,.121], [.006,.171,.123],
    [-.044,.162,.12], [-.088,.114,.105], [-.118,.063,.074], [-.125,.041,.048],
  ], { sides:18, exponent:.846, wrinkle: .003 })
  // The belt and pelvic plate rotate with the pelvis. The lower edge is
  // scalloped over each hip so the leg can lift without striking a pouch.
  const band: Cut = (u,v,d) => {
    const a = (u-.5)*2*PI
    const x = sin(a), z = cos(a)
    const y = .154 - .055*v - .024*max(0,z)**4 + (heavy ? .039 : rider ? 0 : -.016)*x
    return [x*(.162 + .007*v + d), y, -z*(.132 + .005*v + d)]
  }
  panel(g, heavy ? graphite : p.webbing,band,1.01,.057,32,2,.007)
  for (const v of [.079,.89]) tape(g,rider?p.edge:lord?p.webbing:p.lining,band,[.005,v],[.995,v],.059,.001,33)
  if (rider || lord || heavy) {
    const apron: Cut = (u,v,d) => {
      const t = 2*u-1, width = lord ? .071 : heavy ? .113 : .081
      const edge = abs(t)**2
      return [t*width*(1-.39*v), .102 - (lord ? .278 : heavy ? .22 : .177)*v + .037*edge*v,
        -.133 - .021*sin(PI*v) + .037*edge - d + .03*v*v]
    }
    panel(g,lord?incise(p.shell,grain.reeds):heavy?p.webbing:p.shell,apron,.155,.234,12,7,.008)
    if (rider) {
      const centre: Cut = (u,v,d) => apron(.214 + .572*u,.268 + .681*v+.061*abs(2*u-1)**2*(1-2*v),.006+d)
      panel(g,p.webbing,centre,.086,.144,7,4,.006)
      panel(g,p.shell,inset(centre,.039,.961,.025,.956,.002),.083,.136,6,4,.005)
      for (const u of [.132,.868]) tape(g,p.edge,centre,[u,.078],[u,.874],.032,.001,6)
    } else if (lord) {
      for (const v of [.453,.887]) {
        g.cord(p.edge, Array.from({length:13},(_,i)=>apron(.043 + i*.914/12,v-.106*abs(i/6-1),.001)),.0029,5)
      }
    }
  }
  const clasp = rider ? .5 : heavy ? .304 : lord ? .711 : .624
  const w = rider ? .047 : heavy ? .029 : lord ? .024 : .042
  const front: Cut = (u,v,d) => band(clasp + (u*2-1)*w*(1-v*.193),
    -.041 + 1.139*v + .054*(u*2-1)**4*(1-2*v),.01+d)
  panel(g, rider ? p.shell : heavy ? graphite : buckle,front,2*w,.066,8,4,.009)
  if (rider) {
    // Hinge blocks either side of the centre clasp. The ridges step behind
    // the thumb release and the front plate floats over the pelvic insert.
    for (const s of [-1, 1]) {
      const plate: Cut = (u, v, d) => band(.5 + s * .088 + .068 * (u - .5),
        .056 + .906 * v, .006 + d)
      panel(g, p.shell, plate, .071, .052, 5, 2, .004)
      for (const v of [.25,.48,.71]) tape(g, p.webbing, plate, [.14,v],[.86,v],.09,.0012,5)
      for (const u of [.097,.903]) stud(g,p.edge,plate(u,.468,.001),.0028,s*.53)
    }
  }
  if (kind === 'guard') {
    for(const u of [.247,.715]) {
      stud(g,steel,front(u,.52,.001),.0123,.806)
      stud(g,graphite,front(u,.52,.008),.0072,.806)
    }
    const strap: Cut = (u,v,d) => {
      const a = (u-.5)*2*PI
      return [sin(a)*(.172+d), .061-.029*v+.053*sin(a), -cos(a)*(.134+d)]
    }
    panel(g,p.webbing,strap,1.055,.031,33,2,.007)
    tape(g,p.edge,strap,[0,.411],[1,.411],.103,.001,32)
  } else {
    panel(g, rider ? p.webbing : p.edge, inset(front,.126,.874,.218,.677,.003),1.6*w,.032,5,1,.004)
    for(const u of [.233,.767]) stud(g,rider?p.edge:graphite,front(u,.491,.004),.0031,(clasp-.5)*2*PI)
  }
  for(const u of [.103,.224,.319,.681,.776,.897]) {
    const tab = inset(band,u-.014,u+.014,-.087,1.098,.005)
    panel(g,rider ? p.shell : p.webbing,tab,.028,.062,3,2,.0042)
    tape(g,rider ? p.edge : buckle,tab,[.241,.49],[.763,.49],.07,.001,2)
  }
}

function cuirass(g: Tailor, kind: Kind) {
  g.at('chest')
  const p = kit[kind]
  g.shell(p.under, [
    [.537,.067,.071], [.49,.091,.074], [.46,.142,.095], [.437,.175,.107],
    [.396,.184,.115], [.337,.177,.12,0,-.004], [.235,.151,.106],
    [.148,.134,.1], [.048,.129,.097], [-.03,.107,.084],
  ], { sides: 16, wrinkle: .002, exponent: .868 })
  breastplate(g, kind,p)
}

/** Circumferential patterns follow the leg taper. A bias cut lets the rear
 * edge rise out of the crease at the back of the knee. */
type Fit = (angle: number, distance: number, depth: number) => Point

function band(
  g: Tailor, mat: Finish, fit: Fit, y: number, height: number, slope: number, lift: number, covered = false,
) {
  const strip: Cut = (u, v, r) => {
    const a = PI * (u * 2 - 1)
    return fit(a, y + (v - 0.5) * height + sin(a) * slope, lift + r)
  }
  if (covered) {
    // Only the rear half is visible between the greave edges.
    panel(g, mat, inset(strip, 0.705, 1.295, 0, 1), 0.291, height, 8, 1, 0.006)
  } else {
    panel(g, mat, strip, 0.52, height, 18, 1, 0.006)
  }
  return strip
}

function thigh(g: Tailor, kind: Kind, s: number) {
  const p = kit[kind], rider = kind === 'rider', lord = kind === 'captain', heavy = kind === 'heavy'
  g.at(s < 0 ? 'thighL' : 'thighR')
  const fit: Fit = (a,y,d) => {
    const knee = min(1,max(0,(y-.172)/.241))
    const belly = Math.exp(-(((y-.123)/.122)**2))
    const r = .078 + .006*belly - .021*knee
    const quad = .006*belly - .004*knee
    return [sin(a)*(r+d) - .003*s*knee, -y,
      -.007*belly - cos(a)*(r+.011+quad+d)]
  }
  const trousers: Cut = (u,v,d) => {
    const a = (u-.5) * PI * 2
    const y = -.045 + .502*v
    const bunch = sin(a*6 + 31*v) + .61*sin(a*8 - v*42) + .69*cos(a*3+v*72)
    const pleat = .0018*(.61 + .39*cos(v*2*PI)) * bunch
    return fit(a,y,d+pleat)
  }
  panel(g, kind === 'guard' ? p.lining : p.under,trousers,.567,.485,16,11,.006)
  for(let i=0;i<4;i++) {
    const fold: Cut = (u,v,d) => {
      const a = PI + (u-.5)*4.11
      return fit(a,.32+.025*i+.029*v+.009*sin(2*a+i*.51),.003+.003*sin(v*PI)+d)
    }
    panel(g,kind==='guard'?p.textile:p.under,fold,.316,.03,8,1,.006)
  }
  if (rider) {
    const thigh: Cut = (u,v,d) => {
      const t = u*2-1, a = s*.884 + t*(1.31-.157*v)
      const rise = .036 - .024*t*s + .071*abs(t)**4
      return fit(a,rise + (.362 - .029*t*t - rise)*v,.007 + d + .004*sin(PI*v))
    }
    panel(g,p.shell,thigh,.219,.317,12,7,.007)
    const crest: Cut = (u,v,d) => {
      const t = 2*u-1
      return thigh(.459 - .092*s + (u-.5)*.351 + .119*s*v,.099 + .815*v + .077*t*t*(1-2*v),d+.004)
    }
    panel(g,p.edge,crest,.086,.261,6,7,.006)
    for (const u of [.123,.861]) {
      tape(g,p.webbing,thigh,[u,.089],[u,.876],.012,.0015,11)
      for (const v of [.22,.684]) stud(g,p.webbing,thigh(u,v,.001),.0032,s*.97 + (u-.5)*2.64)
    }
    for(let i=0;i<3;i++) {
      const v = .122 + .049*i
      tape(g,p.webbing,crest,[.235,v],[.771,v+.016],.016,.0017,4)
    }
    for (let i=0;i<4;i++) {
      const row: Cut = (u,v,d) => {
        const a = s*1.47 + (u-.5)*3.78
        return fit(a,.015+.017*i+.02*v+.044*cos(a), .011+.003*sin(v*PI)+d)
      }
      panel(g,graphite,row,.342,.022,10,1,.005)
    }
  } else if (lord || heavy) {
    const scale: Cut = (u,v,d) => {
      const t = u*2-1
      const a = s * 1.079 + t*(1.43 - .139*v)
      const drop = lord ? .322 : .375
      return fit(a, -.037 + v*drop + .032*t*t*(1-2*v) + .036*s*t*(1-v),
        .011 + .008*v + .009*v*v + d)
    }
    const layers = lord ? 4 : 1
    for (let j=layers-1;j>=0;j--) {
      const leaf: Cut = (u,v,d) => {
        const t = 2*u-1
        return scale(u,(j + (lord ? 1.146 : .998)*v)/layers - .058*t*t, d + (lord ? .008*(1-v) : 0))
      }
      panel(g,lord?incise(p.shell,grain.reeds):p.webbing,leaf,.271,.374/layers,12,lord ? 2 : 5,.008)
      g.cord(lord?p.edge:buckle,Array.from({length:12},(_,i)=>leaf(.018+i*.964/11,.953,.001)),lord?.0027:.0021,5)
      for (const u of [.061,.939]) tape(g,lord?p.edge:p.textile,leaf,[u,.081],[u,.923],.013,.002,5)
    }
    if (heavy) {
      // A flared dust skirt hangs over the black thigh protection.
      const over: Cut = (u,v,d) => {
        const a = s * 1.372 + (u-.5) * (2.442 + v*.364)
        const fall = v * (.304 + .069 * sin(a*s-.772)) - .056 + .054 * (1-u)
        const ridge = .018 + .013*v*v + .005*sin(18*u+2*v) + .003*sin(33*u+5*v)
        return fit(a,fall,ridge+d)
      }
      panel(g,p.textile,over,.356,.374,22,8,.005)
      tape(g,p.webbing,over,[.108,.041],[.108,.957],.038,.0015,6)
      for (const v of [.911,.951]) tape(g,p.webbing,over,[.019,v],[.976,v],.009,.0019,25)
      for (const u of [.11,.63]) stud(g,buckle,over(u,.094,.001),.005,s*1.13 + (u-.5)*2.798)
    }
  } else {
    const insert: Cut = (u,v,d) => {
      const t = u*2-1
      return fit(t*1.061 + s*1.051,.062+.279*v+.042*t*t*(1-2*v),.005+d)
    }
    panel(g,p.textile,insert,.183,.279,12,6,.006)
    for(const u of [.135,.865]) tape(g,p.edge,insert,[u,.081],[u,.934],.02,.002,7)
    band(g,p.webbing,fit,.072,.036,s*.032,.01)
    for (let j=0;j<3;j++) {
      const y = .478+j*.121
      tape(g, p.lining,insert,[.129,y],[.902,y],.019,.002,7)
    }
  }
}

function shin(g: Tailor, kind: Kind, s: number) {
  const p = kit[kind], rider = kind === 'rider', lord = kind === 'captain'
  const heavy = kind === 'heavy'
  g.at(s === 1 ? 'shinR' : 'shinL', lord ? .647 : .742, .851)
  g.oval(p.under, [0, 0, 0], [0.073, 0.08, 0.079], 10, 6)
  for (let i = 0; i < 4; i++) {
    const y = 0.063 - 0.031 * i
    g.shell(i % 2 ? p.under : graphite, [
      [y, 0.069, 0.075, 0, 0, 0.56], [y - 0.01, 0.077, 0.082, 0, 0, 1.15],
      [y - 0.03, 0.076, 0.082], [y - 0.038, 0.068, 0.073, 0, 0, 0.52],
    ], { angle: PI, arc: 3.49, sides: 8, deform(v) { v.y += v.x * 0.071 * s } })
  }
  // One continuous liner through the knee. The top corners of the hard cup
  // drop away so the thigh can fold over them during a tucked roll.
  const knee: Cut = (u, v, d) => {
    const t = 2 * u - 1, a = t * (1.98 - 0.14 * cos(v * 2 * PI))
    const arch = sin(v * PI)
    const dip = heavy ? 0.028 * v ** 3 * Math.max(0, cos(a)) ** 2 : 0
    const turn = kind === 'guard' ? 2.81 : 1.46
    return [sin(a) * (0.069 + (heavy ? 0.021 : 0.016) * arch + d),
      0.102 - 0.182 * v - (0.049 - 0.094 * v) * abs(t) ** turn - dip,
      -cos(a) * (0.086 + 0.024 * arch + d - 0.036 * (1 - v) ** 15) - 0.006]
  }
  panel(g, graphite, knee, 0.32, 0.192, 10, 3, 0.014)
  const cup = inset(knee, 0.064, 0.936, 0.06, 0.94, 0.008)
  panel(g, p.shell, cup, 0.28, 0.172, 12, 4, 0.011)
  const boss: Cut = (u, v, d) => {
    const t = 2 * u - 1
    const w = heavy ? 0.279 - 0.153 * v : 0.245 - 0.051 * v
    return cup(0.5 + t * w, 0.292 + v * 0.594 + 0.092 * abs(t) * (1 - v * 2),
      0.007 + d + (1 - abs(t)) * (heavy ? 0.013 : 0.006))
  }
  panel(g, p.shell, boss, 0.141, 0.111, 6, 3, 0.009)
  tape(g, rider ? p.webbing : p.edge, cup, [0.071, 0.17], [0.929, 0.17], 0.054, 0.002, 16)
  if (kind === 'guard') {
    for (const v of [0.358, 0.608]) tape(g, p.edge, boss, [0.223, v], [0.777, v], 0.056, 0.002, 7)
  } else if (lord) {
    for (const edge of [-1, 1]) {
      tape(g, p.edge, boss, [0.5 + 0.271 * edge, 0.139], [0.5 + 0.112 * edge, 0.837], 0.036, 0.002, 6)
    }
  } else if (rider && s === -1) {
    // A torn knee patch has been whipstitched back to the leather.
    tape(g, earth, boss, [0.22, 0.68], [0.667, 0.28], 0.072, 0.002)
    for (let j = 0; j < 4; j++) {
      const t = 0.243 + j * 0.116
      tape(g, flax, boss, [t, 0.832 - t], [t + 0.082, 0.977 - t], 0.014, 0.003, 2)
    }
  }
  const u = s === 1 ? 0.907 : 0.093
  panel(g, rider ? p.webbing : p.edge, inset(cup, u - 0.068, u + 0.068, 0.24, 0.811, 0.007),
    0.04, 0.081, 3, 3, 0.009)
  stud(g, graphite, cup(u, 0.511, 0.009), 0.015, 1.431 * s)
  stud(g, lord ? brass : steel, cup(u, 0.511, 0.018), 0.0076, 1.431 * s)
  const calf: Fit = (a, y, d) => {
    const arch = Math.exp(-(((y - 0.151) / 0.104) ** 2))
    const ankle = Math.max(0, (y - 0.309) / 0.119)
    const rx = 0.053 + arch * 0.024 - ankle * 0.003
    const rz = 0.06 + arch * 0.032 - ankle * 0.004
    return [(rx + d) * sin(a), -y, 0.019 * arch - (rz + d) * cos(a)]
  }
  const sleeve: Cut = (u, v, d) => calf((u - 0.5) * 2 * PI, 0.028 + v * 0.437,
    d + 0.0024 * sin(v * 48 + u * 4 * PI) + 0.002 * cos(u * 10 * PI + v * 7))
  panel(g, kind === 'guard' ? p.lining : rider ? p.under : graphite, sleeve, 0.405, 0.437, 12, 7, 0.006)
  const back: Cut = (u, v, d) => {
    const t = 2 * u - 1
    return calf(PI + t * (0.889 - v * 0.387) + s * 0.089, 0.086 + 0.275 * v + 0.019 * abs(t), d + 0.006)
  }
  panel(g, p.webbing, back, 0.136, 0.265, 4, 4, 0.008)
  for (const u of [0.149, 0.851]) {
    tape(g, rider ? canvas : p.lining, back, [u, 0.081], [u, 0.935], 0.021, 0.001, 10)
  }
  for (let i = 0; i < 3; i++) {
    const strip = band(g, i === 1 ? graphite : p.webbing, calf, [0.114, 0.254, 0.317][i],
      i === 0 ? 0.037 : 0.03, (i === 1 ? -0.021 : 0.017) * s, 0.012, true)
    const t = 0.5 + 0.386 * s
    const keeper = inset(strip, t - 0.028, t + 0.028, -0.18, 1.18, 0.006)
    panel(g, rider ? earth : buckle, keeper, 0.025, 0.041, 1, 1, 0.006)
    tape(g, i === 1 && s > 0 ? p.red : p.edge, keeper, [0.36, 0.051], [0.36, 0.949], 0.16, 0.001, 1)
  }
  const greave: Cut = (u, v, d) => {
    const t = u * 2 - 1
    const arc = kind === 'guard' ? 1.32 : heavy ? 1.852 : 1.74
    const a = t * (arc - 0.222 * v) + 0.1 * s
    const length = kind === 'guard' ? 0.262 : heavy ? 0.333 : 0.298
    const y = 0.056 + length * v + 0.027 * t * t * (1 - v * 2)
    const peak = heavy ? 0.024 : 0.013
    return calf(a, y, 0.017 + peak * Math.max(0, cos(a)) ** 9 + d)
  }
  panel(g, p.shell, greave, 0.243, 0.307, 12, 7, 0.017)
  const ridge = 0.5 - 0.033 * s
  if (lord) {
    // Narrow splints under two wraparound lacings leave the calf free.
    for (let i = -2; i <= 2; i++) {
      const u = 0.5 + 0.189 * i
      const splint = inset(greave, u - 0.089, u + 0.089, 0.043, 0.962, 0.008)
      panel(g, p.shell, splint, 0.055, 0.279, 2, 4, 0.009)
      if (!i) tape(g, p.edge, splint, [0.5, 0.044], [0.5, 0.971], 0.053, 0.001, 9)
    }
    for (const v of [0.21, 0.708]) {
      const cord: Cut = (u, t, d) => greave(u, v + 0.055 * t + 0.077 * s * (u - 0.5), 0.014 + d)
      panel(g, p.textile, cord, 0.302, 0.016, 14, 1, 0.006)
      tape(g, p.edge, cord, [0.034, 0.654], [0.966, 0.654], 0.103, 0.002, 15)
    }
  } else if (heavy) {
    // The ridge over the tibia continues the mitred edge on the outer thigh.
    const vane: Cut = (u, v, d) => {
      const t = 2 * u - 1
      const a = ridge + t * (0.294 - 0.196 * v)
      const lift = 0.009 + 0.009 * sin(PI * v) * (1 - abs(t))
      return greave(a, 0.037 + 0.919 * v + (1 - v * 2) * 0.155 * abs(t), lift + d)
    }
    panel(g, p.shell, vane, 0.119, 0.303, 8, 8, 0.012)
    for (const u of [0.078, 0.922]) tape(g, p.edge, vane, [u, 0.11], [u, 0.792], 0.028, 0.002, 8)
  } else {
    for (const side of [-1, 1]) {
      const channel: Cut = (u, v, d) => {
        const w = (1 - v * 0.32) * (0.125 + (side > 0 ? u : 1 - u) * 0.211)
        return greave(ridge + w * side, 0.095 + 0.823 * v + 0.207 * (w - 0.23), d + 0.005)
      }
      panel(g, rider ? side === s ? earth : soot : p.shell, channel, 0.052, 0.23, 3, 6, 0.006)
      tape(g, rider ? canvas : p.edge, channel, [0.5, 0.09], [0.5, 0.932], 0.067, 0.001, 9)
    }
  }
  if (kind === 'guard' || rider) {
    // Overlapping gaiters keep the grit out of the boot. The leading wrap
    // rises on the inside and disappears beneath the splint.
    const count = rider ? 2 : 4
    for (let i = 0; i < count; i++) {
      const y = -0.383 + i * 0.021
      const r = 0.068 + i * 0.002
      g.shell(rider ? i ? canvas : p.lining : p.textile, [
        [y + 0.024, r - 0.008, r + 0.002], [y + 0.012, r, r + 0.013, 0, 0, 1.13],
        [y - 0.008, r, r + 0.011], [y - 0.014, r - 0.005, r + 0.006, 0, 0, 0.51],
      ], { sides: 14, wrinkle: 0.0018,
        deform(v, a) { v.y += 0.01 * s * sin(a + 0.86 * i) + 0.004 * sin(3 * a - 0.89 * i) },
      })
    }
  }
  if (rider) {
    // Hand wound puttees run under the shin splint at each side.
    for (let j = 0; j < 3; j++) {
      const binding: Cut = (u, v, d) => calf(PI + (u - 0.5) * 3.153,
        0.138 + 0.029 * j + 0.028 * v - s * (u - 0.5) * 0.033, 0.015 + d - 0.012 * (u * 2 - 1) ** 8)
      panel(g, j === 1 ? canvas : earth, binding, 0.25, 0.032, 8, 1, 0.006)
    }
  }
  for (let i = 0; i < 3; i++) {
    rim(g, i === 0 ? p.webbing : graphite, -0.359 - i * 0.029,
      0.062 - i * 0.002, 0.071 - i * 0.001, 0.032, -s * 0.089, 0, 12)
  }
}

/** Build the boot along the length of the foot.
 * The laces share the curved instep and the toe rolls up from the sole. */
function boot(g: Tailor, kind: Kind, s: number) {
  const p = kit[kind]
  g.at(s === 1 ? 'footR' : 'footL', .873, .954)
  const last = [
    // Half width, upper height. Heel to toe.
    [0.001, 0.024], [0.048, 0.056], [0.058, 0.073], [0.063, 0.076], [0.061, 0.058],
    [0.056, 0.027], [0.059, 0.008], [0.064, -0.004], [0.066, -0.013], [0.064, -0.016],
    [0.059, -0.021], [0.048, -0.027], [0.001, -0.042],
  ]
  const instep: Cut = (u, v, d) => {
    const t = v * (last.length - 1), j = Math.min(last.length - 2, Math.floor(t))
    const w = last[j][0] + (last[j + 1][0] - last[j][0]) * (t - j)
    const h = last[j][1] + (last[j + 1][1] - last[j][1]) * (t - j)
    const a = (u - 0.5) * PI
    return [(w + d) * sin(a) - 0.009 * s * v ** 2,
      -0.061 + (0.061 + h + d) * Math.max(0, cos(a)) ** 0.638, 0.076 - v * 0.302]
  }
  const leather = kind === 'rider' ? umber : kind === 'guard' ? p.lining : graphite
  const cap = kind === 'guard' ? p.edge : kind === 'rider' ? soot : p.shell
  panel(g, leather, instep, 0.196, 0.31, 7, 10, 0.008)
  panel(g, cap, inset(instep, 0, 1, 0.696, 1, 0.004), 0.19, 0.095, 7, 2, 0.006)
  tape(g, kind === 'rider' ? canvas : p.webbing, instep, [0.039, 0.745], [0.961, 0.745], 0.009, 0.0055, 8)
  // Reinforced heel, leather pull loop and a bound top edge.
  g.shell(leather, [
    [0.064, 0.052, 0.057], [0.039, 0.062, 0.07, 0, 0, 1.12],
    [-0.042, 0.063, 0.076], [-0.062, 0.06, 0.077, 0, 0, 0.67],
  ], { angle: PI, arc: 3.64, sides: 12, deform(v, a) { v.y -= sin(a) ** 2 * 0.024 } })
  rim(g, graphite, 0.043, 0.064, 0.072, 0.034, -s * 0.1, 0, 13)
  const pull: Cut = (u, v, d) => [(0.5 - u) * 0.027, 0.061 - v * 0.115, 0.075 + 0.007 * v + d]
  panel(g, p.webbing, pull, 0.029, 0.114, 1, 2, 0.007)
  tape(g, p.lining, pull, [0.5, 0.11], [0.5, 0.94], 0.14, 0.001, 2)
  for (let j = 0; j < 3; j++) {
    const v = 0.394 + j * 0.083
    for (const u of [0.289, 0.711]) {
      tape(g, kind === 'rider' ? canvas : p.webbing, instep, [u, v], [1 - u, v + 0.086],
        0.017, 0.004 + u * 0.002, 4)
    }
  }
  g.shell(graphite, [
    [-0.055, 0.064, 0.148, 0, -0.075], [-0.059, 0.07, 0.154, 0, -0.075, 1.23],
    [-0.065, 0.069, 0.155, 0, -0.075], [-0.069, 0.066, 0.154, 0, -0.075, 0.57],
    [-0.082, 0.069, 0.154, 0, -0.075], [-0.085, 0.065, 0.145, 0, -0.075],
    [-0.085, 0.001, 0.001, 0, -0.075],
  ], {
    sides: 16, exponent: 0.636,
    deform(v) {
      const t = (0.076 - v.z) / 0.302
      v.x = v.x * (1 - 0.174 * Math.exp(-(((t - 0.414) / 0.142) ** 2))) - 0.009 * s * t ** 2
      v.y += Math.max(0, t - 0.834) ** 2 * 0.349
    },
  })
  // The roll exposes both soles. Reverse the tread under the heel and
  // leave space for the instep to flex. The lugs form the contact plane.
  for (const t of [0.12, 0.216, 0.308, 0.518, 0.616, 0.714, 0.812]) {
    const heel = t < 0.4
    const tread: Cut = (u, v, d) => {
      const x = (u * 2 - 1) * (heel ? 0.047 : 0.052)
      return [x - 0.009 * s * t ** 2, -0.089 - d,
        0.076 - t * 0.302 + (v - 0.5) * 0.018 + abs(x) * (heel ? -0.28 : 0.28)]
    }
    panel(g, soot, tread, 0.1, 0.018, 2, 1, 0.005)
  }
}

export function dressBody(g: Tailor, kind: Kind) {
  belt(g, kind)
  cuirass(g, kind)
  for (const s of [-1, 1]) {
    thigh(g, kind, s)
    shin(g, kind, s)
    boot(g, kind, s)
  }
}
