import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Group, Object3D, Vector3 } from 'three'
import { BLADE, BLADE_ROOT } from '../../src/combat/path.ts'
import { createFighter } from '../../src/fighters/index.ts'
import { bake } from './bake.ts'
import { kinds, record, strikes } from './timeline.ts'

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

test('the real blade follows each sampled release through grip reversals and a held backcut', () => {
  for (const kind of kinds) for (const id of ['flurry', 'charge', 'reverse'] as const) {
    const take = record(kind, id)
    const model = createFighter(kind)
    try {
      const motion = bake(model, take)
      const blade = BLADE[kind]
      const length = Math.hypot(blade.length - BLADE_ROOT, blade.point)
      for (const s of strikes(take).reverse()) {
        const label = kind + ' ' + id + ' ' + s.attack
        assert.equal(motion.measure(s.active - 1).gap, null)
        assert.equal(motion.measure(s.recover).gap, null)
        for (let i = s.active; i < s.recover; i++) {
          const { gap } = motion.measure(i)
          const tip = motion.tips[i], guard = motion.bases[i]
          assert.ok(Math.abs(tip.distanceTo(guard) - length) < 1e-5, label + ' length F' + i)
          // The curved point and the rig's wrist extension limit both contribute.
          assert.ok(gap !== null && gap < 0.08, label + ' tip gap ' + gap + ' m at F' + i)
        }
        motion.show(s.contact)
        const point = model.bladeTip.getWorldPosition(new Vector3())
        assert.ok(point.distanceTo(motion.tips[s.contact]) < 1e-5, label + ' restored cue')
        const actor = take.frames[s.contact], ray = take.rays[s.contact]!
        const gap = Math.hypot(point.x - (actor.x + ray.x), point.z - (actor.z + ray.z))
        assert.ok(gap < 0.06, label + ' cue gap ' + gap + ' m')
        assert.ok(Math.abs(motion.measure(s.contact).gap! - gap) < 1e-5, label + ' displayed gap')
        if (s.attack === 'reverse') assert.ok(point.y < motion.bases[s.contact].y - 0.25, label)
        if (s.attack === 'collar') assert.ok(point.y > 1.4, label)
        if (s.attack === 'sweep') assert.ok(point.y < 1.2, label)
      }
    } finally {
      model.dispose()
    }
  }
})
