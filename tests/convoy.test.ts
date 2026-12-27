import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { createMatch } from '../src/combat/index.ts'
import { createFighter } from '../src/fighters/index.ts'
import { createConvoy } from '../src/play/convoy.ts'
import { STEP } from '../src/shared.ts'

test('bound riders breathe and look up without sliding their knees or pulling through the ropes', t => {
  const rider = createFighter('rider', { ally: 1 })
  t.after(() => rider.dispose())
  const joint = (name: string) => rider.root.getObjectByName(name)!
  const high = new Vector3()
  let travel = 0
  for (let i = 0; i < 360; i++) {
    rider.kneel(STEP, i * STEP)
    rider.root.updateMatrixWorld()
    for (const side of ['L','R']) {
      const knee = joint('shin' + side)
      const heel = joint('foot' + side)
      const wrist = joint('hand' + side)
      assert.ok(Math.abs(knee.position.y - .091) < .001)
      assert.ok(Math.abs(knee.position.distanceTo(heel.position) - .442) < .001)
      assert.ok(Math.abs(wrist.position.y - .56) < .022)
      assert.ok(Math.abs(wrist.position.z + .395) < .012)
    }
    if (!i) high.copy(joint('head').position)
    travel = Math.max(travel, high.distanceTo(joint('head').position))
  }
  assert.ok(travel > .014)
})

test('the raid stage reuses its props, clears a completed route, and never leaks into a duel', t => {
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const assets = createConvoy(scene)
  t.after(() => assets.dispose())
  const match = createMatch('raid', 'veteran')
  const duel = createMatch('duel', 'recruit')
  assets.update(duel, STEP, camera)
  assert.equal(scene.children.length, 0)
  assets.update(match, STEP, camera)
  const root = scene.children.at(0)!
  const visible = () => {
    let count = 0
    root.traverseVisible(o => { if (o.name === 'rider') count++ })
    return count
  }
  assert.equal(visible(), 2)
  assert.ok(match.raid)
  const decided = { ...match.raid, phase: 'reinforcements', choice: 'relay' } as const
  assets.update({ ...match, step: match.step, raid: decided, waveTime: 1.5 }, STEP, camera)
  assert.equal(visible(), 0)
  assets.update(duel, STEP, camera)
  assert.equal(root.visible, false)
  assets.update(match, STEP, camera)
  assert.equal(visible(), 2)
  assert.deepEqual(scene.children, [root])
  assets.dispose()
  assert.equal(scene.children.length, 0)
})
