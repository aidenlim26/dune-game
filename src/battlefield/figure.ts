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
  teal: [0x363537, 0x443f3a, 0xa78d6b, 0x242529, 0x35635e, 0x151820, 0x60cec1, 0x79a097, 0xd8c79c, 0xffefcb],
  blue: [0x363537, 0x443f3a, 0xa78d6b, 0x242529, 0x506d80, 0x151820, 0x60cec1, 0x293c4c, 0xd8c79c, 0xffefcb],
  guard: [0x3e3c39, 0xd9d1bd, 0x978e7e, 0x302d2a, 0xd9d1bd, 0x141519, 0xa74127, 0xafa491, 0xaba9a7, 0xece4d7],
  heavy: [0x2a292a, 0x4a4846, 0x817967, 0x242529, 0x534d46, 0x121319, 0xbd592e, 0x655548, 0x868587, 0xd3cfc1],
  captain: [0x282323, 0x392e2b, 0xd3a36a, 0x201b18, 0x902f20, 0x140e0b, 0xce5e30, 0x762918, 0x98908b, 0xf2cd91],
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
        const tilt = bone === joint.head ? x * 0.086 : dye === sash ? -x * 0.14 : 0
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
  // Split tunic under a tight belt, overlapping breastplate, high scarf.
  shell(body, coat, 8, [
    [-0.165, 0.223, 0.157, 0.024, 0.64], [0.034, 0.188, 0.133],
    [0.187, 0.149, 0.116, 0, 0.65], [0.38, 0.185, 0.131],
  ])
  shell(body, glove, 8, [[0.038, 0.193, 0.146], [0.127, 0.182, 0.141]])
  shell(body, sash, 8, [[0.103, 0.187, 0.147], [0.154, 0.177, 0.139]])
  shell(body, plate, 8, [
    [0.18, 0.161, 0.129, 0, 0.64], [0.33, 0.213, 0.156, -0.01],
    [0.46, 0.247, 0.153], [0.514, 0.236, 0.113, 0, 0.73], [0.56, 0.129, 0.107],
  ])
  shell(body, hood, 8, [
    [0.395, 0.247, 0.188, -0.003, 0.52], [0.487, 0.26, 0.181],
    [0.531, 0.222, 0.19, -0.008, 0.67], [0.592, 0.135, 0.156],
  ])
  // One continuous surface from the wrapped throat to the peaked hood.
  shell(head, hood, 10, [
    [-0.048, 0.174, 0.169, 0.018, 0.49], [0.057, 0.139, 0.149, 0.008, 0.79],
    [0.12, 0.128, 0.163, -0.01, 0.91], [0.13, 0.124, 0.143, 0, 0.43],
    [0.172, 0.125, 0.152, 0, 0.46], [0.18, 0.131, 0.178, -0.014],
    [0.225, 0.117, 0.14, 0, 0.8], [0.274, 0.084, 0.089, 0.006], [0.291, 0.043, 0.045],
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
