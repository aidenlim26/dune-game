import * as THREE from 'three'

// All surfaces share a single indexed geometry. Each vertex uses a rigid joint.
// Overlapping hems, gauntlets and pauldrons hide the bends between them.
export const joint = { body: 0, head: 1, left: 2, right: 7, blade: 12, count: 13 }
export const thigh = 0, boot = 2, sleeve = 3
const shin = 1, bracer = 4

// Night company, bone company, specular strength.
type Dye = [number, number, number]
const coat: Dye = [0x302b2c, 0x807464, 0]
const plate: Dye = [0x413d3b, 0xcfc5b1, 0.13]
const trim: Dye = [0x745544, 0xa08b73, 0.18]
const glove: Dye = [0x2b2424, 0x463c35, 0]
const hood: Dye = [0x252328, 0xb5a997, 0]
const shadow: Dye = [0x101018, 0x191819, 0]
const sash: Dye = [0x703f2f, 0x784732, 0]
const wrap: Dye = [0x3c3434, 0x887763, 0]
const steel: Dye = [0x928e83, 0xa19e93, 0.64]
const bevel: Dye = [0xd8d4c6, 0xe3ddd2, 0.97]
// Palette slots correspond to the near fighters' leather, cloth and metal.
const swatches = [coat, plate, trim, glove, hood, shadow, sash, wrap, steel, bevel]
export const colours = {
  flax: [0x635b50, 0xb9a98e, 0x897558, 0x393431, 0xb9ad97, 0x151820, 0x9c8768, 0x95816d, 0xe9d8af, 0xffefcb],
  stone: [0x5f574e, 0xb3a48b, 0x8a775d, 0x393737, 0xafa48f, 0x151820, 0x9c8768, 0x887b69, 0xe9d8af, 0xffefcb],
  guard: [0x878178, 0xd9d1bd, 0xb4a698, 0x403d39, 0xd9d1bd, 0x302a25, 0x9c3728, 0xafa491, 0xaba9a7, 0xece4d7],
  heavy: [0x222427, 0x35393c, 0x616566, 0x252627, 0x1b1d1f, 0x121319, 0x383636, 0x322f2c, 0x47484b, 0x949493],
  captain: [0x272521, 0x433c31, 0x89785d, 0x201d1c, 0x3c3934, 0x16130f, 0x27231e, 0x39352b, 0x98908b, 0xe2d8c4],
}

type Ring = [height: number, width: number, depth: number, back?: number, light?: number]

