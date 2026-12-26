import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { Vector3 } from 'three'
import { BLADE, BLADE_ROOT } from '../../src/combat/path.ts'
import { Tailor } from '../../src/fighters/tailor.ts'
import { bladeEnd, bladeStart, weapon } from '../../src/fighters/weapon.ts'

for (const kind of ['rider', 'guard', 'heavy', 'captain'] as const) {
  test(`${kind} has a sealed blade with a single point on the trail locator`, () => {
    const design = new Tailor()
    weapon(design, kind)
    const { geometry, armIndices } = design.build()
    const position = geometry.getAttribute('position')
    const index = geometry.getIndex()!
    const tip = new Vector3(...bladeEnd(kind))
    const { length, point: offset, bend } = BLADE[kind]
    assert.deepEqual(bladeStart, [0, BLADE_ROOT, 0])
    assert.deepEqual(tip.toArray(), [0, length, offset])
    const point = (i: number) => new Vector3().fromBufferAttribute(position, i)
    assert.equal(armIndices.length, index.count, 'first-person mesh is missing weapon faces')
    geometry.computeBoundingBox()
    assert.ok(Math.abs(geometry.boundingBox!.max.y - tip.y) < 1e-6)
    const measured = Math.round(geometry.boundingBox!.getSize(new Vector3()).y * 1000)
    const displayed = { rider: 482, guard: 789, heavy: 837, captain: 949 }
    assert.equal(measured, displayed[kind], 'check the real pommel and refresh the Armory length in millimeters')
    if (kind === 'rider') {
      const overall = geometry.boundingBox!.getSize(new Vector3()).y
      assert.ok(Math.abs(overall - .48) < .004, 'measure the complete knife from pommel to tip, not just the edge')
    }
    // Ignore the fittings. Match actual positions across hard normals, UV seams
    // and changes in finish. Each edge needs two faces wound in opposite directions.
    const edges = new Map<string, number>()
    const exposed = bladeStart[1] + 0.06
    const sections = new Map<number, Set<number>>()
    for (let i = 0; i < position.count; i++) {
      const { x, y, z } = point(i)
      if (y < exposed || Math.abs(y - length) < 1e-6 || x !== 0) continue
      if (!sections.has(y)) sections.set(y, new Set())
      sections.get(y)!.add(z)
    }
    assert.ok(sections.size > 0)
    for (const [y, section] of sections) {
      assert.equal(section.size, 2, `expected two cutting edges at y=${y}`)
      const v = (y - BLADE_ROOT) / (length - BLADE_ROOT)
      const centre = offset * v ** 3 - bend * Math.sin(v * Math.PI)
      const [back, front] = [...section]
      assert.ok(Math.abs((back + front) / 2 - centre) < 1e-6, `off the combat curve at y=${y}`)
    }
    for (let i = 0; i < index.count; i += 3) {
      const p = [0, 1, 2].map(j => point(index.getX(i + j)))
      if (p.every(v => v.y < exposed)) continue
      const normal = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0]))
      assert.ok(normal.x * (p[0].x + p[1].x + p[2].x) > 0, `folded facet in triangle ${i / 3}`)
      const keys = p.map(v => v.toArray().join(','))
      for (let j = 0; j < 3; j++) {
        const next = (j + 1) % 3
        if (Math.max(p[j].y, p[next].y) < exposed) continue
        if (Math.abs(p[j].y - tip.y) < 1e-6) assert.ok(p[j].distanceTo(tip) < 1e-6)
        const key = keys[j] + '/' + keys[next]
        assert.notEqual(keys[j], keys[next], `collapsed triangle at ${keys[j]}`)
        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
    }
    assert.ok(edges.size > 0)
    for (const [key, count] of edges) {
      assert.equal(count, 1, `overlapping faces or flipped winding at ${key}`)
      assert.ok(edges.has(key.split('/').reverse().join('/')), `open edge at ${key}`)
    }
  })
}

test('the four cutting edges have a distinct profile and stay slim against the fist', () => {
  for (const kind of ['rider','guard','heavy','captain'] as const) {
    const pattern = new Tailor()
    weapon(pattern,kind)
    const {geometry} = pattern.build()
    const {position} = geometry.attributes
    const widths = new Map<number, number[]>()
    for (let i=0;i<position.count;i++) {
      const y = position.getY(i)
      if (y < .16 || position.getX(i) !== 0) continue
      if (!widths.has(y)) widths.set(y,[])
      widths.get(y)!.push(position.getZ(i))
    }
    const section = [...widths.values()].map(points => Math.max(...points) - Math.min(...points))
    const limit = { rider: .056, guard: .043, captain: .042, heavy: .048 }[kind]
    const peak = Math.max(...section)
    assert.ok(peak < limit && peak > limit*.7, kind + ' edge is ' + (1000*peak).toFixed(1) + ' mm across')
    if (kind === 'heavy') assert.ok(geometry.getAttribute('pattern').array.some(n => n === 4),
      'missing milled face on the dark blade')
    geometry.dispose()
  }
})
