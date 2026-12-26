/**
 * The wardrobe is built once per silhouette. Pattern pieces live in the
 * coordinates of their joint, then share one vertex buffer and one material.
 * All distances are in metres. The chest faces -Z.
 */
import { shadeSeams } from './occlusion'
import { attachDigits, digits, digitOffset, type Digit } from './digits'
import {
  Bone, BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, Skeleton, SkinnedMesh, Vector3,
  type MeshStandardMaterial,
} from 'three'

export type Finish = readonly [colour: number, roughness: number, metal: number, pattern?: number]
export const grain = { reeds: 1, rings: 2, mesh: 3, file: 4, bellows: 5, score: 6, ribs: 7, shield: 8 } as const
export const incise = (mat: Finish, id: typeof grain[keyof typeof grain]): Finish =>
  [mat[0], mat[1], mat[2], id]
export type Point = [x: number, y: number, z: number]
export type Section = [y: number, width: number, depth: number, x?: number, z?: number, light?: number]
export type Part =
  | 'hips' | 'chest' | 'head' | 'weapon' | 'eyes'
  | 'upperL' | 'lowerL' | 'handL' | 'wristL' | 'upperR' | 'lowerR' | 'handR' | 'wristR'
  | 'thighL' | 'shinL' | 'footL' | 'thighR' | 'shinR' | 'footR'
  | 'cloth0' | 'cloth1' | 'cloth2' | 'cloth3' | 'cloth4' | 'cloth5'
  | 'tail0' | 'tail1' | 'tail2' | 'tail3' | 'tail4' | 'tail5'
  | Digit

const parts: Part[] = [
  'hips', 'chest', 'head', 'weapon',
  'upperL', 'lowerL', 'handL', 'wristL', 'upperR', 'lowerR', 'handR', 'wristR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
  'cloth0', 'cloth1', 'cloth2', 'cloth3', 'cloth4', 'cloth5',
  'tail0', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5',
  'eyes', ...digits,
]
export const eyeHeight = 0.022
const armParts = new Set<Part>(['upperL', 'lowerL', 'handL', 'wristL', 'upperR', 'lowerR', 'handR', 'wristR', 'weapon', ...digits])
export const tau = 2 * Math.PI
export const cloth = (hex: number): Finish => [hex, 0.93, 0]
export const hide = (hex: number): Finish => [hex, 0.61, 0.035]
export const metal = (hex: number): Finish => [hex, 0.38, 0.57]
export const enamel = (hex: number): Finish => [hex, 0.54, 0.19]

interface ShellOptions {
  // A full circle starts at the back seam. A limited arc of zero is in front.
  angle?: number
  arc?: number
  sides?: number
  exponent?: number
  wrinkle?: number
  deform?: (p: Vertex, angle: number, t: number) => void
}

interface Vertex {
  x: number
  y: number
  z: number
  light: number
  /** Fraction of this vertex controlled by the next cloth joint. */
  blend?: number
  joint?: Part
}

function signedPow(x: number, power: number) {
  return Math.sign(x) * Math.pow(Math.abs(x), power)
}

export class Tailor {
  private readonly position: number[] = []
  private readonly colour: number[] = []
  private readonly uv: number[] = []
  private readonly finish: number[] = []
  private readonly pattern: number[] = []
  private readonly indices: number[] = []
  private readonly arms: number[] = []
  private readonly skin: number[] = []
  private readonly weight: number[] = []
  private readonly seams: [number, number][] = []
  private readonly tint = new Color()
  private joint: Part = 'hips'

  private across = 1
  private depth = 1

  // Fit all layers of one sleeve or boot together before computing normals.
  // The Y axis remains in joint metres, including the soles and hand anchors.
  at(joint: Part, across = 1, depth = across) {
    this.joint = joint
    this.across = across
    this.depth = depth
  }

  // Parameterised panels, clockwise looking down from above.
  panel(
    mat: Finish, cols: number, rows: number, width: number, length: number,
    place: (u: number, v: number) => Vertex, seamless = false,
  ) {
    this.tint.setHex(mat[0])
    const base = this.position.length / 3
    const pitch = cols + 1
    const isArm = armParts.has(this.joint)
    const pivot = digitOffset.get(this.joint)
    const dust = this.joint.startsWith('foot') ? 0.97 : this.joint.startsWith('shin') ? 0.63 :
      this.joint.startsWith('thigh') ? 0.33 : this.joint === 'weapon' ? 0.017 : 0.104
    for (let j = 0; j <= rows; j++) {
      const v = j / rows
      for (let i = 0; i <= cols; i++) {
        const u = i / cols
        const vertex = place(u, v)
        const { x, y, z, light } = vertex
        const index = parts.indexOf(vertex.joint ?? this.joint)
        const blend = vertex.blend ?? 0
        if (pivot) this.position.push(x - pivot[0], y - pivot[1], z - pivot[2])
        else this.position.push(x * this.across, y, z * this.depth)
        this.colour.push(this.tint.r * light, this.tint.g * light, this.tint.b * light)
        this.finish.push(mat[1], mat[2], Math.max(0, light - 1) * 1.57, dust)
        this.pattern.push(mat[3] ?? 0)
        this.skin.push(index, blend > 0 ? index + 1 : 0, 0, 0)
        this.weight.push(1 - blend, blend, 0, 0)
        this.uv.push(u * width * 3.8, (1 - v) * length * 3.8)
        if (j < rows && i < cols) {
          const a = base + j * pitch + i
          const b = a + pitch
          this.indices.push(a, a + 1, b, b, a + 1, b + 1)
          if (isArm) this.arms.push(a, a + 1, b, b, a + 1, b + 1)
        }
      }
      if (seamless) this.seams.push([base + j * pitch, base + j * pitch + cols])
    }
  }

