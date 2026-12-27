import * as THREE from 'three'
import { duneField } from './desert-dunes.ts'
import { elevation, ramp, sequence, standards } from './field.ts'
import { air, output, sandBedScale, type Palette } from './materials.ts'

/** Build the outcrops as a few indexed surfaces instead of hundreds of meshes.
 * Each stratum can overhang the layer below, unlike a vertical height field. */
class Outcrops {
  private vertices: number[] = []
  private uv: number[] = []
  private weathering: number[] = []
  private faces: number[] = []
  private random: () => number

  constructor(seed: number) {
    this.random = sequence(seed)
  }

  add(x: number, z: number, rx: number, rz: number, height: number, rotation: number, cols: number, rows: number) {
    const random = this.random
    const phase = random() * Math.PI * 2
    const hardness = 2.35 + random() * 2.3
    const tilt = (random() - 0.5) * 0.5
    const skew = (random() - 0.5) * 0.52
    const c = Math.cos(rotation), s = Math.sin(rotation)
    const bed = elevation(x,z) * sandBedScale(Math.hypot(x,z))
    const base = bed - height * (height > 6 ? .4 : .25)
    const massif = ramp(3, 12, height)
    const scale = Math.max(0.55, Math.min(25, 1.98 * Math.max(rx, rz)))
    const baseU = 4 * random(), baseV = 3 * random()
    const stain = 0.68 + 0.53 * random()
    const weather = Array.from({ length: cols }, () => random() - 0.5)
    const tones = Array.from({ length: rows + 1 }, () => random())
    const rowHeight = Array.from({ length: rows + 1 }, () => random())
    const first = this.vertices.length / 3
    for (let i = 0; i <= rows; i++) {
      const t = i / rows
      // Soft beds undercut harder sandstone. Break up strata independently
      // of the vertical joints and taper to a shallow, wind-cut escarpment.
      const shelf = .027 * Math.sin(t * Math.PI * 6 + phase) + .093 * (tones[i] - .5)
      const crown = ramp(.8, 1, t) * (.69 + .31 * Math.sin(phase))
      const ledge = massif * (.073*(1-ramp(.45,.58,t)) + .082*(1-ramp(.7,.76,t)))
      const section = 1.08 - .27*t + .13*(1-ramp(.14,.65,t)) + shelf - .33*crown + ledge - massif*.16
      const heightP = t + (i === 0 || i === rows ? 0 : (rowHeight[i] - 0.5) * 0.52 / rows)
      const ao = 0.6 + 0.4 * ramp(0.12, 0.6, t)
      for (let j = 0; j <= cols; j++) {
        const k = j % cols
        const ang = k / cols * Math.PI * 2
        const cu = Math.cos(ang), su = Math.sin(ang)
        const sup = Math.pow(Math.abs(cu) ** hardness + Math.abs(su) ** hardness, -1 / hardness)
        const groove = Math.sin(5 * ang + phase + t) * 0.068 + Math.cos(9 * ang + phase * 1.45) * 0.031
        const shear = weather[k] * 0.15 + Math.sin(7 * ang + i * 5) * 0.013
        const joint = Math.min(0,weather[k]+.24) * massif
        const radius = sup * (section + groove + shear + joint*.43)
        const localX = rx * (cu * radius + t * skew)
        const localZ = rz * (su * radius + 0.081 * Math.sin(phase * 4) * t)
        const uplift = (cu*tilt*.36 + Math.sin(3*ang+phase)*.041 + weather[k]*.087) * (1-.61*massif)
        const crack = 0.32 * Math.sin(4 * ang + phase + i * 0.61) / rows
        const topY = base + height * (heightP + t * uplift + crack * (1 - 0.6*crown))
        // A detached buttress can straddle a slope. Bury its full lower
        // ring, even where the centre rests on a high bank.
        const y = i === 0 ? Math.min(topY,-.15) : topY
        this.vertices.push(x + c * localX - s * localZ, y, z + s * localX + c * localZ)
        this.uv.push(baseU + 6.85 * (rx + rz) * 0.5 / scale * (j / cols), baseV + height * (heightP + t * uplift * 0.63) / scale)
        this.weathering.push(stain * ao * (.83 + .33 * tones[i] + shear + .47 * shelf + joint*.7))
        if (i < rows && j < cols) {
          const a = first + i * (cols + 1) + j
          const b = a + cols + 1
          this.faces.push(a, b, a + 1, b, b + 1, a + 1)
        }
      }
    }
    const top = this.vertices.length / 3
    const last = top - (cols + 1)
    this.vertices.push(x + c * rx * skew, base + height * 1.014, z + s * rx * skew)
    this.uv.push(baseU + 0.5, baseV + 1.5 * height / scale)
    this.weathering.push(stain * 1.25)
    for (let j = 0; j < cols; j++) this.faces.push(last + j, top, last + j + 1)
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('patina', new THREE.Float32BufferAttribute(this.weathering, 1))
    g.setIndex(this.faces)
    g.computeVertexNormals()
    return g
  }
}