export function makeFigure() {
  const points: number[] = [], indices: number[] = []
  const dark: number[] = [], light: number[] = [], rig: number[] = []
  const dyeData: number[] = []
  const color = new THREE.Color()
  function vertex(bone: number, dye: Dye, x: number, y: number, z: number, value: number, cloth?: number) {
    points.push(x, y, z)
    dark.push(...color.setHex(dye[0]).multiplyScalar(value).toArray())
    light.push(...color.setHex(dye[1]).multiplyScalar(value).toArray())
    rig.push(bone, dye[2], cloth ?? 0)
    dyeData.push(swatches.indexOf(dye), value, Number(cloth !== undefined))
  }

  // Cross-sections run from hem to collar along the joint's local Y.
  function shell(bone: number, dye: Dye, sides: number, rings: Ring[]) {
    const first = points.length / 3
    for (let i = 0; i < rings.length; i++) {
      const [y, rx, rz, z = 0, light = 1] = rings[i]
      for (let j = 0; j < sides; j++) {
        const a = 2 * Math.PI * j / sides
        // A continuous fold over the eye slit and a narrow bevel on the blade.
        const front = Math.cos(a)
        const x = Math.sin(a) * rx
        const visor = bone === joint.head && front > 0.4 && i >= 3 && i <= 4
        const edge = dye === steel && j === 0
        const tilt = dye === sash ? -x * 0.14 : 0
        vertex(bone, visor ? shadow : edge ? bevel : dye, x, y + tilt, z - rz * front, light)
        if (i === 0) continue
        const k = first + (i - 1) * sides + j
        const next = j === sides - 1 ? k - j : k + 1
        indices.push(k, k + sides, next, next, k + sides, next + sides)
      }
    }
    const last = first + (rings.length - 1) * sides
    for (let j = 1; j < sides - 1; j++) {
      indices.push(first, first + j, first + j + 1, last, last + j + 1, last + j)
    }
  }

  const { body, head, blade } = joint
  // The chest sits inside the shoulder shells even when the elbow rises.
  shell(body, coat, 8, [
    [-0.135, 0.179, 0.126, 0.012, 0.64], [0.034, 0.166, 0.121],
    [0.187, 0.145, 0.107, 0, 0.65], [0.38, 0.176, 0.124],
  ])
  shell(body, glove, 8, [[0.038, 0.171, 0.128], [0.127, 0.161, 0.122]])
  shell(body, sash, 8, [[0.103, 0.168, 0.127], [0.145, 0.16, 0.12]])
  shell(body, plate, 8, [
    [0.15, 0.159, 0.126, 0, 0.64], [0.33, 0.188, 0.143, -0.01],
    [0.46, 0.206, 0.143], [0.514, 0.19, 0.113, 0, 0.73], [0.56, 0.111, 0.102],
  ])
  shell(body, hood, 8, [
    [0.443, 0.192, 0.151, -0.003, 0.52], [0.491, 0.196, 0.146],
    [0.531, 0.157, 0.14, -0.008, 0.67], [0.592, 0.112, 0.119],
  ])
  // The crown rings above the visor double as the Court's hat brim.
  shell(head, hood, 10, [
    [-0.048, 0.092, 0.109, 0.018, 0.49], [0.057, 0.094, 0.118, 0.003, 0.79],
    [0.12, 0.102, 0.135, -0.009, 0.91], [0.137, 0.101, 0.12, 0, 0.43],
    [0.165, 0.103, 0.12, 0, 0.46], [0.18, 0.108, 0.134, -0.006],
    [0.216, 0.104, 0.126, 0, 0.8], [0.25, 0.081, 0.09, 0.006], [0.274, 0.037, 0.041],
  ])

  // The shoulder webbing slopes across the plate, tucked under the sash.
  const strap = points.length / 3
  const path = [[-0.158, 0.49, -0.11], [-0.074, 0.366, -0.166], [0.03, 0.274, -0.161],
    [0.124, 0.179, -0.119], [0.143, 0.122, -0.09]]
  for (let j = 0; j < path.length; j++) {
    const [x, y, z] = path[j]
    vertex(body, glove, x - 0.017, y - 0.02, z, 0.68)
    vertex(body, trim, x + 0.017, y + 0.02, z, 1)
    const k = strap + 2 * j
    if (j > 0) indices.push(k - 2, k, k - 1, k - 1, k, k + 1)
  }

  const limbStart = points.length
  for (const side of [joint.left, joint.right]) {
    shell(side + thigh, coat, 6, [
      [-0.047, 0.073, 0.073], [0.078, 0.092, 0.089], [0.21, 0.114, 0.116],
      [0.32, 0.116, 0.123], [0.47, 0.087, 0.097, 0, 0.51],
    ])
    // Short cloth tassets follow the knee independently of the torso.
    shell(side + thigh, wrap, 6, [
      [side === joint.left ? 0.14 : 0.24, 0.133, 0.154, 0.013, 0.66],
      [0.296, 0.128, 0.15, 0.014], [0.451, 0.118, 0.121, 0, 0.67],
    ])
    shell(side + shin, glove, 6, [
      [-0.025, 0.06, 0.058], [0.22, 0.085, 0.097, 0.012], [0.451, 0.079, 0.08],
    ])
    shell(side + shin, plate, 6, [
      [0.296, 0.08, 0.067, -0.026, 0.45], [0.407, 0.102, 0.096, -0.019], [0.478, 0.084, 0.078, -0.016],
    ])
    shell(side + boot, glove, 6, [
      [-0.09, 0.073, 0.151, -0.065, 0.42], [-0.037, 0.074, 0.153, -0.064],
      [0.013, 0.066, 0.115, -0.036], [0.104, 0.075, 0.074],
    ])
    shell(side + sleeve, coat, 6, [[-0.043, 0.066, 0.073], [0.18, 0.094, 0.094], [0.346, 0.087, 0.091]])
    shell(side + sleeve, plate, 6, [
      [side === joint.left ? 0.125 : 0.197, 0.107, 0.117, 0, 0.55],
      [0.242, 0.124, 0.128], [0.329, 0.118, 0.118], [0.383, 0.073, 0.086],
    ])
    shell(side + bracer, glove, 6, [
      [-0.071, 0.061, 0.063], [0.015, 0.073, 0.066], [0.095, 0.049, 0.051], [0.349, 0.074, 0.073],
    ])
    shell(side + bracer, trim, 6, [
      [0.089, 0.064, 0.062, 0, 0.62], [0.192, 0.082, 0.076], [0.272, 0.079, 0.08, 0, 0.67],
    ])
  }
  // Reduce the sleeve and thigh envelopes without shortening any joint.
  // Six-sided tubes already have a projected width of sqrt(3) times the radius.
  for (let i = limbStart; i < points.length; i += 3) {
    const part = (rig[i] - joint.left) % (joint.right - joint.left)
    const scale = part === boot ? 0.94 : part === sleeve ? 0.74 : part === bracer ? 0.83 : 0.82
    points[i] *= scale
    if (part !== boot) points[i + 2] *= scale
  }
  shell(blade, glove, 5, [[-0.165, 0.031, 0.031], [0.121, 0.032, 0.032]])
  shell(blade, trim, 6, [[0.081, 0.039, 0.127], [0.125, 0.038, 0.097]])
  shell(blade, steel, 4, [
    [0.12, 0.02, 0.039], [0.63, 0.017, 0.036, 0.016], [0.91, 0.012, 0.029, 0.05], [1.05, 0.001, 0.001, 0.094],
  ])

  // The free end of a shoulder wrap catches the wind above the heavier cloak.
  const scarf = points.length / 3
  for (let i = 0; i <= 6; i++) {
    const v = i / 6
    const x = -0.124 - 0.108 * v
    vertex(body, wrap, x, 0.48 - 0.41 * v, 0.086 + v * 0.911, 0.64, -v)
    vertex(body, wrap, x + 0.081, 0.558 - 0.47 * v, 0.086 + v * 0.966, 1.14, -v)
    const k = scarf + 2 * i
    if (i > 0) indices.push(k - 2, k, k - 1, k - 1, k, k + 1)
  }

  // Uneven, pleated trailing edge. Cloth coordinate doubles as the wind weight.
  const first = points.length / 3
  const cols = 10, rows = 5
  for (let i = 0; i <= rows; i++) {
    const v = i / rows
    for (let j = 0; j <= cols; j++) {
      const u = 2 * j / cols - 1
      const fold = Math.cos(j * 2.65 + v * 0.8)
      const x = u * (0.228 + 0.17 * v) - 0.068 * v
      const hem = 0.092 * Math.abs(u) + 0.085 * Math.sin(j * 1.67) + (j === 3 ? 0.132 : 0)
      const y = 0.522 - 1.14 * v + hem * v ** 4 + 0.11 * v * u
      const z = 0.152 + 0.255 * v + fold * (0.022 + v * 0.049) - u * u * (0.127 + 0.099 * v)
      vertex(body, hood, x, y, z, 0.79 + fold * 0.29, v)
      const k = first + i * (cols + 1) + j
      if (i < rows && j < cols) indices.push(k, k + cols + 1, k + 1, k + 1, k + cols + 1, k + cols + 2)
    }
  }
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setAttribute('night', new THREE.Float32BufferAttribute(dark, 3))
  geometry.setAttribute('boneDye', new THREE.Float32BufferAttribute(light, 3))
  geometry.setAttribute('rig', new THREE.Float32BufferAttribute(rig, 3))
  geometry.setAttribute('pigment', new THREE.Float32BufferAttribute(dyeData, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}
