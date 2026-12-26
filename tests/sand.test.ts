import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createMatch } from '../src/combat/index.ts'
import { createFighter } from '../src/fighters/index.ts'
import { createSand } from '../src/sand/index.ts'
import { STEP } from '../src/shared.ts'
import type { CombatEvent, Input } from '../src/shared.ts'

const neutral: Input = {
  forward: 0, right: 0, yaw: 0, sprint: false, guard: false, cut: false, holdCut: false,
  thrust: false, overhead: false, kick: false, evade: false, burrow: false,
}

function fixture() {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera()
  const match = createMatch('battle', 'veteran')
  const sand = createSand(scene)
  const { player } = match
  const enemy = match.actors[1]
  camera.position.set(0, 1.6, 6)
  function layer(name: string) {
    const object = scene.getObjectByName(name)
    assert.ok(object instanceof THREE.Mesh)
    return object as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  }
  const prints = layer('Sand impressions')
  const dust = layer('Sand plumes')
  const grains = layer('Ejected grains')
  function event(type: CombatEvent['type'], yaw = 0) {
    sand.event({ type, yaw, source: player.id, target: enemy.id, x: player.x, z: player.z }, match)
  }
  function update(dt = STEP) { sand.update(dt, match, camera) }
  return { scene, match, player, enemy, update, event, sand, prints, dust, grains }
}

function checkStride(attach: boolean) {
  const { player, match, scene, update, prints, grains } = fixture()
  match.actors.length = 1
  const model = createFighter(player.kind)
  if (attach) scene.add(model.root)
  const { geometry } = prints
  const origin = geometry.getAttribute('origin')
  const detail = geometry.getAttribute('detail')
  let steps = 0
  try {
    for (const [vx, vz] of [[0, 0], [0, -4.25], [4.25, 0], [0, 7.15]]) {
      Object.assign(player, { vx, vz, sprinting: vz > 6 })
      for (let i = 0; i < 144; ++i) {
        player.x += vx * STEP
        player.z += vz * STEP
        model.root.position.set(player.x, 0, player.z)
        model.update(player, STEP, i * STEP)
        model.root.updateMatrixWorld(true)
        update()
        if (vx === 0 && vz === 0) assert.equal(geometry.instanceCount, 0)
        if (geometry.instanceCount === steps) continue
        const side = detail.getY(steps)
        assert.equal(side, steps % 2 === 0 ? 1 : -1)
        const foot = model.root.getObjectByName(side === 1 ? 'footR' : 'footL')!
        const sole = foot.localToWorld(new THREE.Vector3(0, -0.089, -0.079))
        const delta = sole.distanceTo(new THREE.Vector3(origin.getX(steps), 0, origin.getY(steps)))
        assert.ok(delta < (attach ? 0.002 : 0.083), `print ${steps} missed a planted sole by ${delta} metres`)
        ++steps
      }
    }
    assert.ok(steps >= 10 && steps <= 18)
    assert.ok(grains.visible)
  } finally {
    model.dispose()
  }
}

test('prints follow the posed boots on forward, lateral and backward strides', () => checkStride(true))
test('the fallback still follows alternating boots without a model in the scene', () => checkStride(false))

test('burrow and roll leave different, evenly spaced tracks across coarse and fine frames', () => {
  function trace(type: 'burrow' | 'roll', frames: number) {
    const { prints, update, player, event } = fixture()
    const yaw = Math.PI / 2
    Object.assign(player, { action: type, moveYaw: yaw, progress: 0.15 })
    event(type, yaw)
    for (let i = 1; i <= frames; ++i) {
      player.progress = 0.15 + 0.65 * i / frames
      player.x = -2.58 * i / frames
      update(0.42 / frames)
    }
    const { geometry } = prints
    const pos = geometry.getAttribute('origin')
    const detail = geometry.getAttribute('detail')
    const xs = []
    for (let i = 1; i < geometry.instanceCount; ++i) {
      assert.equal(detail.getX(i), type === 'burrow' ? 2 : 1)
      assert.equal(pos.getY(i), player.z)
      xs.push(pos.getX(i))
    }
    assert.ok(xs.length >= 8)
    const n = geometry.instanceCount
    update(0.1)
    assert.equal(geometry.instanceCount, n, 'a blocked roll or dive must not pile up stationary marks')
    return xs
  }
  for (const action of ['burrow', 'roll'] as const) {
    assert.deepEqual(trace(action, 6), trace(action, 60))
  }
})

test('emergence projects forward, with falling grit, short airborne lifetimes and frozen hitstop', () => {
  const { event, update, sand, prints, dust, grains } = fixture()
  const counts: number[] = []
  for (const q of ['low', 'medium', 'high'] as const) {
    sand.setQuality(q)
    sand.reset()
    event('emerge', -Math.PI / 2)
    update(0.1)
    const g = grains.geometry
    const v = g.getAttribute('motion'), origin = g.getAttribute('origin')
    const detail = g.getAttribute('detail')
    const n = g.instanceCount
    let averageX = 0, maxHeight = 0
    for (let i = 0; i < n; ++i) {
      averageX += v.getX(i) / n
      const vy = v.getY(i)
      maxHeight = Math.max(maxHeight, vy * vy / (2 * 9.81))
      const airborne = (2 * vy / 9.81) * (1 + detail.getZ(i))
      assert.ok(Math.abs(airborne - origin.getW(i)) < 1e-5)
    }
    assert.ok(averageX > 0.6 && maxHeight > 2)
    counts.push(n)
    for (let i = 0; i < 24; ++i) update(0)
    assert.equal(grains.material.uniforms.seconds.value, 0.1)
    assert.equal(g.instanceCount, n)
    update(2.6)
    assert.ok(prints.visible && !dust.visible && !grains.visible)
    update(16)
    assert.ok(!prints.visible)
  }
  assert.ok(counts[2] > counts[1] && counts[1] > counts[0] && counts[0] > 0)
})

