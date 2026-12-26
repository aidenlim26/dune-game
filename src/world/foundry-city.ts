import * as THREE from 'three'
import { elevation, sequence } from './field.ts'

const TAU = Math.PI * 2
type Point = [x: number, y: number, z: number]
type Sample = [...Point, metres: number, height: number, occlusion: number]
type Stack = [x: number, z: number, height: number, radius: number, smoke: number]

/** One indexed batch per depth band. Keep the normals of independent skins
 * separate so the cast lips and the cut edges can have different highlights. */
class Castings {
  private xyz: number[] = []
  private data: number[] = []
  private faces: number[] = []

  skin(nx: number, ny: number, finish: number, sample: (x: number, y: number) => Sample) {
    const base = this.xyz.length / 3
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const [x, y, z, u, v, shade] = sample(i, j)
        this.xyz.push(x, y, z)
        this.data.push(u, v, shade, finish)
        if (i < nx && j < ny) {
          const a = base + j * (nx + 1) + i, b = a + nx + 1
          this.faces.push(a, a + 1, b, b, a + 1, b + 1)
        }
      }
    }
  }

  cap(n: number, finish: number, centre: Sample, rim: (k: number) => Sample) {
    const base = this.xyz.length/3
    for (let i = -1; i < n; i++) {
      const [x, y, z, u, v, shade] = i < 0 ? centre : rim(i)
      this.xyz.push(x, y, z)
      this.data.push(u, v, shade, finish)
      if (i >= 0) this.faces.push(base, base + i + 1, base + (i+1)%n + 1)
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('casting', new THREE.Float32BufferAttribute(this.data, 4))
    g.setIndex(this.faces)
    g.computeVertexNormals()
    return g
  }
}

// The concave waist and hooked lip are shared by the foundry's moulds.
// Stations run from the buried foot to the closed edge of the pouring spout.
//    height, sideways sweep, breadth, depth, ambient exposure
const profile = [
  [-.04, .00, .62, .48, .23], [.22, .00, .54, .40, .48],
  [.34, -.035, .47, .35, .88], [.52, -.058, .422, .326, 1],
  [.56, -.058, .42, .325, 1], [.566, -.058, .407, .307, .19],
  [.583, -.058, .406, .306, .09], [.592, -.058, .414, .32, 1],
  [.67, -.042, .412, .32, 1], [.765, .015, .40, .302, .95],
  [.82, .074, .385, .288, .94], [.864, .14, .365, .263, .98],
  [.902, .225, .325, .232, 1], [.936, .318, .276, .198, 1],
  [.962, .411, .215, .151, 1], [.984, .513, .132, .092, 1],
  [.997, .601, .054, .05, 1], [1, .64, .012, .014, .95],
]
const distantProfile = [0,2,3,8,10,12,14,16,17].map(i => profile[i])
const fluteDepth = [1, 1, .89, .90]
const fluteShade = [1, .91, .12, .22]

function blade(batch: Castings, x: number, z: number, height: number, width: number,
  yaw: number, sweep: number, ribs: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const segments = ribs * 4
  const stations = ribs < 10 ? distantProfile : profile
  const shape = (v: number) => Math.sign(v) * Math.abs(v) ** .77
  // Four facets per flute. A dark return, a wide face and a raised,
  // polished arris give the ribs relief, even against a blank sky.
  const section = (i: number, j: number): Sample => {
    const [level, shift, breadth, depth, exposure] = stations[j]
    const a = i * TAU / segments
    const flute = i % 4
    const relief = fluteDepth[flute]
    const u = width * (shift * sweep + breadth * relief * shape(Math.sin(a)))
    const v = width * depth * relief * shape(Math.cos(a))
    const y = level * height
    return [x + u*c + v*s, y, z - u*s + v*c, i * Math.PI * width / segments, y,
      exposure * fluteShade[flute]]
  }
  const end = stations.length - 1
  batch.skin(segments, end, 1, section)
  const drift = stations[end][1] * width * sweep
  batch.cap(segments, .45, [x+drift*c, height, z-drift*s, 0, 0, 1], i => section(i,end))
}

/** Pierced, load-bearing transfer line. Each arch has an actual soffit,
 * two recessed rebates and a curved inner wall. Its feet sit behind the ranks. */
