import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { createMatch } from '../src/combat/index.ts'
import { CameraRig } from '../src/play/camera.ts'
import { defaultSettings } from '../src/play/preferences.ts'

function scene() {
  const prefs = { ...defaultSettings }
  const rig = new CameraRig(prefs)
  const match = createMatch('battle', 'recruit', 3)
  const player = match.player
  rig.reset()
  const frames = (n = 1) => { for (let i = 0; i < n; i++) rig.update(1 / 60, match) }
  const project = (y: number, dz = 0) => {
    const ndc = new Vector3(player.x, y, player.z - dz).project(rig.camera)
    return { x: (1 + ndc.x) / 2, y: (1 - ndc.y) / 2 }
  }
  return { rig, prefs, match, player, frames, project }
}

test('default view centers the player, keeping an approaching blade visible above the hood', () => {
  const { rig, match, player, frames, project } = scene()
  for (const aspect of [4 / 3, 16 / 9, 21 / 9]) {
    rig.camera.aspect = aspect
    rig.camera.updateProjectionMatrix()
    for (const d of [4, 2, 1.15]) {
      match.actors[1].x = player.x
      match.actors[1].z = player.z - d
      frames(90)
      const hood = project(1.80)
      const helm = project(1.78, d)
      assert.ok(Math.abs(hood.x - 0.5) < 0.005, 'horizontal offset ' + hood.x)
      assert.ok(hood.y >= 0.50 && hood.y <= 0.60, 'hood height ' + hood.y)
      assert.ok(helm.y > 0.22 && helm.y < hood.y - 0.115, 'opponent height ' + helm.y)
      assert.ok(rig.camera.position.y > 2.1)
    }
  }
})

test('mouse aim is immediate, with finite orbit and ground clearance at pitch limits', () => {
  const { rig, match, frames } = scene()
  rig.move(180, 0)
  assert.ok(rig.aim(match) < -.3)
  const initial = rig.yaw
  rig.move(NaN, 1)
  rig.move(Infinity, -1)
  assert.equal(rig.yaw, initial)
  for (const dy of [3000, -3000, 0]) {
    rig.move(0, dy)
    frames()
    assert.ok(rig.camera.position.y >= .18)
    assert.ok(rig.camera.matrixWorld.elements.every(Number.isFinite))
  }
})

test('Tab remembers its target preference through a wave gap and can still be cancelled', () => {
  const { rig, match } = scene()
  assert.ok(rig.toggleLock(match))
  const enemy = match.actors[1]
  enemy.hp = 0
  match.waveTime = -1
  rig.aim(match)
  assert.equal(rig.target(match), null)
  assert.ok(rig.locked)
  match.waveTime = .01
  match.actors.push({ ...enemy, hp: 10, id: 45 })
  rig.aim(match)
  assert.equal(rig.target(match)?.id, 45)
  assert.equal(rig.toggleLock(match), false)
  rig.reset()
  assert.equal(rig.locked, false)
})

test('free look orbits without steering movement, then eases out without a snap', () => {
  const { rig, match, frames } = scene()
  rig.move(15, 0)
  const aim = rig.aim(match)
  rig.orbit(true)
  rig.move(-420, 50)
  frames(5)
  const view = rig.yaw
  assert.ok(view - aim > .75)
  assert.equal(rig.aim(match), aim)
  rig.orbit(false)
  frames()
  assert.ok(rig.yaw < view && rig.yaw - aim > .4)
  frames(55)
  assert.ok(Math.abs(rig.yaw - aim) < .00001)
  rig.orbit(true)
  rig.move(-250, -70)
  rig.reset()
  assert.equal(rig.yaw, 0)
})