function cliffMaterial(p: Palette, plateau = false) {
  return new THREE.ShaderMaterial({
    name: 'Wind-eroded sandstone',
    uniforms: p.uniforms,
    vertexShader: /* glsl */`
      attribute float patina;
      varying float tint;
      varying vec2 st;
      varying vec3 pos;
      varying vec3 surface;
      void main() {
        surface = normal;
        pos = position;
        st = uv;
        tint = patina;
        gl_Position = projectionMatrix * viewMatrix * vec4(pos,1.);
      }
    `,
    fragmentShader: /* glsl */`
      ${air}
      uniform float mapsReady;
      uniform sampler2D rockColor, rockNormal;
      varying float tint;
      varying vec2 st;
      varying vec3 pos;
      varying vec3 surface;
      void main() {
        vec3 side = normalize(cross(dFdx(pos),dFdy(pos)));
        vec3 base = normalize(mix(surface,side,0.32));
        vec3 sideAxis = normalize(vec3(-base.z,0.001,base.x));
        vec3 across = cross(sideAxis,base);
        vec3 stone = vec3(0.107,0.077,0.064);
        vec2 detailNormal = vec2(0.);
        if (mapsReady > 0.5) {
          stone = texture2D(rockColor, st).rgb;
          detailNormal = texture2D(rockNormal, st).rg*2.0 - 1.0;
        }
        // Broad mineral beds follow the same dip across detached fragments.
        // Pits eat into the dark bands below the iron-rich ledges.
        vec2 az = vec2(pos.x+.53*pos.z, pos.z-.41*pos.x);
        vec4 streak = texture2D(noiseTex,az*.034+pos.y*vec2(.002,.003));
        float bed = pos.y + .10*pos.x + .042*pos.z + 1.3*streak.g + .16*streak.a;
        vec4 bands = texture2D(noiseTex,vec2(az.x*.003,bed*.065));
        vec4 grain = texture2D(noiseTex,vec2(dot(az,vec2(.13,.078)),bed*.26));
        float hollow = smoothstep(.53,.78,.57*grain.a+.43*bands.a);
        float varnish = smoothstep(.3,.7,streak.g*.42 + bands.g*.35 + bands.r*.23);
        float rim = smoothstep(.54,.78,bands.a) * smoothstep(.29,.71,grain.r);
        stone *= mix(vec3(1.18,1.12,1.01),vec3(.64,.50,.47),varnish);
        stone *= (1. - .60*hollow) * (.76+.41*streak.r+.46*rim);
        vec3 n = normalize(base + sideAxis*detailNormal.x + across*detailNormal.y);
        n.y += (bands.a-.5)*.30 + rim*.18;
        n = normalize(n);
        float light = max(0.,dot(n,sun));
        float plane = smoothstep(-0.25,0.4,dot(base,sun));
        vec3 sky = vec3(.298,.351,.433)*(.69 + .31*n.y);
        sky += vec3(.091,.043,.012)*max(0.,.21-n.y);
        vec3 sunbeam = vec3(1.92,1.55,1.02)*light*(0.14 + 0.86*plane);
        float penumbra = shadeTerrain(pos + 1.98*sun + 0.85*normalize(surface)).x;
        vec3 colour = (sky+sunbeam*(1.-.82*penumbra)) * stone * vec3(1.59,1.21,.98)*tint;
        float sand = smoothstep(.27,.93,n.y-.65*(streak.g-.5));
        colour = mix(colour,vec3(.32,.175,.077)*(sky+sunbeam*(1.-penumbra)),sand*.41);
        vec3 distant = dustHaze(colour,pos);
        ${plateau ? `
          float visibility = smoothstep(-6.,47.,pos.y);
          distant = mix(vec3(.829,.629,.457), mix(colour,distant,.81), visibility);
        ` : ''}
        gl_FragColor = vec4(distant,1.);
        ${output}
      }
    `,
  })
}

