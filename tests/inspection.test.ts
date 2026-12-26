import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { Inspection } from '../src/play/inspection.ts'
import { CameraRig } from '../src/play/camera.ts'
import { defaultSettings } from '../src/play/preferences.ts'

test('portrait dragging and wheel zoom reach the same orientation at 30, 60 or 165 Hz', () => {
  const poses = [30, 60, 165].map(rate => {
    const state = new Inspection()
    state.turnBy(Math.PI * .75, -1.4)
    state.magnify(12)
    for (let f = 0; f < rate; f++) state.advance(1 / rate)
    assert.ok(Math.abs(state.turn - Math.PI * .75) < .001)
    assert.ok(state.zoom <= 1 && state.zoom > .999)
    assert.ok(state.lift >= -.85 && state.lift < -.5)
    return [state.turn, state.zoom, state.lift]
  })
  for (const state of poses) for (const [i, x] of state.entries()) assert.ok(Math.abs(x - poses[0][i]) < 1e-6)
})

test('portrait gestures cannot enter gameplay yaw or keep the close lens after reset', () => {
  const state = new Inspection()
  const rig = new CameraRig({ ...defaultSettings })
  const original = rig.portrait(1, true)
  const pitch = rig.pitch
  state.turnBy(.6, .45)
  state.turnBy(NaN, NaN)
  state.magnify(2)
  state.magnify(Infinity)
  state.advance(.5)
  const close = rig.portrait(1, true, state)
  assert.ok(close < original * .65 && close > .9)
  assert.ok(rig.camera.matrixWorld.elements.every(Number.isFinite))
  assert.equal(rig.yaw, 0)
  assert.equal(rig.pitch, pitch)
  state.reset()
  state.advance(.01)
  assert.deepEqual([state.turn, state.lift, state.zoom], [0, 0, 0])
  assert.equal(rig.portrait(1, true, state), original)
})

test('leaning or lowering the sword keeps the helmet framed throughout a full turn', () => {
  const state = new Inspection()
  state.magnify(1)
  state.advance(1)
  const rig = new CameraRig({ ...defaultSettings })
  for (const army of [true, false]) for (let n = 0; n < 24; n++) {
    const a = n * Math.PI / 12
    const head = new Vector3(.27 * Math.sin(a), 1.48 + .11 * Math.cos(a), 5 + .27 * Math.cos(a))
    rig.portrait(n, army, state, head)
    const p = head.clone().project(rig.camera)
    assert.ok(p.x > .37 && p.x < .53 && p.y > .06 && p.y < .35,
      'out of frame at step ' + n + ' (' + p.x + ', ' + p.y + ')')
  }
})
