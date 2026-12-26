import type { BufferGeometry } from 'three'
import type { Part } from './tailor'
import { digitOffset } from './digits'

/**
 * Bake contact shade into the pattern pieces in the neutral pose. The legs,
 * sleeves, torso and weapon are evaluated in separate spaces so a swinging
 * arm never leaves a baked shadow on the chest. Adjacent rings of the same
 * scarf share a space, including through the weighted portions.
 */
function origin(part: Part) {
  const digit = digitOffset.get(part)
  if (digit) return [digit[0], digit[1], 12 + digit[2]]
  if (part === 'eyes') return [0, 0.644, -0.026]
  if (part === 'head') return [0, 0.622, -0.026]
  if (part === 'chest') return [0, 0, 0]
  if (part === 'hips') return [0, -0.131, 0]
  if (part.startsWith('cloth')) return [0, 0, 3]
  if (part.startsWith('tail')) return [0, 0, 6]
  if (part === 'weapon' || part === 'handR') return [0, 0, 9]
  if (part === 'handL') return [0, 0, 12]
  const s = part.endsWith('L') ? -1 : 1
  if (part.startsWith('upper')) return [s, 0, 0]
  if (part.startsWith('lower')) return [s, -0.316, 0]
  if (part.startsWith('wrist')) return [s, -0.586, 0]
  if (part.startsWith('thigh')) return [s, 0, 3]
  if (part.startsWith('shin')) return [s, -0.441, 3]
  return [s, -0.883, 3]
}

const span = 0.034
const invSpan = 1 / span
const cells = 128
const plane = cells * cells
function cell(x: number, y: number, z: number) {
  return Math.floor(x * invSpan) + cells * Math.floor(y * invSpan) + plane * Math.floor(z * invSpan)
}

export function shadeSeams(g: BufferGeometry, parts: Part[]) {
  const skin = g.getAttribute('skinIndex')
  const normals = g.getAttribute('normal')
  const colour = g.getAttribute('color')
  const pos = g.getAttribute('position')
  const offsets = parts.map(origin)
  const xyz = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = offsets[skin.getX(i)]
    xyz.set([x + pos.getX(i), y + pos.getY(i), z + pos.getZ(i)], i * 3)
  }
  const index = g.index!
  const buckets = new Map<number, number[]>()
  for (let k = 0; k < index.count; k += 3) {
    const a = index.getX(k) * 3, b = index.getX(k + 1) * 3, c = index.getX(k + 2) * 3
    const x = (xyz[a] + xyz[b] + xyz[c]) / 3
    const y = (xyz[a + 1] + xyz[b + 1] + xyz[c + 1]) / 3
    const z = (xyz[a + 2] + xyz[b + 2] + xyz[c + 2]) / 3
    const ux = xyz[b] - xyz[a], uy = xyz[b + 1] - xyz[a + 1], uz = xyz[b + 2] - xyz[a + 2]
    const vx = xyz[c] - xyz[a], vy = xyz[c + 1] - xyz[a + 1], vz = xyz[c + 2] - xyz[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const area = Math.sqrt(nx * nx + ny * ny + nz * nz) / (2 * Math.PI)
    if (area < 1e-7) continue
    const id = cell(x, y, z)
    let bucket = buckets.get(id)
    if (!bucket) {
      bucket = []
      buckets.set(id, bucket)
    }
    bucket.push(x, y, z, area)
  }
  const neighbours: number[] = []
  for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    neighbours.push(x + cells * y + plane * z)
  }
  // Approximate each triangle by a tiny disc at its centroid. Only the part
  // of its solid angle in the outward hemisphere darkens the vertex.
  for (let i = 0; i < pos.count; i++) {
    const x = xyz[i * 3], y = xyz[i * 3 + 1], z = xyz[i * 3 + 2]
    const nx = normals.getX(i), ny = normals.getY(i), nz = normals.getZ(i)
    const id = cell(x, y, z)
    let shade = 0
    for (const n of neighbours) {
      const faces = buckets.get(id + n)
      if (!faces) continue
      for (let k = 0; k < faces.length; k += 4) {
        const dx = faces[k] - x, dy = faces[k + 1] - y, dz = faces[k + 2] - z
        const r2 = dx * dx + dy * dy + dz * dz
        if (r2 > span ** 2) continue
        const cosine = nx * dx + ny * dy + nz * dz - 0.0009
        if (cosine <= 0) continue
        const a = faces[k + 3]
        const dist = Math.sqrt(r2)
        shade += cosine * (1 - dist * invSpan) * a / (dist * (r2 + 2 * a))
      }
    }
    const factor = 0.22 + 0.78 * Math.exp(-1.85 * shade)
    colour.setXYZ(i, colour.getX(i) * factor, colour.getY(i) * factor, colour.getZ(i) * factor)
  }
}