test('death follows the victim through knockback and lands only once before the intermission fade', () => {
  const { enemy, match, event, update, prints, dust } = fixture()
  Object.assign(enemy, { action: 'dead', hp: 0, elapsed: 0, hitYaw: -Math.PI / 2 })
  event('death')
  update(0.1)
  assert.equal(prints.visible, false)
  enemy.x = 3.5
  enemy.elapsed = 0.65
  update(0.55)
  assert.equal(prints.geometry.instanceCount, 1)
  assert.ok(prints.geometry.getAttribute('origin').getX(0) > 3.5)
  assert.ok(dust.visible)
  match.waveTime = -0.2
  update(1.78)
  assert.equal(prints.geometry.instanceCount, 1)
  assert.ok(!dust.visible)
})

test('a wave brings one bank per living AI, only after the initial formation', () => {
  const { match, player, enemy, update, event, dust } = fixture()
  event('wave')
  update(0)
  assert.equal(dust.geometry.instanceCount, 0)
  match.wave = 2
  match.actors.push({ ...enemy, id: 3, x: -8 }, { ...enemy, id: 4, x: 9, hp: 0, action: 'dead' })
  event('wave')
  update(0)
  const g = dust.geometry, pos = g.getAttribute('origin')
  const xs = Array.from({ length: g.instanceCount }, (_, i) => pos.getX(i))
  assert.ok(xs.some(x => x < -6) && xs.some(x => x > -2))
  assert.ok(xs.every((x, i) => x < 2 && Math.abs(pos.getY(i) - player.z) > 2))
  update(3.5)
  assert.ok(!dust.visible, 'banks must not respawn on every frame of a wave')
})

test('a combat replay consumes the one-step events and reaches the second wave with a fresh bank', () => {
  const { match, sand, update, grains, prints, dust } = fixture()
  let rise = false, entry = false
  for (let i = 0; i < 600; ++i) {
    match.step(STEP, { ...neutral, burrow: i === 0 })
    for (const e of match.events) sand.event(e, match)
    update()
    if (match.events.some(e => e.type === 'emerge')) {
      rise = true
      assert.ok(grains.visible && prints.geometry.instanceCount > 6)
    }
    if (match.wave > 1) {
      entry = true
      assert.ok(dust.visible)
      break
    }
  }
  assert.ok(rise && entry)
})

test('overlapping bursts stay bounded, reset cancels arrivals and disposal leaves the rest of the scene intact', () => {
  const { scene, event, update, sand, prints, dust, grains } = fixture()
  const other = new THREE.Object3D()
  scene.add(other)
  const layers = [prints, dust, grains]
  const buffers = layers.map(m => m.geometry.getAttribute('origin').array)
  for (let i = 0; i < 300; ++i) {
    event(i % 10 === 0 ? 'emerge' : 'roll', i)
    update(0.001)
  }
  for (const [i, layer] of layers.entries()) {
    const data = layer.geometry.getAttribute('origin')
    assert.equal(data.array, buffers[i])
    assert.ok(layer.geometry.instanceCount <= data.count)
    assert.ok(data.array.every(Number.isFinite))
  }
  event('burrow')
  sand.reset()
  update(1)
  assert.ok(layers.every(m => !m.visible && m.geometry.instanceCount === 0))
  let released = 0
  for (const m of layers) {
    m.geometry.addEventListener('dispose', () => ++released)
    m.material.addEventListener('dispose', () => ++released)
  }
  for (const key of ['stamps', 'field']) {
    const map: THREE.Texture = prints.material.uniforms[key].value
    map.addEventListener('dispose', () => ++released)
  }
  sand.dispose()
  sand.dispose()
  assert.equal(released, 8)
  assert.deepEqual(scene.children, [other])
})

test('posed guard lands on the actual rig, even if a light hit delays contact', () => {
  const { scene, enemy, prints, event, update } = fixture()
  const model = createFighter(enemy.kind)
  scene.add(model.root)
  function tick() {
    model.root.position.set(enemy.x, 0, enemy.z)
    model.root.rotation.y = enemy.yaw
    model.update(enemy, STEP, enemy.elapsed)
    model.root.updateMatrixWorld()
    update()
  }
  try {
    tick()
    Object.assign(enemy, { action: 'dead', hp: 0, hitPower: 0.72, hitYaw: 0, elapsed: 0 })
    event('death')
    const { geometry } = prints
    for (let i = 1; i <= 120; ++i) {
      enemy.elapsed = i * STEP
      tick()
      if (!geometry.instanceCount) continue
      const parts = ['head', 'hips', 'upperL', 'upperR'].map(name =>
        model.root.getObjectByName(name)!.getWorldPosition(new THREE.Vector3()))
      assert.ok(parts.some(p => p.y < 0.18), 'plume started while the torso was airborne')
      const centre = parts[0].lerp(parts[1], 0.6)
      const origin = geometry.getAttribute('origin')
      assert.ok(Math.hypot(origin.getX(0) - centre.x, origin.getY(0) - centre.z) < 0.08)
      break
    }
    assert.equal(geometry.instanceCount, 1)
  } finally {
    model.dispose()
  }
})