const sites = [
  [-50,-60,19,19,41, 0.34], [-62,-87,22,18,53,-0.48], [-30,-74,11,14,14,0.1],
  [-75,-27,33,24,37, 0.11], [-44,-29,12,12,18,-0.9], [-97,1,15,13,13,-0.19],
  [-73,63,18,26,54, 0.83], [-43,54,21,17,30,-0.34], [-92,95,27,26,79,0.86],
  [-16,121,30,8,12, 0.5], [76,102,23,32,55,0.45], [63,61,18,16,19,0.33],
  [56,31,24,11,21, 0.86], [98,-97,18,24,13,-0.2], [80,-39,26,11,44,-0.76],
  [62,-30,14,11,22, -0.24], [125,23,30,35,10, 0.07],
]
const heaps = [
  [-21,-15,5,2.5], [-9,-25,2,1.1], [19,-23,4,1.5], [23,-9,2,2.1],
  [27,11,4,3.7], [12,21,2,2.0], [-8,23,5,2.4], [-23,9,3,1.2], [-33,0,4,4],
]

/** Conservative clearance for the secondary skirmishes outside the ring. */
export function canStage(x: number, z: number, margin = 1.5) {
  const radius = Math.hypot(x, z)
  if (!Number.isFinite(radius) || !Number.isFinite(margin) || margin < 0) return false
  if (radius < 19 + margin || radius > 48 - margin) return false
  for (const [x0, z0] of standards) {
    if (Math.hypot(x - x0, z - z0) < 0.56 + margin) return false
  }
  for (const [bx, bz, rx, rz] of sites) {
    if (Math.hypot(x-bx, z-bz) < 1.65 * Math.max(rx,rz) + margin) return false
  }
  for (const [bx,bz,r] of heaps) {
    if (Math.hypot(x-bx,z-bz) < 1.2 * r + margin) return false
  }
  return true
}

export function plateauRim(p: Palette) {
  const rocks = new Outcrops(1203)
  const random = sequence(980)
  for (let i = 0; i < 46; i++) {
    const angle = i * Math.PI / 23
    const r = 228 + random()*74
    const h = 43 + random()*73
    rocks.add(Math.cos(angle)*r, Math.sin(angle)*r, 17+random()*21, 14+random()*13, h, angle, 20, 12)
  }
  for (let i=0; i<54; ++i) {
    const angle = i * Math.PI/27
    const r = 246+random()*42
    rocks.add(Math.cos(angle)*r,Math.sin(angle)*r,33+random()*26,24+random()*16,52+random()*28,angle,16,8)
  }
  return new THREE.Mesh(rocks.geometry(), cliffMaterial(p,true))
}

export function basinRim(p: Palette) {
  const rocks = new Outcrops(507)
  const random = sequence(8638)
  for (let i = 0; i < 44; i++) {
    const angle = i * Math.PI / 22
    if (Math.cos(angle) > .29 && Math.sin(angle) < -.6) continue
    const r = 92 + random() * 39
    const height = 12 + random() * 45
    rocks.add(Math.cos(angle) * r, Math.sin(angle) * r, 8 + random()*10, 9 + random()*9, height, angle, 24, 14)
  }
  return new THREE.Mesh(rocks.geometry(), cliffMaterial(p))
}

