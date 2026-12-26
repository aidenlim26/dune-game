import { kit } from './wardrobe'
import { grain, hide, metal, type Finish, type Point, type Tailor } from './tailor'
import { panel, stud, tape, type Cut } from './harness'

const { sin, cos, abs, PI } = Math
const p = kit.heavy
const ceramic = hide(0x161718)
const bright: Finish = [0xa3a9a7, .285, .74]
const seal = metal(0x292829)
const screen: Finish = [0x202324, .213, .58, grain.mesh]

// A sealed, uninterrupted dark ovoid, widest at the temple. The hard
// shell cups it at the nape and runs under the respirator on both sides.
export function ash(g: Tailor) {
  g.shell(ceramic, [
    [.074, .063, .069], [.054, .092, .086], [.004, .1, .112], [-.068, .085, .108],
    [-.119, .067, .083], [-.135, .04, .042],
  ], { exponent: .81 })
  g.shell(screen, [
    [.137, .0001, .0001], [.135, .022, .033], [.128, .046, .061], [.114, .07, .088],
    [.096, .086, .111], [.071, .098, .125], [.045, .105, .132], [.014, .108, .134],
    [-.017, .105, .134], [-.046, .098, .127], [-.069, .079, .116], [-.084, .066, .094],
    [-.09, .043, .05],
  ], { sides: 40, exponent: .943, deform(v, a, t) {
    v.z -= .014 * t ** 2
    v.y += .009 * t * t * cos(a) ** 2
  } })
  const cap: Cut = (u, v, d) => {
    const a = PI + (2 * u - 1) * (1.296 - .086 * sin(v * 6))
    const r = .11 * Math.max(.005, sin(v * PI * .64 + .005)) + d
    return [r * sin(a), .139 * cos(v * PI * .64 + .005), -1.224 * r * cos(a)]
  }
  panel(g, p.shell, cap, .284, .232, 20, 10, .006)
  const neck: Cut = (u, v, d) => {
    const a = PI + (2 * u - 1) * 2.68
    return [sin(a) * (.104 - .023 * v + d), -.03 - .081 * v - .013 * cos(a),
      -cos(a) * (.137 - .035 * v + d)]
  }
  panel(g, p.shell, neck, .636, .081, 34, 4, .008)
  for (const v of [.12, .82]) tape(g, p.edge, neck, [.018, v], [.982, v], .039, .002, 33)
  for (const s of [-1, 1]) {
    // A two-piece cowl seats the lens against the receiver. Its angled
    // ears appear in silhouette at the temples, just above the air line.
    const yoke: Cut = (u,v,d) => {
      const q = s > 0 ? u : 1-u
      const a = .212 + .507*q - .068*v
      const r = .111 - .009*v + d
      return [s*r*sin(a), -.046 + .035*q - v*(.026+.021*q),
        -cos(a)*(r+.033) - .008*v]
    }
    panel(g, p.shell, yoke,.083,.045,7,4,.006)
    tape(g, p.edge,yoke,[.047,.108],[.953,.108],.043,.001,8)
    tape(g, seal,yoke,[.116,.72],[.884,.72],.094,.001,8)
    for (let i=0;i<3;i++) {
      const a = s * (2.105 - .154*i)
      const t = .884 + i * .232
      const r = .112 * sin(t)
      g.case(seal, [r*sin(a), .143 * cos(t), -r*1.224*cos(a)], [.01,.009,.008], -a)
      stud(g, p.edge, [(r+.008)*sin(a),.143*cos(t),-(r+.008)*1.224*cos(a)],.0036,a)
    }
    const rail: Point[] = [[s * .025, -.089, -.149], [s * .043, -.094, -.137],
      [s * .062, -.086, -.119], [s * .077, -.066, -.102], [s * .096, -.055, -.065],
      [s * .105, -.046, -.028], [s * .106, -.044, .003], [s * .098, -.036, .054],
      [s * .082, -.025, .084]]
    g.cord(ceramic, rail, .014, 9)
    g.cord(bright, rail.map(([x,y,z]) => [x * 1.045, y + .006, z * 1.045]), .0076, 8)
    g.cord(seal, rail.map(([x,y,z]) => [x * 1.046, y - .004, z * 1.055]), .006, 6)
    g.case(p.edge, [s * .078, -.065, -.107], [.009, .014, .008], -s * .95)
    stud(g, bright, [s * .084, -.066, -.114], .0041, -s * .98)
    const side = s > 0 ? .99 : .01
    g.cord(p.edge, Array.from({ length: 11 }, (_,i) => cap(side, .065 + .91 * i/10, .001)), .0024, 5)
    g.case(seal, [s * .102, .006, .035], [.009, .026, .021], .159 * s)
    stud(g, p.edge, [s * .111, .01, .028], .0065, PI * .5 * s)
    const cheek: Cut = (u, v, d) => {
      const a = .097 + .727 * (s > 0 ? u : 1 - u)
      return [s * sin(a) * (.11 - .017 * v + d), -.05 + .033 * a - v * .046,
        -cos(a) * (.139 - .009 * v + d) - .009 * v]
    }
    panel(g, seal, cheek, .086, .047, 6, 2, .005)
    tape(g, p.edge, cheek, [.04,.062], [.96,.062], .045, .001)
  }
  g.case(ceramic, [0, -.095, -.119], [.05, .034, .025])
  // Concentric turned ferrules face the camera along -Z.
  for (const [mat,r,z,h] of [[seal,.035,-.14,.022],[bright,.029,-.151,.014],
    [p.shell,.024,-.16,.011],[ceramic,.018,-.166,.009],[p.edge,.009,-.171,.005]] as const) {
    g.shell(mat, [[h, .0001,.0001],[h, .89*r,.89*r],[h*.78,r,r,0,0,1.32],
      [-h,r,r]], { sides: 18, deform(v) { const y = v.y; v.y = -.089 + v.z; v.z = z - y } })
  }
  for (let j = 0; j < 3; j++) {
    const v = .49 + .113 * j
    tape(g, p.edge, cap, [.41, v], [.59, v], .023, .0024, 5)
  }
  // A subtle lip over the connection between dome and valve.
  const flange: Cut = (u,v,d) => {
    const a = 2 * u - 1
    return [a * (.028 + .023 * v), -.042 - .028 * v + .02 * abs(a) ** 2, -.143 - d + a * a * .011]
  }
  panel(g, p.shell, flange, .075, .044, 8, 2, .007)
  tape(g,p.edge,flange,[.1,.19],[.9,.19],.066,.001,8)
}
