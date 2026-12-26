/** Offline numerical probe only. All posed positions come from the same
 * bone matrices and geometry used to draw the game. */
import { Matrix4, SkinnedMesh, Vector3 } from 'three'
import type { BufferGeometry } from 'three'
import type { FighterView } from '../../src/fighters/index.ts'
import type { CombatEvent } from '../../src/shared.ts'

const samples = new WeakMap<BufferGeometry, ReturnType<typeof bake>>()
const spacing = 0.021
const rows = 100

function mesh(view: FighterView) {
  const result = view.root.getObjectByProperty('isSkinnedMesh', true)
  if (!(result instanceof SkinnedMesh)) throw Error('Expected a posed fighter rig')
  return result
}

/** Sample the rigid panels of boots, armour, limbs and weapon on a grid
 * no coarser than 21 mm. Skip the soft, wind-driven cloth and tail. */
function bake(skin: SkinnedMesh, root: number, tip: number) {
  const geometry = skin.geometry
  const pos = geometry.getAttribute('position')
  const bone = geometry.getAttribute('skinIndex')
  const weight = geometry.getAttribute('skinWeight')
  const faces = geometry.getIndex()!
  const names = skin.skeleton.bones.map(b => b.name)
  const clouds = names.map(() => [] as number[])
  const lo = new Float64Array(rows + 1).fill(Infinity)
  const hi = new Float64Array(rows + 1).fill(-Infinity)
  const width = new Float64Array(rows + 1)
  const seen = new Set<number>()
  const a = new Vector3(), b = new Vector3(), c = new Vector3()

  function edge(a: Vector3, b: Vector3) {
    if (b.y <= a.y) return
    const first = Math.ceil((a.y - root - 1e-6) / (tip - root) * rows)
    const last = Math.floor((b.y - root + 1e-6) / (tip - root) * rows)
    for (let i = Math.max(0, first); i <= Math.min(rows, last); ++i) {
      const t = (root + i / rows * (tip - root) - a.y) / (b.y - a.y)
      const x = a.x + (b.x - a.x) * t
      const z = a.z + (b.z - a.z) * t
      lo[i] = Math.min(lo[i], z)
      hi[i] = Math.max(hi[i], z)
      width[i] = Math.max(width[i], Math.abs(x))
    }
  }

  for (let i = 0; i < faces.count; i += 3) {
    const ia = faces.getX(i), ib = faces.getX(i + 1), ic = faces.getX(i + 2)
    const id = bone.getX(ia), name = names[id]
    if (/^(cloth|tail)/.test(name) || bone.getX(ib) !== id || bone.getX(ic) !== id ||
        weight.getX(ia) < 1 || weight.getX(ib) < 1 || weight.getX(ic) < 1) continue
    a.fromBufferAttribute(pos, ia)
    b.fromBufferAttribute(pos, ib)
    c.fromBufferAttribute(pos, ic)
    if (name === 'weapon') {
      edge(a, b)
      edge(b, a)
      edge(a, c)
      edge(c, a)
      edge(c, b)
      edge(b, c)
    }
    const points = clouds[id]
    for (const k of [ia, ib, ic]) {
      if (seen.has(k)) continue
      seen.add(k)
      const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k)
      if (name === 'weapon' && y < root) continue
      points.push(x, y, z)
    }
    const n = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / spacing)
    if (n < 2) continue
    for (let j = 0; j < n; j++) {
      for (let k = j ? 0 : 1; k <= n - j; k++) {
        if (k === n) continue
        const u = j / n, v = k / n, w = 1 - u - v
        const y = a.y * w + b.y * u + c.y * v
        if (name === 'weapon' && y < root) continue
        points.push(a.x * w + b.x * u + c.x * v, y, a.z * w + b.z * u + c.z * v)
      }
    }
  }
  if (lo.some(x => !Number.isFinite(x))) throw Error('Blade profile has changed. Check the weapon panels.')
  return { clouds: clouds.map(c => Float32Array.from(c)), lo, hi, width, root, tip }
}

function geometryFor(view: FighterView) {
  const skin = mesh(view)
  const data = samples.get(skin.geometry) ?? bake(skin, view.bladeBase.position.y, view.bladeTip.position.y)
  samples.set(skin.geometry, data)
  return data
}