  /** Stacked oval sections, from the highest to the lowest. */
  shell(mat: Finish, sections: Section[], options: ShellOptions = {}) {
    const { angle = 0, arc = tau, sides = 20, exponent = 1, wrinkle = 0, deform } = options
    const first = sections[0]!
    const last = sections[sections.length - 1]!
    const width = Math.max(...sections.map(s => s[1])) * arc
    this.panel(mat, sides, sections.length - 1, width, Math.abs(first[0] - last[0]) + 0.01, (u, v) => {
      const [y, rx, rz, cx = 0, cz = 0, l = 1] = sections[Math.round(v * (sections.length - 1))]!
      const a = angle + (u - 0.5) * arc
      const wave = wrinkle * (
        Math.sin(5 * a + y * 15) * 0.5 + Math.cos(9 * a - y * 7) * 0.3
        + Math.sin(3 * a + y * 38) * 0.36 + Math.sin(2 * a - y * 75) * 0.32
      )
      const p: Vertex = {
        x: cx + signedPow(Math.sin(a), exponent) * (rx + wave),
        y, z: cz - signedPow(Math.cos(a), exponent) * (rz + wave),
        light: l * (1 + wave * 12),
      }
      deform?.(p, a, v)
      return p
    }, arc === tau)
  }

  oval(mat: Finish, center: Point, size: Point, sides = 14, rows = 8) {
    const [x, y, z] = center
    const [rx, ry, rz] = size
    this.panel(mat, sides, rows, tau * rx, Math.PI * ry, (u, v) => {
      const a = (u - 0.5) * tau, b = v * Math.PI
      const r = Math.max(0.0001, Math.sin(b))
      return {
        x: x + rx * Math.sin(a) * r,
        y: y + ry * Math.cos(b),
        z: z - rz * Math.cos(a) * r,
        light: 1.07 - 0.21 * v,
      }
    }, true)
  }

  /** A small case with radiused corners and a bevel that catches the light. */
  case(mat: Finish, [x, y, z]: Point, [w, h, d]: Point, yaw = 0, roll = 0) {
    const r = Math.min(w, h, d) * 0.26
    const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(roll), s = Math.sin(roll)
    this.shell(mat, [
      [h, 0.0001, 0.0001], [h, w - r, d - r], [h - r, w, d, 0, 0, 1.25],
      [r - h, w, d], [-h, w - r, d - r, 0, 0, 0.74], [-h, 0.0001, 0.0001],
    ], {
      exponent: 0.33, sides: 12,
      deform(p) {
        const xx = p.x * c - p.y * s
        p.y = y + p.y * c + p.x * s
        p.x = x + xx * a + p.z * b
        p.z = z + p.z * a - xx * b
      },
    })
  }

  /** A tapered hose, piped edge, or digit. Profile points need not be vertical. */
  cord(mat: Finish, points: Point[], radius: number | number[], sides = 6) {
    const path = points.map(p => new Vector3(...p))
    const binormals: Vector3[] = [], normals: Vector3[] = []
    let normal = new Vector3(1, 0, 0)
    let distance = 0
    for (let i = 0; i < path.length; i++) {
      const before = path[Math.max(i - 1, 0)]!, after = path[Math.min(i + 1, path.length - 1)]!
      if (i) distance += path[i]!.distanceTo(before)
      const tangent = after.clone().sub(before).normalize()
      if (Math.abs(normal.dot(tangent)) > 0.999) normal.set(0, 0, 1)
      const binormal = tangent.clone().cross(normal).normalize()
      normal = binormal.clone().cross(tangent).normalize()
      binormals.push(binormal)
      normals.push(normal)
    }
    const r0 = typeof radius === 'number' ? radius : Math.max(...radius)
    this.panel(mat, sides, path.length - 1, tau * r0, distance, (u, v) => {
      const i = Math.round(v * (path.length - 1))
      const p = path[i]!, n = normals[i]!, b = binormals[i]!
      const r = typeof radius === 'number' ? radius : radius[i]!
      const x = Math.cos(tau * u) * r, y = Math.sin(tau * u) * r
      return {
        x: p.x + n.x * x + b.x * y, y: p.y + n.y * x + b.y * y, z: p.z + n.z * x + b.z * y,
        light: 0.85 + 0.15 * Math.sin(Math.PI * v),
      }
    }, true)
  }

  build() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.position, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.colour, 3))
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    g.setAttribute('finish', new Float32BufferAttribute(this.finish, 4))
    g.setAttribute('pattern', new BufferAttribute(new Uint8Array(this.pattern), 1))
    g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(this.skin), 4))
    g.setAttribute('skinWeight', new Float32BufferAttribute(this.weight, 4))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    const normals = g.getAttribute('normal')
    const n = new Vector3(), m = new Vector3()
    for (const [a, b] of this.seams) {
      n.fromBufferAttribute(normals, a).add(m.fromBufferAttribute(normals, b)).normalize()
      normals.setXYZ(a, n.x, n.y, n.z)
      normals.setXYZ(b, n.x, n.y, n.z)
    }
    shadeSeams(g, parts)
    return { geometry: g, armIndices: this.arms }
  }
}

export function dress(geometry: BufferGeometry, material: MeshStandardMaterial) {
  const mesh = new SkinnedMesh(geometry, material)
  const bones = parts.map(name => {
    const b = new Bone()
    b.name = name
    mesh.add(b)
    return b
  })
  const joint = Object.fromEntries(bones.map(b => [b.name, b])) as Record<Part, Bone>
  mesh.bind(new Skeleton(bones))
  joint.head.add(joint.eyes)
  joint.eyes.position.y = eyeHeight
  attachDigits(joint)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  return { mesh, joint }
}

export type Rig = ReturnType<typeof dress>