export function escarpments(p: Palette) {
  const random = sequence(4082)
  const ridges = new Outcrops(371)
  const rim = new Outcrops(642)
  // Leave a window to the sun and break up the skyline from all four headings.
  for (const [x,z,rx,rz,h,a] of sites) {
    ridges.add(x,z,rx,rz,h,a,32,19)
    // Irregular massive buttresses and fragments detached from the main face.
    for (let n = 0; n < 7; n++) {
      const angle = Math.atan2(-z,-x) + (random() - 0.5) * 3.4
      const bx = x + rx * Math.cos(angle) * (0.74 + 0.58 * random())
      const bz = z + rz * Math.sin(angle) * (0.74 + 0.58 * random())
      const width = (rx+rz)*0.5 * (0.12 + 0.29 * random())
      if (Math.hypot(bx,bz) - width * 1.5 < 26) continue
      ridges.add(bx,bz,width,width*(0.62 + random()*0.55),h*(0.22 + random()*0.65),a+0.33*random(),12,9)
    }
  }

  // Outcrops lie beyond the camera envelope. Only these nearby stones cast
  // real-time shadows, keeping the high cliffs out of the per-frame shadow pass.
  for (const [x,z,w,h] of heaps) {
    for (let i = 0; i < 12; i++) {
      const angle = random() * Math.PI * 2
      const scale = (1 - i/12) ** 2
      const xx = x + Math.sin(angle) * w * (1.2-scale)
      const zz = z + Math.cos(angle) * w * (1.2-scale)
      const rx = w*(0.055 + 0.51*scale)
      if (Math.hypot(xx,zz) - 1.9 * rx < 19.6) continue
      rim.add(xx,zz,rx,rx*(0.49+random()*0.66),h*(0.1+scale),angle,8,4)
    }
  }
  const material = cliffMaterial(p)
  const mountains = new THREE.Mesh(ridges.geometry(), material)
  mountains.name = 'Weathered towers'
  mountains.add(duneField(p))
  const talus = new THREE.Mesh(rim.geometry(), material)
  talus.name = 'Fallen sandstone'
  talus.castShadow = true
  return [mountains, talus]
}

/** A few individual angular grains in asymmetric fans around rock fragments. */
export function scree() {
  const random = sequence(1291)
  const g = new THREE.IcosahedronGeometry(1, 0)
  const m = new THREE.MeshLambertMaterial({ flatShading: true })
  const mesh = new THREE.InstancedMesh(g,m,720)
  mesh.name = 'Wind-deposited scree'
  const pose = new THREE.Object3D()
  const tint = new THREE.Color()
  let centreX = 0, centreZ = 0, radius = 0
  for (let i = 0; i < mesh.count; i++) {
    if (i % 12 === 0) {
      const angle = random() * Math.PI*2
      radius = i < 384 ? 14.8 + random() * 5.4 : random() * 15
      centreX = Math.sin(angle) * radius
      centreZ = Math.cos(angle) * radius
    }
    const x = centreX + (random() - 0.5) * 2.6
    const z = centreZ + (random() - 0.5) * 1.7
    const size = 0.012 + random()**3 * (radius > 15 ? 0.19 : 0.034)
    pose.position.set(x, elevation(x,z) - 0.05 * size, z)
    pose.scale.set(size, size*(0.28+random()*0.36),size*(0.45+random()*0.46))
    pose.rotation.set(random()*0.42,random()*Math.PI*2,random()*0.4)
    pose.updateMatrix()
    mesh.setMatrixAt(i,pose.matrix)
    mesh.setColorAt(i,tint.setRGB(0.235,0.128,0.068).multiplyScalar(0.45+random()*1.5))
  }
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}
