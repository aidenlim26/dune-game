import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BufferGeometry, MeshStandardMaterial, Vector3 } from 'three'
import { DrapeMotion } from '../../src/fighters/drape.ts'
import { lengths } from '../../src/fighters/mantle.ts'
import { dress, type Rig } from '../../src/fighters/tailor.ts'
import { STEP } from '../../src/shared.ts'

function cloth() {
  const rig = dress(new BufferGeometry(), new MeshStandardMaterial())
  rig.joint.chest.position.y = 1.02
  rig.joint.hips.position.y = 0.89
  const fabric = new DrapeMotion()
  fabric.update(rig, 0, 0, 0, 0, 0, 0)
  return { rig, fabric }
}

// Skinning uses positions measured from the collar, even on the last bone.
function tip(rig: Rig, chain: keyof typeof lengths) {
  const bone = rig.joint[chain === 'cloth' ? 'cloth5' : 'tail5']
  return new Vector3(0, -lengths[chain], 0).applyQuaternion(bone.quaternion).add(bone.position)
}

test('a sprint lifts the hem in stages and the hem carries on briefly after braking', () => {
  const { rig, fabric } = cloth()
  const resting = tip(rig, 'cloth')
  const reach: number[] = []
  for (let i = 1; i <= 240; i++) {
    fabric.update(rig, i * STEP, STEP, i <= 10 ? 7.15 : 0, 0, 0, 0)
    reach.push(tip(rig, 'cloth').z - resting.z)
  }
  assert.ok(reach[9] > 0.075 && reach[9] < 0.3, 'no lift or instantaneous full extension')
  assert.ok(reach[12] > reach[9] + 0.012, 'hem loses its momentum the instant the rider stops')
  assert.ok(Math.max(...reach.slice(120).map(Math.abs)) < 0.06, 'mantle keeps flapping after settling')
})

test('the lower wrap trails a torso-only strike and catches up during recovery', () => {
  for (const sign of [-1, 1]) {
    const { rig, fabric } = cloth()
    const { chest, tail5 } = rig.joint
    const yaw = () => {
      const edge = new Vector3(1, 0, 0).applyQuaternion(tail5.quaternion)
      return sign * Math.atan2(-edge.z, edge.x)
    }
    for (let i = 1; i <= 16; i++) {
      chest.rotation.set(-0.27, sign * i * 0.1, 0, 'YXZ')
      fabric.update(rig, i * STEP, STEP, 0, 0, 0, 0)
    }
    const trailing = yaw()
    for (let i = 17; i <= 70; i++) fabric.update(rig, i * STEP, STEP, 0, 0, 0, 0)
    assert.ok(yaw() > trailing + 0.2, 'free wrap stuck to the shoulder turn')
  }
})

test('hit-stop holds both layers and the turn across ±π agrees at 30, 60 and 120 Hz', () => {
  function simulate(stride: number, freeze: boolean) {
    const { rig, fabric } = cloth()
    const arc: Vector3[] = []
    for (let i = stride; i <= 144; i += stride) {
      const running = i <= 36
      const angle = Math.min(i, 36) * STEP * 11
      const heading = stride === 1 ? angle : Math.atan2(Math.sin(angle), Math.cos(angle))
      rig.joint.chest.rotation.set(-0.26, heading, 0.05, 'YXZ')
      fabric.update(rig, i * STEP, stride * STEP, running ? 7.15 : 0, running ? -3 : 0, running ? 5 : 0, 0)
      if (freeze && i === 36) {
        const before = [tip(rig, 'cloth'), tip(rig, 'tail')]
        for (let j = 0; j < 30; j++) fabric.update(rig, i * STEP, 0, 0, 0, 0, 0)
        assert.deepEqual([tip(rig, 'cloth'), tip(rig, 'tail')], before)
      }
      if (i % 4 === 0) arc.push(tip(rig, 'cloth'), tip(rig, 'tail'))
    }
    return arc
  }
  const reference = simulate(1, false)
  assert.deepEqual(simulate(1, true), reference)
  for (const stride of [2, 4]) {
    simulate(stride, false).forEach((p, i) => {
      assert.ok(p.distanceTo(reference[i]) < 0.003, 'hem diverged by over 3 mm at sample ' + i)
    })
  }
})
