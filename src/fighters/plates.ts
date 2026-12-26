import { grain, hide, incise, metal, type Finish, type Point, type Tailor } from './tailor'
import { inset, panel, stud, tape, type Cut } from './harness'
import type { Kind } from '../shared'
import type { Palette } from './wardrobe'

const { abs, cos, sin, PI, max, min } = Math
const seal = hide(0x1c1c1e)
const sealEdge = metal(0x484541)
const nickel = metal(0x9d9689)
const clamp = (t: number) => min(1, max(0, t))
const rounded = (x: number) => Math.sign(x) * abs(x) ** .873

// Neutral rib cage. Every panel, seam and fitting follows the same tapered
// cross sections. All additional offsets are real depths, measured in metres.
function body(angle: number, y: number, lift: number): Point {
  const rib = clamp((y - .118) / .213)
  const shoulder = clamp((y - .391) / .082)
  const w = .148 + .035 * rib - .032 * shoulder
  const d = .114 + .011 * rib - .024 * shoulder
  return [rounded(sin(angle)) * (w + lift), y, -rounded(cos(angle)) * (d + lift) - .005 * rib]
}

function line(g: Tailor, mat: Finish, cut: Cut, a: [number,number], b: [number,number], r: number, n = 10) {
  g.cord(mat, Array.from({length:n+1},(_, i) => cut(a[0] + (b[0]-a[0])*i/n, a[1] + (b[1]-a[1])*i/n, .0012)),r,5)
}

export function breastplate(g: Tailor, kind: Kind, p: Palette) {
  const liner: Cut = (u,v,d) => body((u-.5) * 2*PI, .466 - .488*v, d)
  panel(g, kind === 'guard' ? p.textile : p.webbing, liner, 1.06, .488, 25, 8, .008)
  // Stretch gusset under the bottom plate, overlapping the pelvic band.
  g.shell(incise(kind === 'guard' ? p.textile : p.webbing, grain.bellows), [
    [.134,.149,.118],[.099,.154,.123],[.046,.153,.124],
    [.014,.155,.123],[-.01,.149,.119],[-.035,.136,.107],
  ], { sides: 20, exponent: .816, wrinkle:.001 })
  if (kind === 'guard') return carrier(g,p)
  if (kind === 'heavy') return pressureHull(g,p)
  if (kind === 'captain') return corselet(g,p)
  pressureJacket(g,p)
}

function carrier(g: Tailor, p: Palette) {
  // Tailored white shell, separate soft side walls and a slim ventilated
  // insert on the back. The shoulder yoke crosses above the armholes.
  for (const rear of [false,true]) {
    const bib: Cut = (u,v,d) => {
      const t = u*2-1
      const a = t * (1.002 - .356*(1-v)**4 - .061*v**2)
      const y = .456 - .434*v - (.041 - .063*v) * t*t
      return body(a + (rear ? PI : 0),y,.015 + d + .004 * cos(a*2) * sin(v * 6))
    }
    panel(g,p.shell,bib,.364,.42,18,9,.011)
    for (const s of [-1,1]) {
      const x = .5 + .437 * s
      tape(g,p.edge,bib,[x,.049],[x-.052*s,.963],.016,.0019,14)
      const yoke: Cut = (u,v,d) => {
        const t = (s>0?u:1-u)
        const a = (1.31 - t*.526) + v*.18
        return body((rear ? PI : 0) + a*s,.455 - .391*v - .042*(1-t),.011 + .007 * sin(v*PI) + d)
      }
      panel(g,p.textile,yoke,.107,.391,6,9,.009)
      for (let k = 0; k < 4; k++) {
        const strip = inset(yoke,.109,.89,.241+.035*k,.265+.035*k,.002)
        panel(g,p.lining,strip,.072,.009,4,1,.003)
      }
      for (let k = 0; k < 3; k++) {
        const t = .49 + k * .151
        tape(g,p.edge,yoke,[.036,t],[.952,t+s*.034],.039,.0025,6)
      }
      stud(g, nickel, bib(x - s*.072,.156,.003),.0048,s*.683 + (rear?PI:0))
    }
    if (!rear) {
      for (let j = 0; j < 3; j++) {
        const a = .502 + (j-1) * .044
        const stripe: Cut = (u,v,d) => {
          const width = (.028 - .021*v**4) * (.87 + .115 * sin(23*v+2.8*j) + .05*sin(v*68))
          return bib(a + (u-.5)*width + .056*v + .0017*sin(v*24+j), .018 + (.288-.033*j)*v, .002+d)
        }
        panel(g,p.red,stripe,.012,.117,2,14,.00062)
      }
      tape(g,p.edge,bib,[.497,.428],[.497,.957],.009,.002,7)
      continue
    }
    const pack: Cut = (u,v,d) => bib(.282 + .436*u + .053*(1-2*u)*v**4, .179 + .463*v + .037*(2*u-1)**4*(1-2*v), d + .017)
    panel(g,p.edge,pack,.176,.198,10,6,.014)
    panel(g,metal(0x827868),inset(pack,.085,.915,.083,.902,.004),.148,.169,9,6,.007)
    for (let j=0;j<6;j++) {
      const y = .208 + j*.099
      panel(g,sealEdge,inset(pack,.316,.684,y,y+.048,.007),.067,.01,4,1,.0034)
    }
  }
}

