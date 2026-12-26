import assert from 'node:assert/strict'
import test from 'node:test'
import { BoxGeometry, type BufferGeometry } from 'three'
import { arms } from '../src/fighters/arms.ts'
import { distantPattern } from '../src/fighters/crowd.ts'
import { drape } from '../src/fighters/drape.ts'
import { headgear } from '../src/fighters/headgear.ts'
import { cloth, Tailor } from '../src/fighters/tailor.ts'
import { dressBody } from '../src/fighters/wardrobe.ts'

// Compare the extremities of every part along axes and diagonals. A shared
// position buffer alone cannot prove that its silhouette is still drawn.
function checkExtents(geometry: BufferGeometry, used: Set<number>) {
  const { position, skinIndex } = geometry.attributes
  const directions = [-1, 0, 1]
  for (const x of directions) for (const y of directions) for (const z of directions) {
    const length = Math.hypot(x, y, z)
    if (!length) continue
    const near = new Float64Array(256).fill(-Infinity), far = near.slice()
    for (let i = 0; i < position.count; i++) {
      const bone = skinIndex.getX(i)
      const d = position.getX(i) * x + position.getY(i) * y + position.getZ(i) * z
      near[bone] = Math.max(near[bone], d)
      if (used.has(i)) far[bone] = Math.max(far[bone], d)
    }
    for (let j = 0; j < near.length; j++) {
      assert.ok(far[j] >= near[j] - .01 * length, `joint ${j} lost over 1 cm toward ${x},${y},${z}`)
    }
  }
}

for (const kind of ['guard', 'heavy', 'captain', 'rider'] as const) {
  test(`distant ${kind} keeps the original shader inputs and sealed weapon in one draw`, t => {
    const pattern = new Tailor()
    dressBody(pattern, kind)
    headgear(pattern, kind)
    arms(pattern, kind)
    drape(pattern, kind)
    const { geometry } = pattern.build()
    const original = geometry.index!.array.slice()
    const far = distantPattern(geometry)
    const faces = far.index!.array
    assert.deepEqual(geometry.index!.array, original, 'the close pattern was changed')
    assert.equal(far.groups.length, 0)
    for (const [name, data] of Object.entries(geometry.attributes)) {
      assert.equal(far.getAttribute(name), data, name + ' must share the original buffer')
    }
    const { position, finish } = geometry.attributes
    const vertices = new Set(faces)
    assert.ok(faces.length <= original.length * .55, 'reduce triangles by at least 45%')
    assert.ok(vertices.size <= position.count * .61, 'reduce vertex shader work too')
    assert.ok(faces.every(i => i < position.count))
    checkExtents(geometry, vertices)
    const weapon = (i: number) => finish.getW(i) < .05
    assert.deepEqual(faces.filter(weapon), original.filter(weapon), 'weapon facets and tip changed')
    t.diagnostic(`${original.length / 3} → ${faces.length / 3} triangles, ${position.count} → ${vertices.size} indexed vertices`)
  })
}

test('adjoining panels with different curvature keep the same seam and cover both faces', () => {
  const g = new Tailor()
  for (const side of [-1, 1]) {
    g.panel(cloth(0xbcac94), 8, 10, .1, .2, (u, v) => {
      const x = .1 * (side === -1 ? u - 1 : u)
      return { x, y: -.2 * v, z: side === -1 ? 0 : .35 * x * Math.sin(12 * v), light: 1 }
    })
  }
  const { geometry } = g.build()
  const index = distantPattern(geometry).index!.array
  const used = new Set(index)
  const areas = [0, 0]
  for (let row = 0; row <= 10; row++) {
    assert.equal(used.has(row * 9 + 8), used.has(99 + row * 9), 'T-junction at row ' + row)
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2]
    const panel = Math.floor(a / 99)
    assert.equal(Math.floor(b / 99), panel)
    assert.equal(Math.floor(c / 99), panel)
    const twiceArea = (b % 9 - a % 9) * (Math.floor(c / 9) - Math.floor(a / 9))
      - (c % 9 - a % 9) * (Math.floor(b / 9) - Math.floor(a / 9))
    assert.ok(twiceArea > 0, 'collapsed or reversed face')
    areas[panel] += twiceArea
  }
  assert.deepEqual(areas, [160, 160])
  assert.ok(index.length < geometry.index!.count)
})

test('unknown triangle layouts keep all their faces', () => {
  const g = new Tailor()
  g.panel(cloth(0xbcac94), 4, 4, .12, .16, (u, v) => ({ x: u * .12, y: -v * .16, z: 0, light: 1 }))
  const { geometry } = g.build()
  geometry.index!.setX(geometry.index!.count - 1, 5)
  assert.deepEqual(distantPattern(geometry).index!.array, geometry.index!.array)
  const box = new BoxGeometry()
  assert.deepEqual(distantPattern(box).index!.array, box.index!.array)
  const plain = box.toNonIndexed()
  assert.equal(distantPattern(plain).index, null)
})
