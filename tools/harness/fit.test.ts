import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ankleY } from '../../src/fighters/kinematics.ts'
import { dressBody } from '../../src/fighters/wardrobe.ts'
import { dress, Tailor } from '../../src/fighters/tailor.ts'
import { MeshStandardMaterial } from 'three'

for (const kind of ['rider', 'guard', 'heavy', 'captain'] as const) {
  test(`${kind} keeps the knee clear and fits one body pass`, t => {
    const pattern = new Tailor()
    dressBody(pattern, kind)
    const { geometry, armIndices } = pattern.build()
    const material = new MeshStandardMaterial()
    const { mesh, joint } = dress(geometry, material)
    const { position, skinIndex, skinWeight } = geometry.attributes
    try {
      t.diagnostic(`${position.count} vertices, ${geometry.index!.count / 3} triangles`)
      assert.equal(armIndices.length, 0, 'Body geometry must stay out of the first-person view')
      assert.equal(geometry.groups.length, 0, 'Costume detail must share the fighter material')
      for (const [name, attr] of Object.entries(geometry.attributes)) {
        assert.ok(attr.array.every(Number.isFinite), `Non-finite ${name} on ${kind}`)
      }
      assert.ok(skinWeight.array.every((value, i) => value === Number(i % 4 === 0)),
        'Each rigid pattern piece must follow one joint')
      for (const side of ['L', 'R'] as const) {
        const thigh = mesh.skeleton.bones.indexOf(joint[`thigh${side}`])
        const foot = mesh.skeleton.bones.indexOf(joint[`foot${side}`])
        let sole = Infinity, knee = 0
        for (let i = 0; i < position.count; i++) {
          const bone = skinIndex.getX(i)
          if (bone === foot) sole = Math.min(sole, position.getY(i))
          if (bone === thigh && position.getY(i) < -0.30) {
            knee = Math.max(knee, Math.abs(position.getX(i)), -position.getZ(i))
          }
        }
        assert.ok(knee > 0 && knee < 0.128,
          `${side} lower thigh projects ${Math.round(knee * 1000)} mm. Taper the shell before the knee bends.`)
        assert.ok(Math.abs(sole + ankleY) < 1e-5, 'Heel and tread must land at the IK contact plane')
      }
    } finally {
      geometry.dispose()
      material.dispose()
      mesh.skeleton.dispose()
    }
  })
}