function pressureHull(g: Tailor, p: Palette) {
  for (let i=0;i<8;i++) {
    const rib: Cut = (u,v,d) => {
      const a = (u-.5)*4.26, y = .221 - i*.023 - v*.031 - .014*sin(a)**2
      return body(a, y, .006 + .007*sin(v*PI) + .002 * sin(a*3+i) + d)
    }
    panel(g, i%2?p.webbing:seal,rib,.662,.031,22,2,.005)
  }
  const cuirass: Cut = (u,v,d) => {
    const t = 2*u-1, a = t*(1.425 - .538*(1-v)**3)
    const turn = max(0,1-abs(t)*2.03)
    const y = .446 - v*.297 - .037*t*t*(1-v) + .062*turn*v
    const ridge = .011 * max(0,1-abs(.37-abs(t))*3.1) * sin(v*PI)
    return body(a,y,d+.014+ridge)
  }
  panel(g,p.shell,cuirass,.543,.298,26,11,.016)
  for(const s of [-1,1]) {
    const vent: Cut = (u,v,d) => {
      const t = s>0?u:1-u
      return cuirass(.5+s*(.026+.363*t), .385 + .514*v + .045*abs(2*t-1)*(1-2*v), d+.006)
    }
    panel(g,p.shell,vent,.155,.153,9,5,.008)
    tape(g,seal,vent,[.172,.355],[.815,.524],.021,.002,6)
    tape(g,p.edge,vent,[.188,.39],[.801,.553],.013,.0025,6)
    line(g,p.edge,vent,[.057,.928],[.95,.928],.002)
  }
  // High broad chest strap, with a lower hem that angles towards the arm.
  const strap: Cut = (u,v,d) => {
    const a = (u-.5) * 2.897
    const y = .413 - .091*v - .028 * sin(a)**2
    return body(a,y,.028 + .007*sin(v*PI) + d)
  }
  panel(g, [0x424443,.49,.34],strap,.584,.099,29,4,.009)
  for (const u of [.344, .657]) {
    tape(g, p.webbing, strap, [u,.054], [u,.959], .007, .0016, 7)
    tape(g, p.edge, strap, [u+.007,.054], [u+.007,.959], .002, .0017, 7)
  }
  const clasp: Cut = (u,v,d) => strap(.5 + (u-.5)*(.147-.049*v), -.23 + .481*v, .013+d)
  panel(g,p.webbing,clasp,.085,.049,8,2,.005)
  panel(g,sealEdge,inset(clasp,.147,.853,.09,.75,.005),.053,.05,5,3,.004)
  for (const u of [.107,.893]) stud(g,nickel,clasp(u,.534,.004),.0035,(u-.5)*.53)
  for (const v of [.061,.939]) tape(g,sealEdge,strap,[.014,v],[.986,v],.033,.0015,30)
  for (const u of [.114,.23,.77,.886]) {
    for (const v of [.18,.826]) stud(g,seal,strap(u,v,.002),.0038,(u-.5)*2.9)
  }
  line(g,sealEdge,cuirass,[.045,.969],[.96,.969],.004,26)
  // Four lower anchors keep the flexible side pleats free of the belt.
  for (const s of [-1,1]) {
    const flank: Cut = (u,v,d) => body(s*1.51 + (u-.5)*.555, .36-.27*v, .014+d)
    panel(g,p.webbing,flank,.094,.27,6,5,.007)
    for (let j=0;j<5;j++) tape(g,p.edge,flank,[.18,.26+.117*j],[.83,.256+.117*j],.009,.002,4)
  }
}

