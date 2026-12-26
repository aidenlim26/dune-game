import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Group, Object3D, Vector3 } from 'three'
import { bake } from './bake.ts'
import { record } from './timeline.ts'

test('reverse seeks restore animated children, held visibility, and first-person transforms', () => {
  const root = new Group(), viewModel = new Group()
  const bladeBase = new Object3D(), bladeTip = new Object3D()
  root.add(bladeBase)
  bladeBase.add(bladeTip)
  const take = record('rider', 'emerge', 'right')
  let calls = 0
  const baked = bake({
    root, viewModel, bladeBase, bladeTip,
    update(actor, dt) {
      calls++
      bladeBase.rotation.y += dt * 7
      bladeTip.position.z = -1
      viewModel.scale.x = actor.progress
      viewModel.visible = actor.action !== 'burrow'
    },
  }, take)
  for (const i of [take.focus, 0, 7, take.frames.length - 1, take.focus]) {
    baked.show(i)
    assert.ok(bladeTip.getWorldPosition(new Vector3()).distanceTo(baked.tips[i]) < 0.00001)
    assert.equal(viewModel.visible, take.frames[i].action !== 'burrow')
    assert.ok(Math.abs(viewModel.scale.x - take.frames[i].progress) < 0.00001)
  }
  assert.equal(calls, take.frames.length)
  assert.throws(() => baked.show(take.frames.length), RangeError)
})
