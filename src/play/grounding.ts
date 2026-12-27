import {
  DataTexture, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, LinearFilter, MathUtils,
  Matrix4, MeshBasicMaterial, PlaneGeometry, RGBAFormat, Vector3,
} from 'three'
import type { Object3D, Scene } from 'three'
import type { Army } from '../shared.ts'
import type { FighterView } from '../fighters/index.ts'
import type { Part } from '../fighters/tailor.ts'

// Sample the two ends of each support in joint space. Radii follow the fall
// rig. Boot centres sit one radius above the tread at local Y = -0.089 m.
function support(a: Vector3, b: Vector3, radius: number, reach: number, width: number, opacity: number) {
  return { a, b, radius, reach, width, opacity }
}

const boot = support(new Vector3(0, -.03, .02), new Vector3(0, -.03, -.17), .059, .26, .39, .94)
const thigh = support(new Vector3(0, -.09, 0), new Vector3(0, -.34, 0), .109, .22, .55, .48)
const shin = support(new Vector3(), new Vector3(0, -.28, 0), .1, .15, .46, .48)
const upper = support(new Vector3(), new Vector3(0, -.23, 0), .121, .21, .52, .48)
const forearm = support(new Vector3(), new Vector3(0, -.30, 0), .073, .16, .4, .46)
type Support = ReturnType<typeof support>
const supports = new Map<string, Support>(Object.entries({
  footL: boot, footR: boot, thighL: thigh, thighR: thigh, shinL: shin, shinR: shin,
  upperL: upper, upperR: upper, lowerL: forearm, lowerR: forearm,
  hips: support(new Vector3(-.087, 0, 0), new Vector3(.087, 0, 0), .156, .43, .82, .68),
  // The chest joint is at the waist. The shoulder line lies 408 mm up its Y axis.
  chest: support(new Vector3(0, .08, 0), new Vector3(0, .396, 0), .171, .44, .96, .74),
  head: support(new Vector3(), new Vector3(), .144, .29, .66, .68),
} satisfies Partial<Record<Part, Support>>))

function bind(root: Object3D) {
  const parts: { joint: Object3D, shape: Support }[] = []
  root.traverse(joint => {
    const shape = supports.get(joint.name)
    if (shape) parts.push({ joint, shape })
  })
  return parts
}

// Measure clearance from the underside of the support. Fade continuously
// through both lift-off and burial.
function weight(y: number, { radius, reach }: Support) {
  const gap = Math.max(0, y - radius)
  if (gap >= reach || y <= -radius) return 0
  if (y < radius) return MathUtils.smoothstep(y, -radius, radius)
  return (1 - MathUtils.smoothstep(gap, 0, reach)) / (1 + gap / radius)
}

/** Soft local occlusion complements the long sun shadow. One ellipse per
 * nearby support keeps the heel and toe from darkening each other. */
export function createGrounding(scene: Scene) {
  const n = 64, data = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = ((x + .5) * 2 / n - 1) ** 2 + ((y + .5) * 2 / n - 1) ** 2
    data.set([255, 255, 255, Math.round(220 * Math.max(0, 1 - r) ** 3)], 4 * (y * n + x))
  }
  const map = new DataTexture(data, n, n, RGBAFormat)
  map.minFilter = map.magFilter = LinearFilter
  map.needsUpdate = true
  // Boot and body contacts for the foreground, plus a soft projected
  // silhouette per soldier, including the batched distant ranks.
  const capacity = 24 * supports.size + 101
  const colors = new InstancedBufferAttribute(new Uint8Array(capacity * 4).fill(255), 4, true)
  colors.setUsage(DynamicDrawUsage)
  const geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  geometry.setAttribute('color', colors)
  const material = new MeshBasicMaterial({
    color: 0x351b12, transparent: true, depthWrite: false, opacity: .58, map, vertexColors: true,
    polygonOffset: true, polygonOffsetFactor: -1,
  })
  const mesh = new InstancedMesh(geometry, material, capacity)
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.count = 0
  mesh.name = 'Contact shadows'
  mesh.frustumCulled = false
  mesh.renderOrder = -3
  scene.add(mesh)
  const bindings = new WeakMap<Object3D, ReturnType<typeof bind>>()
  const a = new Vector3(), b = new Vector3(), matrix = new Matrix4()

  function project(joint: Object3D, shape: Support, floor: number) {
    a.copy(shape.a).applyMatrix4(joint.matrixWorld)
    b.copy(shape.b).applyMatrix4(joint.matrixWorld)
    const wa = weight(a.y - floor, shape), wb = weight(b.y - floor, shape)
    const peak = Math.max(wa, wb), low = Math.min(wa, wb)
    const strength = shape.opacity * (.7 * peak + .3 * low)
    if (strength < .5 / 255 || mesh.count >= capacity) return

    // Move the centre towards the loaded end and foreshorten on the sand.
    // A vertical segment becomes a disc, so it has no unstable heading.
    const dx = b.x - a.x, dz = b.z - a.z
    const span = Math.sqrt(dx * dx + dz * dz)
    const sin = span > 1e-6 ? dx / span : 0
    const cos = span > 1e-6 ? dz / span : 1
    const balance = wb / (wa + wb)
    const width = shape.width * (1 + .22 * (1 - peak))
    const depth = width + 1.55 * span * (2 * low / (wa + wb))
    matrix.set(
      cos * width, 0, sin * depth, a.x + dx * balance,
      0, 1, 0, floor + .005,
      -sin * width, 0, cos * depth, a.z + dz * balance,
      0, 0, 0, 1,
    )
    colors.setW(mesh.count, strength)
    mesh.setMatrixAt(mesh.count++, matrix)
  }

  function add({ root }: Pick<FighterView, 'root'>, floor = 0) {
    let parts = bindings.get(root)
    if (!parts) {
      parts = bind(root)
      bindings.set(root, parts)
    }
    for (const { joint, shape } of parts) project(joint, shape, floor)
  }

  return {
    setArmy(army: Army | undefined) {
      material.color.setHex(army === 'captain' ? 0x070f14 : army === 'heavy' ? 0x101010 : 0x351b12)
      material.opacity = army === 'captain' ? .71 : .58
    },
    begin() { mesh.count = 0 },
    shade(x: number, z: number, y: number, fallen: boolean) {
      if (mesh.count >= capacity) return
      const width = fallen ? 1.54 : 1.08
      const length = fallen ? 2.55 : 1.77
      matrix.set(
        .87*width, 0, .49*length, x+.083,
        0, 1, 0, y+.008,
        -.49*width, 0, .87*length, z+.144,
        0, 0, 0, 1,
      )
      colors.setW(mesh.count,.83)
      mesh.setMatrixAt(mesh.count++,matrix)
    },
    add,
    flush() {
      if (!mesh.count) return
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
      colors.clearUpdateRanges()
      colors.addUpdateRange(0, mesh.count * 4)
      mesh.instanceMatrix.needsUpdate = true
      colors.needsUpdate = true
    },
    dispose() {
      scene.remove(mesh)
      geometry.dispose()
      mesh.dispose()
      material.dispose()
      map.dispose()
    },
  }
}