function corselet(g: Tailor,p: Palette) {
  const fluted = incise([0x403e35,.468,.43],grain.reeds)
  for (const rear of [false,true]) {
    const base: Cut = (u,v,d) => {
      const t = u*2-1, a = t*(1.453-.59*(1-v)**3)
      const y = .462-.343*v + .093*abs(t)**1.54*v - .062*t*t*(1-v)
      const keel = max(0,1-abs(t)*2)
      return body(a + (rear?PI:0),y,.012 + d + (.014*keel+.004) * sin(v*PI*.79))
    }
    panel(g,fluted,base,.522,.34,28,9,.01)
    // The fan of ridges is modelled separately from the much finer grain.
    for (const s of [-1,1]) {
      const outer = .5 + .474 * s
      const inside = .5 + .006*s
      for (let k=0;k<3;k++) {
        const start = .198 + k*.27
        const end = .273 + k*.275
        const arc = Array.from({length: 14},(_,i) => {
          const t = i/13
          return base(inside + (outer-inside)*t, start + (end-start)*t + .098*sin(t*PI), .0034)
        })
        g.cord(p.edge,arc,.0027,6)
      }
      for(let k = 0;k<14;k++) {
        const u = .5+s*(.027+k*.031)
        const spread = (u-.5) * .224
        tape(g,k%3 ? sealEdge : p.edge,base,[u-spread,.096],[u,.933],k%3 ? .0025 : .0018,.0016,10)
      }
      line(g,p.edge,base,[outer,.073],[outer,.922],.0034)
    }
    line(g,p.edge,base,[.5,.102],[.5,.974],.0027,12)
    line(g,p.edge,base,[.024,.981],[.976,.981],.004,29)
    for (const u of [.065,.935]) stud(g,nickel,base(u,.81,.002),.0036,(u-.5)*2.84 + (rear?PI:0))
  }
  const sash: Cut = (u,v,d) => body((u-.5)*2*PI,.134-.101*v + .014*sin(u*2*PI),.011 + d)
  panel(g,p.webbing,sash,.995,.102,36,5,.0075)
  for (let j=0;j<7;j++) stud(g,seal,sash(.412+.029*j,.817,.002),.0048,j*.193-.578)
}

