import * as THREE from 'three'
import { RADIUS } from '../shared.ts'

/** The player starts facing -Z. Keep the low, eastern sun visible above the pass. */
export const SUN_DIR = new THREE.Vector3(0.43, 0.265, -0.863).normalize()
const CLEAR_RADIUS = RADIUS

// Width and height are in metres. The crossbar is normal to the viewer at the
// centre of the arena and the loose edge responds in a common world direction.
export const standards: ReadonlyArray<readonly [x: number, z: number, height: number, width: number]> = [
  [-13.4,-19.5,6.25,1.08], [17.2,-22.1,5.85,1.07], [22.6,-10.1,4.9,0.87],
  [-24.3,8.7,5.2,0.87], [24.2,10.7,6.7,1.15], [-8.6,23.2,6.1,1.02],
  [11.8,21.5,5.4,0.98],
]

export function sequence(seed: number) {
  let n = seed >>> 0
  return () => {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0
    return n / 4294967296
  }
}

export function ramp(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// Periodic value noise. One generated texture supplies correlated clouds, smooth
// dune breaks and independent grains. Repeat filtering keeps both tile edges continuous.
const random = sequence(672)
const grid = Float32Array.from({ length: 65536 }, random)
function field(x: number, y: number, mask = 255) {
  const u = Math.floor(x), v = Math.floor(y)
  const a = ramp(0, 1, x - u), b = ramp(0, 1, y - v)
  const l = u & mask, r = (u + 1) & mask
  const t = (v & mask) << 8, s = ((v + 1) & mask) << 8
  return (grid[t + l] * (1 - a) + grid[t + r] * a) * (1 - b)
       + (grid[s + l] * (1 - a) + grid[s + r] * a) * b
}

export function makeNoise() {
  const size = 256
  const data = new Uint8Array(size * size * 4)
  const grain = sequence(67)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (x + y * size) * 4
      const octave = (n: number) => field(x * n / size, y * n / size, n - 1)
      const broad = octave(8) * 0.56 + octave(16) * 0.44
      const grit = octave(32) * 0.45 + octave(64) * 0.34 + octave(128) * 0.21
      data[i] = 255 * (broad * 0.63 + grit * 0.29 + grain() * 0.08)
      data[i + 1] = 255 * (octave(4) * 0.65 + broad * 0.35)
      data[i + 2] = 255 * grain()
      data[i + 3] = 255 * grit
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.name = 'Wind, strata and grains'
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.needsUpdate = true
  return tex
}

/** The simulation uses a level floor. Only wind ridges beyond it have height. */
export function elevation(x: number, z: number) {
  const r = Math.sqrt(x * x + z * z)
  if (r <= CLEAR_RADIUS) return 0
  const edge = ramp(CLEAR_RADIUS, 21, r)
  const rough = field(x * 0.19, z * 0.19)
  const swirl = field(x * 0.066, z * 0.058) - 0.5
  const bank = edge * (0.12 + 0.32 * rough + 0.34 * swirl)
  if (r < 19) return bank
  // A narrow ridge, a steep lee and a long windward slope. Vary the line
  // along its length so it reads as a succession of wind-carved crescents.
  const cross = x * 0.84 + z * 0.54
  const down = z * 0.84 - x * 0.54
  const bend = 17 * Math.cos(cross * 0.044) + 9 * Math.sin(z * 0.035 + x * 0.021)
  const t = (down + bend + 2.4 * swirl) * 0.082
  const crest = 1 - Math.sqrt(0.008 + 0.5 * (1 - Math.cos(t + 0.36 * Math.sin(t + 0.82))))
  const strength = 0.42 + 0.58 * field(x / 48, z / 45)
  const dunes = (14 + 12 * ramp(60, 150, r)) * crest * strength
  const ridge = 0.28 + 0.72 * Math.pow(1 - Math.abs(Math.sin(0.114 * (down + 9 * Math.sin(cross / 8)))), 2)
  return bank + ramp(19, 42, r) * (0.56 + ridge * 2.3 + swirl * 0.85)
    + ramp(25, 94, r) * (dunes + 2.5 * field(x / 20, z / 18))
    + ramp(80, 240, r) * (8 + 22 * field(x / 75, z / 75))
}

/** The fighting area is a flat fan. Put the triangles into nearby banks and
 * horizon silhouettes rather than a dense planar grid below the fighters. */
export function groundGeometry(flat = CLEAR_RADIUS) {
  const sample = flat === CLEAR_RADIUS ? elevation :
    (x: number, z: number) => elevation(x, z) * ramp(flat, flat + 18, Math.hypot(x, z))
  const slices = 224
  const radii: number[] = []
  for (let r = flat; r < 330; r += r < 38 ? 0.57 : r < 69 ? 1.18 : r < 124 ? 2.15 : 4.2) radii.push(r)
  const n = radii.length * slices + 1
  const positions = new Float32Array(n * 3)
  const shade = new Float32Array(n).fill(1)
  const faces: number[] = []
  for (let u = 0; u < slices; u++) {
    const xDir = Math.cos(u * Math.PI * 2 / slices)
    const zDir = Math.sin(u * Math.PI * 2 / slices)
    for (let j = 0; j < radii.length; j++) {
      const i = 1 + j * slices + u
      const next = 1 + j * slices + (u + 1) % slices
      const r = radii[j]
      const x = xDir * r, z = zDir * r
      const y = sample(x, z)
      positions[i*3] = x
      positions[i*3+1] = y
      positions[i*3+2] = z
      // Sun visibility across undulating dunes, beyond the moving shadow map.
      let obstruction = 0
      if (r > 20) {
        for (const distance of [3, 7, 13, 21, 34]) {
          const high = sample(x + SUN_DIR.x * distance, z + SUN_DIR.z * distance)
          obstruction = Math.max(obstruction, (high - y) / distance - SUN_DIR.y)
        }
      }
      shade[i] = 1 - 0.78 * ramp(0, 0.14, obstruction)
      if (j === 0) faces.push(0, next, i)
      else {
        const a = i - slices, b = next - slices
        faces.push(a,b,i,b,next,i)
      }
    }
  }
  const ground = new THREE.BufferGeometry()
  ground.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  ground.setAttribute('visibility', new THREE.BufferAttribute(shade, 1))
  ground.setIndex(faces)
  ground.computeVertexNormals()
  const normals = ground.getAttribute('normal')
  for (let i=0; i<=slices; i++) normals.setXYZ(i, 0,1,0)
  return ground
}