function aqueduct(batch: Castings) {
  const radius = 68, count = 22
  const half = Math.PI * radius / count
  const n = 16
  const crown = 12.2
  for (let i = 0; i < count; i++) {
    const at = (lateral: number, y: number, offset: number): Point => {
      const a = i * TAU / count + lateral / radius
      // The conveyor descends into the sun well, then climbs to the kilns.
      const slope = 1.04 - .175*Math.cos(3*a-1.37) - .061*Math.cos(6*a-2.74)
      return [Math.sin(a) * (radius + offset), y*slope, -Math.cos(a) * (radius + offset)]
    }
    // lateral distance and height of each step on the inside of the arch
    const lip = [
      [-.3, .87, .82], [-.24, .59, 1], [.16, .51, .38],
      [.42, .17, .75], [.56, 0, .43], [3.8, 0, .12], [4.4, .25, .31],
    ]
    const arc = (k: number, inset: number) => {
      const a = Math.PI * (k / n - .5)
      const side = Math.sin(a)
      return [side * (7.73 + inset), 4.05 + (5.56 + inset) * Math.cos(a)]
    }
    for (const edge of [-1, 1]) {
      const [depth, inset] = edge < 0 ? lip[0] : lip[lip.length - 1]
      batch.skin(n, 1, .84, (k, j) => {
        const [l, y] = arc(k, inset)
        const h = j ? crown : y
        return [...at(l, h, depth), l, h, j ? .97 : .66]
      })
      for (const side of [-1, 1]) {
        batch.skin(1, 2, .8, (k, j) => {
          const l = side * (k ? half : 7.73 + inset)
          const y = [-1, 4.05, crown][j]
          return [...at(l, y, depth), l, y, [.17,.66,.97][j]]
        })
      }
    }
    batch.skin(n + 2, lip.length - 1, .69, (k, j) => {
      const [depth, inset, shade] = lip[j]
      const [l, h] = arc(Math.min(n, Math.max(0, k - 1)), inset)
      const y = k === 0 || k === n+2 ? -1 : h
      return [...at(l, y, depth), l, y, shade]
    })
    // Chamfer, recessed runner and parapet.
    const rail = [[-.3, crown], [-.7, 12.3], [-.7, 12.53], [-.32, 12.59],
      [-.32, 12.84], [-.84, 12.99], [-.84, 13.55], [-.67, 13.68], [4.4, 13.68], [4.4, crown]]
    batch.skin(12, rail.length - 1, 1.55, (k,j) => {
      const [depth,y] = rail[j]
      const l = (1-k/6) * half
      return [...at(l,y,depth), l, y, j===3 || j===4 ? .22 : 1]
    })
    // A row of hooked, fluted buttresses breaks up the horizontal line.
    const foot = [[-1,9.8,2.62],[4,6.55,1.99],[6,4.37,1.74],[9,2.1,1.5],
      [12.24,1.7,1.29],[13.7,1.42,1.2],[14.12,1.23,1.16],[14.31,.66,1.02]]
    batch.skin(12, foot.length-1, .83, (k,j) => {
      const [y,d,w] = foot[j]
      const a = Math.PI * (k / 12 - .5)
      const l = w * Math.sin(a)
      const depth = .05 - (d - (k%2 ? .28 : 0))*Math.cos(a)
      return [...at(l+half,y,depth), l, y, (j===0 ? .2 : 1) * (k%2 ? .23 : 1)]
    })
    // Paired shear webs rise either side of a hollow fork at loading bays.
    // The slit between the leaves stays open to the sky.
    if ([0,4,7,10,13,16,19].includes(i)) {
      const shoulder = [[-2,-7.5,1.22],[4,-6.85,1.3],[8,-4.85,1.23],[12.5,-2.4,1.06],
        [15.2,-1.62,1], [17.9,-.01,.9], [19.6,2.17,.74],
        [20.7,5.4,.53], [21.29,8.62,.23], [21.35,9.13,.14] ]
      for (const side of [-1,1]) {
        batch.skin(10,shoulder.length-1, .63,(k,j) => {
          const [h,d,w] = shoulder[j]
          const a = TAU*k/10
          const l = side*(2.42 - j*.094) + Math.sin(a)*w
          const y = h*(i===0 ? .92 : 1)
          const depth = d + w*3.43*Math.cos(a)
          return [...at(half+l,y,depth), k*.46, y, (k===4 || k===6 ? .29 : .91)]
        })
      }
    }
  }
}

// x, z, mouth elevation and radius, length of the exhaust trail.
export const flues: Stack[] = [
  [16,-99,22,1.9,26], [21.7,-101,19.1,1.34,18], [26.6,-104,23.4,1.48,0],
  [-62,-93,26.4,2.1,31], [-68,-96,25.2,1.6,16],
  [89,-26,28.6,1.95,32], [94,-21,26.1,1.85,0], [88,-17,22.4,1.45,22],
  [69,78,26,2.26,25], [62.8,76,24,1.65,29],
  [-27,107,32,2.2,36], [-33,104,28,1.88,0], [-39,101,32,2.1,24],
  [-93,23,25,2.1,25], [-97,15,24,2.55,32],
]

function chimney(batch: Castings, [x,z,h,r]: Stack) {
  const sections = [[-.05,1.95,.16],[.42,1.82,.54],[.5,1.34,.88],[.8,1,.95],
    [.875,.97,.9],[.887,1.14,1],[.904,1.14,1],[.915,.96,.46],[.968,.94,.55],
    [.979,1.06,.84],[1,1.05,1],[1,.83,.42],[.86,.76,.08]]
  batch.skin(14,sections.length-1,1.25,(i,j) => {
    const a = i * TAU/14, [v,scale,shade] = sections[j]
    const radius = scale*r
    return [x+Math.sin(a)*radius, h*v, z+Math.cos(a)*radius, a*r, v*h, shade]
  })
}