function pressureJacket(g: Tailor,p: Palette) {
  const insetDye = metal(0x74695b)
  const cowl: Cut = (u,v,d) => {
    const a = (u-.5)*4.696
    return body(a,.416 - .417*v, .006 + d)
  }
  panel(g,incise(p.webbing,grain.bellows),cowl,.84,.417,23,6,.008)
  for (const s of [-1,1]) {
    const chest: Cut = (u,v,d) => {
      const t = s>0?u:1-u
      const a = s*(.061 + t*(1.326 - .412*(1-v)**3))
      const corner = abs(t*2-1)
      const y = .459 - .247*v - .029*corner**2*(1-v) + .059*t*v
      const arch = .009*sin(v*PI) * sin(t*PI)
      return body(a,y,.014+arch+d)
    }
    panel(g,p.shell,chest,.241,.249,12,7,.008)
    const mirror = (u: number) => s>0?u:1-u

    for (const x of [.124,.742,.86]) {
      tape(g,insetDye,chest,[mirror(x),.059],[mirror(x*.7+.183),.924],.009,.0012,9)
    }
    for (const v of [.1,.937]) tape(g, p.edge,chest,[.052,v],[.934,v],.019,.0016,14)
    for (let i=0;i<2;i++) {
      // Two oblique cutouts per side, each with a rolled lip and dark inset.
      const port: Cut = (u,v,d) => {
        const x = s>0?u:1-u
        return chest(mirror(.217+.245*x-.058*v), .607-.19*x + i*.135 - .087*v, .003+d)
      }
      panel(g,p.edge,port,.078,.021,7,2,.0035)
      panel(g,sealEdge,inset(port,.057,.947,.152,.849,.0016),.066,.014,6,1,.0017)
      tape(g,seal,port,[.089,.45],[.911,.45],.28,.0023,6)
      for (let j = 0; j < 7; j++) {
        const u = .146 + j*.118
        tape(g, insetDye, port, [u,.22], [u,.818], .028, .0028, 2)
      }
      for (const u of [.047,.951]) stud(g,sealEdge,port(u,.49,.002),.0021,s*.36)
    }
    const flank: Cut = (u,v,d) => {
      const t = s>0?u:1-u
      const a = s * (.201 + t*(1.155 - .133*v) - .063*v)
      return body(a, .215 + .055*t - v*(.196+.063*t) + .017*t*v, .012 + .004*sin(v*PI) + d)
    }
    panel(g,p.shell,flank,.186,.228,10,5,.009)
    for (let i=0;i<3;i++) {
      const strip: Cut = (u,v,d) => flank(mirror(.056+i*.283+.268*mirror(u)+.079*(1-v)),
        .21 + v*.731-.055*i + .093*(1-v)*abs(u*2-1),.004+d)
      panel(g,i===2?insetDye:p.shell,strip,.056,.165,5,5,.005)
      tape(g,p.edge,strip,[.128,.106],[.128,.939],.041,.0016,6)
      for (const v of [.182,.786]) stud(g,insetDye,strip(.5,v,.002),.0027,s*(.463+.311*i))
    }
    const clavicle: Cut = (u,v,d) => {
      const x = s>0?u:1-u
      return body(s*(.094 + .36*x + .784*(1-v)), .461 - .071*v-.028*(1-x), .026 + d)
    }
    panel(g,p.edge,clavicle,.081,.142,7,6,.009)
    tape(g,insetDye,clavicle,[.5,.094],[.5,.924],.065,.0018,8)
  }
  const spine: Cut = (u,v,d) => {
    const t = 2*u-1
    const r = .109 + .131*v - .084*v**4
    return body(t*r,.407 - v*.401,.021 + d + .004*(1-t*t))
  }
  panel(g,p.edge,spine,.077,.405,8,12,.005)
  for (let j=0;j<5;j++) {
    const y = .085 + .06*j
    panel(g,p.shell,inset(spine,.18,.82,y,y+.059,.003),.031,.024,3,1,.003)
  }
  // Three recessed oval seals above the small bottom connector.
  for (let j=0;j<4;j++) {
    const y = .473 + .136*j
    const cut: Cut = (u,v,d) => {
      const t = 2*u-1, w = .343 - .061 * max(0,j-2)
      return spine(.5+t*w, y + .114*(.5 + (v-.5)*Math.sqrt(1-.994*t*t)),d+.002)
    }
    panel(g,insetDye,cut,.053,.046,8,3,.0032)
    panel(g,j===3?seal:sealEdge,inset(cut,.092,.908,.122,.889,.0016),.047,.035,6,2,.0026)
    tape(g,seal,cut,[.19,.657],[.827,.657],.094,.002,5)
  }
  g.case(sealEdge,[0,.399,-.152],[.019,.026,.012])
  g.case(insetDye,[0,.403,-.163],[.013,.019,.005])
  g.case(p.red,[0,.405,-.167],[.007,.013,.0025])
  backplate(g,p)
}

function backplate(g: Tailor,p: Palette) {
  const rear: Cut = (u,v,d) => {
    const t = u*2-1
    const a = PI + t * (1.545 - .44*(1-v)**4)
    return body(a,.459 - .441*v - .041*t*t*(1-v),.009 + d)
  }
  panel(g,p.webbing,rear,.473,.436,22,7,.008)
  for (const s of [-1,1]) {
    const wing: Cut = (u,v,d) => {
      const t = s>0?u:1-u
      return rear(.5 + s * (.041 + .416*t), .044 + .552*v - .116*t*v + .037*t*t, .007 + d + .009*sin(t*PI)*sin(v*PI))
    }
    panel(g,p.shell,wing,.19,.239,9,6,.009)
    const ridge = s>0?.16:.84
    tape(g,p.edge,wing,[ridge,.071],[ridge+.298*s,.9],.022,.002,8)
    for (let i=0;i<3;i++) {
      const t = .238 + i*.073
      tape(g,sealEdge,wing,[.5-.207*s,t+.049],[.5+.041*s,t],.029,.002,4)
    }
    for(const u of [.113,.792]) stud(g,sealEdge,wing(u,.764,.002),.0037,PI+s*.392)
    for(let j=0;j<3;j++) {
      const rib: Cut = (u,v,d) => {
        const t = s>0?u:1-u
        return rear(.5+s*(.037+.42*t), .553+.141*j+.183*v-.072*t,.006 + d+.006*sin(v*PI))
      }
      panel(g,p.shell,rib,.209,.087,8,2,.006)
      tape(g,p.edge,rib,[.037,.753],[.961,.753],.031,.002,10)
    }
  }
  for (let j=0;j<7;j++) {
    const v = .107 + j*.122
    const segment = inset(rear,.455,.545,v,v+.118,.013)
    panel(g,p.edge,segment,.047,.052,4,2,.005)
    panel(g,sealEdge,inset(segment,.271,.729,.197,.741,.0015),.018,.028,2,2,.0024)
  }
}
