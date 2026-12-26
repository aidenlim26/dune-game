import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MeshStandardMaterial, Vector3 } from 'three'
import { distantPattern } from '../src/fighters/crowd.ts'
import { helmet } from '../src/fighters/helmets.ts'
import { markRank } from '../src/fighters/insignia.ts'
import { dress, Tailor } from '../src/fighters/tailor.ts'

// Triangle counts of the original three shared-pattern helmets.
const original = { guard: 2864, heavy: 4504, captain: 4028 }
for (const kind of ['guard', 'heavy', 'captain'] as const) {
  test(`${kind} helmet stays on the head, within budget, and carries its colours at both distances`, t => {
    const tailor = new Tailor()
    helmet(tailor, kind)
    const { geometry, armIndices } = tailor.build()
    const material = new MeshStandardMaterial()
    const rig = dress(geometry, material)
    t.after(() => { geometry.dispose(); material.dispose(); rig.mesh.skeleton.dispose() })
    assert.equal(armIndices.length, 0, 'helmet leaked into the first-person arms')
    assert.ok(geometry.index!.count / 3 <= original[kind] + 1500, 'too many helmet triangles for the front line')
    const { position, normal, color, skinIndex, skinWeight } = geometry.attributes
    const head = rig.mesh.skeleton.bones.indexOf(rig.joint.head)
    const n = new Vector3()
    for (let i = 0; i < position.count; i++) {
      assert.equal(skinIndex.getX(i), head)
      assert.equal(skinWeight.getX(i), 1)
      assert.ok(Math.abs(n.fromBufferAttribute(normal, i).length() - 1) < 1e-5, 'invalid helmet normal at ' + i)
    }
    const plain = color.array.slice()
    for (const rank of [1, 2] as const) {
      color.array.set(plain)
      markRank(rig, kind, rank)
      const distant = distantPattern(geometry)
      t.after(() => distant.dispose())
      assert.ok(distant.index!.count < geometry.index!.count, 'helmet detail never reduced')
      assert.equal(distant.attributes.color, color)
      let front = 0, rear = 0
      for (const i of new Set(distant.index!.array)) {
        if (color.getX(i) === plain[i * 3]) continue
        assert.ok(position.getY(i) >= 0.04, 'rank stripe bled below the crown')
        if (position.getZ(i) < 0) front++
        else rear++
      }
      assert.ok(front && rear, 'missing rank ' + rank + ' stripe on the distant helmet')
    }
  })
}