/** Paired suspended supply lines give the space between the works scale.
 * Fit the cross-section to the tangent of the sagging span. */
function lines(batch: Castings, a: Point, b: Point, sag: number) {
  const dx = b[0]-a[0], dy = b[1]-a[1], dz = b[2]-a[2]
  const run = Math.hypot(dx,dz)
  for (const drop of [sag,sag*1.22]) {
    batch.skin(4,16,.74,(k,j) => {
      const t = j/16
      const slope = Math.atan2(dy-(4-8*t)*drop,run)
      const side = .085*Math.sin(k*TAU/4)
      const up = .085*Math.cos(k*TAU/4)
      const along = t*run - Math.sin(slope)*up
      const x = a[0] + (dx*along+dz*side)/run
      const y = a[1]+dy*t - 4*t*(1-t)*drop + Math.cos(slope)*up
      const z = a[2] + (dz*along-dx*side)/run
      return [x,y,z,0,0,.61]
    })
  }
}

// The pouring hall and its counterweight stand to the west. Leave an open
// wedge to the northeast over the gap between the near and distant works.
export function foundryCity() {
  const close = new Castings()
  aqueduct(close)
  blade(close, -37,-92,36.8,30,-.22,1.36,29)
  blade(close, -15,-84,23.8,11.8,-.33,1.09,16)
  blade(close, -52,-108,34,17,.12,1.21,18)
  blade(close, 69,-81,41,27,.28,-1.03,25)
  blade(close, 84,-58,29,15,.47,-1,15)
  blade(close, 95,21,39,36,1.81,.68,23)
  blade(close, 37,86,48,35,2.66,1.14,25)
  blade(close, 12,88,31,16,2.9,-1.23,16)
  blade(close,-66,71,46,32,-2.45,-1.31,22)
  blade(close,-88,-29,34,27,-1.39,.77,22)
  for (const flue of flues) chimney(close, flue)
  lines(close,[-31,30,-91],[-15,19,-84],4.6)
  lines(close,[-15,19,-84],[11.4,15.8,-66],4.1)
  lines(close,[-62,21,-93],[-40,22,-92],3.25)
  lines(close,[82,24,-58],[93,29,21],6)
  lines(close,[93,29,21],[69,22,78],4.3)
  lines(close,[37,34,86],[12,19,88],7)
  lines(close,[12,19,88],[-27,25,107],5.7)
  lines(close,[-39,26,101],[-66,35,71],7.6)
  lines(close,[-88,23,-29],[-62,20,-93],4.5)

  const far = new Castings()
  const rand = sequence(283)
  for (let i=0; i<26; i++) {
    const a = (i + rand() * .52) * TAU / 26
    if (a > .31 && a < .68) continue
    const r = 153 + 116*rand()
    // Low pressure vessels break up the sharper, taller pouring halls.
    const vessel = i%3 === 1
    const h = r * (.15 + .23*rand()) * (vessel ? .78 : 1)
    const span = (20+rand()*31) * (vessel ? 1.28 : 1)
    const reach = (.55+rand()*.83) * (vessel ? .19 : 1)
    blade(far,Math.sin(a)*r,-Math.cos(a)*r,h,span,-a,i%4===1 ? -reach : reach,7)
  }
  return [close.geometry(), far.geometry()]
}

/** Low clumps of broken slag just beyond the playable floor. */
export function clinker() {
  const batch = new Castings()
  const random = sequence(6829)
  for (let i=0;i<60;i++) {
    const angle = TAU*random(), d = 17.4 + 21 * random()**2
    for (let k=0;k<7;k++) {
      const x = Math.cos(angle)*d + random()*2 - 1
      const z = Math.sin(angle)*d + random()*2 - 1
      const y = elevation(x,z)
      const r = (.035 + .205 * random()**2) * (k===0 ? 1.4 : .63)
      const h = r * (.26+random()*.73)
      const a = random()*TAU
      batch.skin(5,1,.58,(u,v) => {
        const phi = u*TAU/5 + a
        const s = v ? .39 : 1
        return [x+r*(Math.sin(phi)*s+.22*v), y + h*(v ? .82 + .25*Math.sin(phi) : -.6),
          z+r*Math.cos(phi)*s*.82, 0, 0, v ? 1 : .05]
      })
      batch.cap(5,.65,[x+.22*r,y+.82*h,z,0,0,1],u => {
        const phi = u*TAU/5 + a
        return [x+r*(Math.sin(phi)*.39+.22), y + h*(.82 + .25*Math.sin(phi)),
          z+r*Math.cos(phi)*.39*.82, 0, 0, 1]
      })
    }
  }
  return batch.geometry()
}
