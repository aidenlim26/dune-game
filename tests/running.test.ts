import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferGeometry, InstancedBufferGeometry, Mesh, MeshStandardMaterial, Scene, Vector3 } from 'three'
import { Fighter } from '../src/combat/fighter.ts'
import { joint } from '../src/battlefield/figure.ts'
import { Choreography } from '../src/fighters/choreography.ts'
import { animateBody, Locomotion } from '../src/fighters/kinematics.ts'
import { cyclesPerSecond } from '../src/fighters/rhythm.ts'
import { dress } from '../src/fighters/tailor.ts'
import { createColumn } from '../src/play/column.ts'
import { STEP } from '../src/shared.ts'

test('measured running cadence, stance time and knee recovery scale with pace', () => {
  let lastKnee = 0, lastSupport = 1
  for (const [speed, cadence] of [[2.5, 161], [3.5, 170], [4.5, 183], [7.15, 227]]) {
    const actor = new Fighter(0, 'rider', 0, 0, 0, 'veteran', () => {})
    actor.sprinting = speed > 5
    actor.vz = -speed
    const gait = new Locomotion(), motion = new Choreography('rider')
    const rig = dress(new BufferGeometry(), new MeshStandardMaterial())
    const j = rig.joint
    let support = 0, knee = 0, opposed = 0, low = 2, high = 0
    for (let n = 0; n < 600; n++) {
      actor.z -= speed * STEP
      gait.advance(actor, STEP)
      const p = motion.update(actor, STEP, n * STEP, gait.gait, gait.move, gait.run)
      animateBody(rig, p, gait, actor)
      if (n < 120) continue
      const thigh = j.shinR.position.clone().sub(j.thighR.position)
      const shin = j.footR.position.clone().sub(j.shinR.position)
      knee = Math.max(knee, thigh.angleTo(shin) * 180 / Math.PI)
      low = Math.min(low, j.hips.position.y)
      high = Math.max(high, j.hips.position.y)
      const toe = new Vector3(0, -.089, -.221).applyQuaternion(j.footR.quaternion).add(j.footR.position)
      if (toe.y < .001) support++
      if ((j.handR.position.z - j.handL.position.z) * (j.footR.position.z - j.footL.position.z) < 0) opposed++
      assert.ok(Math.abs(j.lowerL.position.x) < .36, 'elbow swung out past the line of travel')
      assert.ok(p.torso.x < 19 && p.torso.x > 8, 'lost balanced forward lean')
    }
    const label = speed + ' m/s'
    assert.ok(Math.abs(120 * cyclesPerSecond(gait.speed, gait.run) - cadence) < 3, label + ' cadence')
    assert.ok(knee > lastKnee && knee > 85 && knee < 140, label + ' knee flexion ' + knee)
    assert.ok(support / 480 < lastSupport && support / 480 > .23 && support / 480 < .45, label + ' contact')
    assert.ok(high - low > .07 && high - low < .105, label + ' pelvis travel')
    assert.ok(opposed > 480 * .68, label + ' arms and legs moved together')
    lastKnee = knee
    lastSupport = support / 480
  }
})

test('one batch holds a hundred soldiers, mounted feet, levelled blades and falls', () => {
  const scene = new Scene(), column = createColumn(scene)
  const soldiers = Array.from({ length: 100 }, (_, i) => {
    const a = new Fighter(i, i < 50 ? 'rider' : 'guard', i, 0, 0, 'veteran', () => {}, { rank: 1, hp: 100, force: 1 })
    a.drill = 1
    a.level = i > 50 ? 1 : 0
    a.vz = i < 50 ? -7.15 : -1.7
    return a
  })
  Object.assign(soldiers[99], { action: 'dead', hp: 0, elapsed: 1 })
  const frame = (time: number) => {
    column.begin(time)
    for (const a of soldiers) column.add(a, a.id < 5 ? 3 : 0, a.id < 5)
    column.flush()
  }
  frame(0)
  const mesh = scene.children[0]
  assert.ok(mesh instanceof Mesh && mesh.geometry instanceof InstancedBufferGeometry)
  assert.equal(scene.children.length, 1)
  assert.equal(mesh.geometry.instanceCount, 100)
  const poses: Float32Array = mesh.material.uniforms.poses.value.image.data
  const value = (id: number, part: number, k: number) => poses[12 * (id * joint.count + part) + k]
  const boot = value(0, joint.right + 2, 7)
  const knee = value(7, joint.right, 7)
  for (let n = 1; n <= 15; n++) frame(n / 60)
  assert.ok(poses.every(Number.isFinite))
  assert.equal(mesh.geometry.attributes.anchor.getY(0), 3)
  assert.equal(value(0, joint.right + 2, 7), boot)
  assert.notEqual(value(7, joint.right, 7), knee)
  assert.ok(value(50, joint.blade, 5) > .55 && value(51, joint.blade, 9) < -.55)
  assert.ok(value(99, joint.head, 7) < .32)
  column.begin(1)
  column.flush()
  assert.equal(mesh.visible, false)
  column.dispose()
  column.dispose()
  assert.equal(scene.children.length, 0)
})
