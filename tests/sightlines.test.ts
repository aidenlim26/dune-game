import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import { Fighter } from '../src/combat/fighter.ts'
import { defaultSettings } from '../src/play/preferences.ts'
import { Sightlines } from '../src/play/sightlines.ts'

function scene() {
  const soldier = (id: number, x: number, z: number, kind: 'rider' | 'guard') =>
    new Fighter(id, kind, x, z, 0, 'veteran', () => {}, { rank: 0, hp: 100, force: 1 })
  const owner = soldier(0, 0, 0, 'rider')
  const player = { ...owner } // The rig receives an interpolated copy of the player.
  const ally = soldier(1, 0, -1.45, 'rider')
  const target = soldier(12, 0, -2.5, 'guard')
  const actors = [owner, ally, target]
  const prefs = { ...defaultSettings }
  const camera = new PerspectiveCamera(56, 16 / 9, .025, 550)
  const correction = new Sightlines()
  const base = new Vector3(0, 2.38, 1.82)
  const pitch = -.25
  const frame = (dt = 1 / 60, lock: Fighter | null = target, yaw = 0) => {
    camera.position.copy(base)
    camera.rotation.set(pitch, yaw, .01, 'YXZ')
    correction.apply(dt, camera, player, actors, lock, prefs)
    camera.updateMatrixWorld()
    return camera.position.y - base.y
  }
  return { camera, player, ally, actors, target, prefs, base, pitch, frame, correction }
}

test('a bystander between rider and defender clears the lock marker and crosshair without steering', () => {
  for (const lock of [false, true]) {
    const { camera, player, target, ally, base, frame, pitch } = scene()
    const gap = ally.z - target.z
    const markerRay = () => 1.49 + (camera.position.y - 1.49) * gap / (base.z - target.z)
    const crosshair = (z: number) => camera.position.y + Math.tan(camera.rotation.x) * (base.z - z)
    frame(0)
    assert.ok(markerRay() < 1.76 && crosshair(ally.z) < 1.76, 'the hood obscures both rays at rest')
    const aim = crosshair(base.z - 6)
    for (let i = 0; i < 60; i++) frame(1 / 60, lock ? target : null)
    assert.ok(markerRay() > 1.79 && crosshair(ally.z) > 1.76)
    assert.ok(Math.abs(crosshair(base.z - 6) - aim) < 1e-10)
    assert.ok(camera.rotation.x < pitch && camera.rotation.x > pitch - .1)
    assert.deepEqual([camera.position.x, camera.position.z, camera.rotation.y, camera.rotation.z,
      camera.fov, player.yaw, player.x, player.z], [0, base.z, 0, .01, 56, 0, 0, 0])
  }
})

test('the same sightline works at another bearing and respects a nearer unlocked defender', () => {
  const { camera, actors, target, ally, base, frame, correction } = scene()
  const yaw = 1.13
  ally.z = -1.75
  target.z = -2.7
  const first = frame(.1)
  assert.ok(first > 0)
  correction.reset()
  base.applyAxisAngle(new Vector3(0, 1, 0), yaw)
  const other = new Fighter(13, 'guard', 0, -.9, 0, 'veteran', () => {})
  actors.push(other)
  for (const a of [target, ally, other]) {
    a.x = a.z * Math.sin(yaw)
    a.z *= Math.cos(yaw)
  }
  assert.ok(Math.abs(frame(.1, target, yaw) - first) < 1e-10)
  assert.equal(camera.rotation.y, yaw)
  correction.reset()
  // The closer defender becomes the subject when the lock is released.
  assert.equal(frame(.1, null, yaw), 0)
})

test('an ally crossing a lowered wide lens stays clear at different frame rates, then framing returns', () => {
  for (const hz of [30, 60, 120, 165]) {
    const { camera, ally, prefs, base, frame, player } = scene()
    prefs.view = 'wide'
    player.action = 'burrow'
    base.set(0, 1.64, 3.4)
    ally.z = base.z
    const aim = base.y + 3.7 * Math.tan(-.25)
    let previous = 0
    for (let i = 0; i < 3 * hz; i++) {
      ally.x = -2 + 4 * i / hz
      const lift = frame(1 / hz)
      assert.ok(lift >= 0 && lift <= .55)
      assert.ok(Math.abs(camera.position.y + 3.7 * Math.tan(camera.rotation.x) - aim) < 1e-10)
      assert.ok(Math.abs(lift - previous) <= 2.51 / hz, 'bounded movement on entry and exit')
      const head = new Vector3(ally.x, 1.65, ally.z)
      assert.ok(camera.position.distanceTo(head) > .16 + camera.near, 'lens crossed a hood at ' + hz)
      previous = lift
    }
    assert.ok(camera.position.equals(base))
  }
})

test('clear lanes, fallen or submerged fighters, and the selected defender leave the default view alone', () => {
  const { ally, target, actors, frame } = scene()
  ally.x = .88
  assert.equal(frame(), 0)
  ally.x = 0
  ally.z = target.z - 1
  assert.equal(frame(), 0)
  ally.z = 1.1
  assert.equal(frame(), 0)
  ally.z = -1.45
  ally.action = 'burrow'
  ally.progress = .7
  assert.equal(frame(), 0)
  ally.action = 'dead'
  ally.hp = 0
  assert.equal(frame(), 0)
  actors.splice(1, 1)
  assert.equal(frame(), 0)
})

test('reset, first person, reduced motion and other modes never inherit an earlier lift', () => {
  const { frame, correction, prefs, player, camera, pitch } = scene()
  assert.ok(frame() > 0)
  correction.reset()
  assert.equal(frame(0), 0)
  assert.ok(frame() > 0)
  prefs.view = 'eyes'
  assert.equal(frame(), 0)
  prefs.view = 'chase'
  assert.ok(frame() > 0)
  prefs.shake = 0
  assert.equal(frame(), 0)
  prefs.shake = 65
  assert.ok(frame() > 0)
  player.rank = undefined
  assert.equal(frame(), 0)
  assert.equal(camera.rotation.x, pitch)
})
