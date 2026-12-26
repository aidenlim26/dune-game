import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { Director } from '../src/play/director.ts'
import { createMatch } from '../src/combat/index.ts'

test('replay tracks the two participants on the first frame, including a charge across the arena', () => {
  const m = createMatch('duel', 'master')
  const camera = new PerspectiveCamera(54, 16 / 9, .025, 550)
  const focus = new Vector3()
  for (const gap of [1, 2.3, 4.7, 10]) {
    const d = new Director(0, 1, .6)
    m.actors[1].z = m.player.z - gap
    const depth = d.compose(camera, focus, m, 0)
    assert.ok(depth >= 2.9)
    assert.ok(focus.clone().project(camera).lengthSq() < 1)
    for (const a of m.actors) {
      const projected = new Vector3(a.x, 1.65, a.z).project(camera)
      assert.ok(Math.abs(projected.x) < .87 && Math.abs(projected.y) < .91)
    }
  }
})

test('the paused replay lens moves independently and keeps above the dunes', () => {
  const m = createMatch('battle', 'veteran')
  const camera = new PerspectiveCamera(54, 16 / 9)
  const focus = new Vector3()
  const d = new Director(1, 0, 0)
  const before = JSON.stringify(m.actors)
  d.compose(camera, focus, m, .1)
  const x = camera.position.x
  d.orbit(975, -500)
  d.zoom(1000)
  d.orbit(NaN, Infinity)
  d.compose(camera, focus, m, 0)
  assert.notEqual(x, camera.position.x)
  assert.ok(camera.position.y >= .169)
  assert.equal(JSON.stringify(m.actors), before)
})
