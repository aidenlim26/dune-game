import assert from 'node:assert/strict'
import test from 'node:test'
import { DoubleSide, MeshStandardMaterial, Raycaster } from 'three'
import { dress, Tailor } from '../src/fighters/tailor.ts'
import { dressBody } from '../src/fighters/wardrobe.ts'
import type { Kind } from '../src/shared.ts'

// Compare only the body patterns to the previous release. Headgear, arms,
// weapons and moving cloth each have their own budgets.
const baseline: Record<Kind, number> = { rider: 19786, guard: 19650, heavy: 19970, captain: 20802 }

for (const kind of ['rider', 'guard', 'heavy', 'captain'] as const) {
  test(`${kind} stays within the body budget and covers the waist through a turn`, t => {
    const pattern = new Tailor()
    dressBody(pattern, kind)
    const { geometry } = pattern.build()
    const material = new MeshStandardMaterial({ side: DoubleSide })
    const { mesh, joint } = dress(geometry, material)
    t.after(() => {
      mesh.skeleton.dispose()
      geometry.dispose()
      material.dispose()
    })
    const cost = geometry.index!.count / 3 - baseline[kind]
    assert.ok(cost <= 1500, `${cost} additional triangles on ${kind}. Simplify the layered panels.`)

    // Position the chest at the same pivot as animateBody. Probe across the
    // actual skin above the buckle, where the belt and jacket move apart.
    joint.chest.position.y = 0.131
    const probe = new Raycaster()
    probe.ray.direction.set(0, 0, 1)
    for (const yaw of [0, -0.52, 0.52]) {
      joint.chest.rotation.set(-0.32 * Math.abs(yaw), yaw, 0.16 * yaw, 'YXZ')
      mesh.updateMatrixWorld(true)
      for (const x of [-0.062, 0, 0.062]) {
        for (const y of [0.134, 0.157, 0.18, 0.204]) {
          probe.ray.origin.set(x, y, -0.6)
          const hit = probe.intersectObject(mesh, false)[0]
          assert.ok(hit?.face && hit.point.z < -0.105,
            `Exposed waist at x=${x}, y=${y}, yaw=${yaw}. Overlap the jacket and belt liner.`)
          if (kind === 'rider' && yaw === 0) {
            assert.ok(geometry.attributes.finish.getX(hit.face.a) < 0.76,
              'The woven undersuit is showing between the pressure jacket and belt.')
          }
        }
      }
    }
  })
}