test('alternate view pulls back from the same axis and eye view has no chase lag', () => {
  const { rig, player, prefs, frames, project } = scene()
  frames(35)
  const z = rig.camera.position.z
  prefs.view = 'wide'
  frames(45)
  assert.ok(rig.camera.position.z - z > .84)
  assert.ok(Math.abs(project(1.8).x - 0.5) < .001 && project(1.8).y < .38)
  prefs.view = 'eyes'
  frames()
  assert.ok(rig.camera.position.z < player.z)
  assert.ok(rig.camera.fov >= 65)
  rig.orbit(true)
  rig.move(125, 0)
  assert.ok(rig.yaw < -.2)
})

test('feedback can be disabled entirely, and never changes melee aim', () => {
  const { rig, player, prefs, match, frames } = scene()
  prefs.shake = 0
  frames(70)
  const yaw = rig.aim(match)
  const cam = rig.camera.position.clone()
  rig.onEvent({ type: 'hit', source: 1, target: 0, attack: 'heavy', x: 0, z: 0, yaw: 0 }, player.id)
  player.vx = 4.5
  frames()
  assert.equal(rig.aim(match), yaw)
  assert.ok(rig.camera.position.distanceTo(cam) < .00001)
  assert.equal(rig.camera.rotation.z, 0)
})

test('blade follow-through moves the lens along the aiming line without steering it', () => {
  for (const view of ['chase','wide','eyes'] as const) {
    const { rig, player, match, prefs, frames } = scene()
    prefs.view = view
    prefs.shake = 100
    rig.reset()
    frames(70)
    const home = rig.camera.position.clone()
    const axis = rig.camera.getWorldDirection(new Vector3())
    const yaw = rig.aim(match)
    Object.assign(player, { action: 'attack', phase: 'windup', phaseT: 1, attack: 'cut' })
    frames(4)
    const first = rig.camera.position.clone().sub(home)
    assert.ok(first.dot(axis) < -.002, 'weight travels back while the cut loads in ' + view)
    Object.assign(player, { phase: 'active', phaseT: .74 })
    frames(4)
    const release = rig.camera.position.clone().sub(home)
    assert.ok(release.dot(axis) > .004 && release.length() < .09)
    assert.ok(release.cross(axis).length() < 1e-6)
    assert.ok(rig.camera.getWorldDirection(new Vector3()).distanceTo(axis) < 1e-6)
    assert.equal(rig.aim(match), yaw)
    const cut = rig.camera.rotation.z
    assert.ok(Math.abs(cut) > .001 && Math.abs(cut) < .018)
    Object.assign(player, { attack: 'reverse' })
    frames(5)
    assert.ok(rig.camera.rotation.z * cut < 0, 'a reverse swing banks in the other direction')
    Object.assign(player, { action: 'stagger', phase: 'none', attack: null })
    frames(20)
    assert.ok(rig.camera.position.distanceTo(home) < .00001)
    assert.ok(Math.abs(rig.camera.rotation.z) < .00001)
  }
})

test('camera motion never accumulates on repeated cuts, disappears at zero motion and resets for a new round', () => {
  for (const rate of [30, 60, 120, 165]) {
    const { rig, player, match, prefs, frames } = scene()
    prefs.shake = 100
    frames(70)
    const atRest = rig.camera.position.clone()
    Object.assign(player, { action: 'attack', attack: 'sweep', phase: 'active' })
    for (let frame = 0; frame < rate * 2; frame++) {
      player.phaseT = (frame * 4 / rate) % 1
      rig.update(1 / rate, match)
      assert.ok(Math.abs(rig.camera.rotation.z) < .018)
      assert.ok(rig.camera.position.distanceTo(atRest) < .09)
    }
    assert.ok(Math.abs(rig.camera.rotation.z) > .002)
    prefs.shake = 0
    frames()
    assert.equal(rig.camera.rotation.z, 0)
    assert.ok(rig.camera.position.distanceTo(atRest) < .00001)
    prefs.shake = 100
    Object.assign(player, { attack: null, action: 'idle', phase: 'none' })
    rig.reset()
    frames()
    assert.equal(rig.camera.rotation.z, 0)
  }
})
