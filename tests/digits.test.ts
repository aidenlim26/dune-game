import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferGeometry, MeshStandardMaterial, Vector3 } from 'three'
import { Fighter } from '../src/combat/fighter.ts'
import { ROLL_TIME } from '../src/combat/moves.ts'
import { Choreography, Pose } from '../src/fighters/choreography.ts'
import { articulate, digits, fingers } from '../src/fighters/digits.ts'
import { createFighter } from '../src/fighters/index.ts'
import { dress } from '../src/fighters/tailor.ts'
import { STEP, type Actor } from '../src/shared.ts'

const rider = () => new Fighter(0, 'rider', 0, 0, 0, 'veteran', () => {})

function hand() {
  const rig = dress(new BufferGeometry(), new MeshStandardMaterial())
  const j = rig.joint
  function sample(state: Partial<Actor>) {
    const actor = Object.assign(rider(), state)
    const pose = new Choreography('rider').update(actor, STEP, 0, 0, 0, 0)
    articulate(rig, pose, 0, 0)
  }
  // Last point of each leather strip, measured in palm space.
  const pads = () => fingers.map(({ end, spread, length }) =>
    j[end].localToWorld(new Vector3(0.47 * spread, -0.025, -0.537 * length)))
  return { rig, j, sample, pads }
}

test('the little finger closes first, with the tips leading their knuckles', () => {
  const { rig, j } = hand()
  function fold(tuck: number) {
    const p = new Pose()
    p.neutral = 1 - tuck
    p.tuck = tuck
    articulate(rig, p, 0, 0)
    return digits.map(name => j[name].rotation.x)
  }
  const start = fold(0), half = fold(0.5), end = fold(1)
  const progress = half.map((v, i) => (v - start[i]) / (end[i] - start[i]))
  for (const { name, end, i } of fingers) {
    if (i) assert.ok(progress[i] > progress[i - 1] + 0.04, name + ' closes too late')
    assert.ok(progress[digits.indexOf(end)] > progress[i] + 0.03, end + ' moves with its knuckle')
  }
})

test('the running hand tightens on the backswing and leaves the wrist and weapon alone', () => {
  const { rig, j } = hand()
  const p = new Pose()
  p.neutral = 1
  const fixed = [j.handL, j.wristL, j.handR, j.weapon]
  const before = fixed.map(b => b.quaternion.toArray())
  p.check.z = -0.6
  articulate(rig, p, 0, 1)
  const forward = j.middleTipL.rotation.x
  p.check.z = -0.2
  articulate(rig, p, 0, 1)
  assert.ok(j.middleTipL.rotation.x < forward - 0.1)
  assert.deepEqual(fixed.map(b => b.quaternion.toArray()), before)
})

test('a draw braces the index, a reverse draw cups the hand then clears it', () => {
  const { j, sample } = hand()
  const draw = { action: 'attack', phase: 'windup', phaseT: 0.85 } as const
  sample({})
  const rest = j.indexL.rotation.x
  sample({ ...draw, attack: 'cut' })
  assert.ok(j.indexL.rotation.x > rest + 0.08)
  const little = j.littleL.rotation.x, thumb = j.thumbL.quaternion.clone()
  sample({ ...draw, attack: 'reverse' })
  const cupped = j.littleL.rotation.x
  assert.ok(cupped < little - 0.28 && cupped < j.indexL.rotation.x - 0.25)
  assert.ok(thumb.angleTo(j.thumbL.quaternion) > 0.2)
  sample({ ...draw, attack: 'reverse', phase: 'active', phaseT: 1 })
  assert.ok(j.littleL.rotation.x > cupped + 0.25)
})

test('a crossing tightens the guard in both views and releases without residual curl', () => {
  const a = rider(), model = createFighter('rider')
  const body = model.root, view = model.viewModel!
  const bone = (name: string) => body.getObjectByName(name)!
  function pose() {
    model.update(a, STEP, 0.3)
    for (const name of digits) {
      assert.deepEqual(bone(name).quaternion.toArray(), view.getObjectByName(name)!.quaternion.toArray())
    }
    return bone('thumbL').quaternion.clone()
  }
  try {
    a.guard(true)
    a.elapsed = 0.12
    const raised = pose(), hook = bone('ringTipL').rotation.x
    assert.ok(bone('indexL').rotation.x > bone('littleL').rotation.x + 0.12)
    a.guardIntercept = { x: 0, y: 1.4, z: -0.55, attack: 'cut', timeToImpact: 0 }
    const caught = pose()
    assert.ok(raised.angleTo(caught) > 0.18 && bone('ringTipL').rotation.x < hook - 0.2)
    assert.deepEqual(pose().toArray(), caught.toArray())
    a.guardIntercept = undefined
    assert.deepEqual(pose().toArray(), raised.toArray())
  } finally { model.dispose() }
})

test('the tucked hand opens into a low, spread landing without crossed fingers', () => {
  const { rig, j, pads } = hand()
  const a = rider(), motion = new Choreography('rider')
  a.roll(0)
  const ticks = Math.ceil(ROLL_TIME / STEP)
  for (let tick = 0; tick < ticks; tick++) {
    const t = tick * STEP
    const p = motion.update(a, STEP, t, 0, 0, 0)
    articulate(rig, p, t, 0)
    const tips = pads()
    const thumb = j.thumbL.localToWorld(new Vector3(0.04, -0.03, -0.062))
    assert.ok(thumb.distanceTo(tips[0]) > 0.022, 'thumb crossed the index at ' + tick)
    for (let i = 1; i < tips.length; i++) {
      assert.ok(tips[i - 1].x - tips[i].x > 0.02, 'overlap at ' + tick)
    }
    if (tick === Math.round(0.5 * ticks)) {
      assert.ok(tips.every(p => p.z > -0.09), 'exposed fingers in tuck')
      assert.ok(thumb.x > tips[0].x && thumb.distanceTo(tips[0]) < 0.036, 'thumb leaves the index')
    }
    if (tick === Math.round(0.85 * ticks)) {
      assert.ok(tips.every(p => p.y < -0.01 && p.y > -0.02), 'pads miss the palm plane')
      assert.ok(tips[0].x - tips[3].x > 0.1)
    }
    a.begin(STEP, false, true)
  }
})