function edgeDistance(profile: ReturnType<typeof bake>, x: number, y: number, z: number) {
  const { root, tip, width, lo, hi } = profile
  const f = Math.max(0, Math.min(rows, (y - root) * rows / (tip - root)))
  const i = Math.min(rows - 1, Math.floor(f))
  const t = f - i
  const dx = Math.max(0, Math.abs(x) - width[i] - t * (width[i + 1] - width[i]))
  const dy = Math.max(0, root - y, y - tip)
  const dz = Math.max(0, lo[i] + t * (lo[i + 1] - lo[i]) - z, z - hi[i] - t * (hi[i + 1] - hi[i]))
  return dx * dx + dy * dy + dz * dz
}

/** Check the exact world-space event position independently of the closest
 * point between the two meshes. This is where effects and marks originate. */
export function measureEvent(a: FighterView, b: FighterView, e: CombatEvent) {
  if (e.y === undefined) throw Error('A blade impact was missing its height')
  const position = new Vector3(e.x, e.y, e.z)
  const matrix = new Matrix4(), p = new Vector3()
  const edge = (view: FighterView) => {
    p.copy(position).applyMatrix4(matrix.copy(view.bladeTip.parent!.matrixWorld).invert())
    return Math.sqrt(edgeDistance(geometryFor(view), p.x, p.y, p.z))
  }
  const source = edge(a)
  if (e.type === 'block' || e.type === 'parry') return { source, target: edge(b) }
  const { bones } = mesh(b).skeleton
  const { clouds } = geometryFor(b)
  let closest = Infinity
  for (let i = 0; i < bones.length; ++i) {
    if (bones[i].name === 'weapon') continue
    const samples = clouds[i]
    const m = bones[i].matrixWorld.elements
    for (let j = 0; j < samples.length; j += 3) {
      const x = samples[j], y = samples[j + 1], z = samples[j + 2]
      const dx = m[0] * x + m[4] * y + m[8] * z + m[12] - e.x
      if (dx * dx >= closest) continue
      const dy = m[1] * x + m[5] * y + m[9] * z + m[13] - e.y
      if (dx * dx + dy * dy >= closest) continue
      const dz = m[2] * x + m[6] * y + m[10] * z + m[14] - e.z
      closest = Math.min(closest, dx * dx + dy * dy + dz * dz)
    }
  }
  return { source, target: Math.sqrt(closest) }
}

export function measureGap(attacker: FighterView, defender: FighterView, witness?: Vector3) {
  const profile = geometryFor(attacker)
  const { clouds } = geometryFor(defender)
  const { bones } = mesh(defender).skeleton
  const bladeInverse = attacker.bladeTip.parent!.matrixWorld.clone().invert()
  const relative = new Matrix4()
  const { root, tip } = profile
  let blade = Infinity, body = Infinity, part = ''

  // Transform samples into the attacker's weapon space, then compute the
  // separation from the curved, tapered blade cross-section at that height.
  for (let joint = 0; joint < clouds.length; ++joint) {
    const points = clouds[joint]
    if (!points.length) continue
    const bone = bones[joint]
    const steel = bone.name === 'weapon'
    const m = relative.multiplyMatrices(bladeInverse, bone.matrixWorld).elements
    let closest = steel ? blade : body
    for (let k = 0; k < points.length; k += 3) {
      const a = points[k], b = points[k + 1], c = points[k + 2]
      const x = Math.abs(m[0] * a + m[4] * b + m[8] * c + m[12])
      if (x > 0.04 && (x - 0.04) ** 2 >= closest) continue
      const y = m[1] * a + m[5] * b + m[9] * c + m[13]
      const dy = Math.max(0, root - y, y - tip)
      if (dy * dy >= closest) continue
      const z = m[2] * a + m[6] * b + m[10] * c + m[14]
      const distance = edgeDistance(profile, x, y, z)
      if (distance >= closest) continue
      closest = distance
      if (witness && !steel) witness.set(a, b, c).applyMatrix4(bone.matrixWorld)
    }
    if (steel) blade = closest
    else if (closest < body) {
      part = bone.name
      body = closest
    }
  }
  return { blade: Math.sqrt(blade), body: Math.sqrt(body), part }
}
