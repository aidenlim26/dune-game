import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import type { Actor, CombatEvent, Match } from '../src/shared.ts'
import { BLADE, bladePose } from '../src/combat/path.ts'
import { createImpacts } from '../src/impact/index.ts'

const step = 1 / 120

function fighter(id: number, z: number): Actor {
  return {
    id, kind: id === 0 ? 'rider' : 'guard', x: 0, z, yaw: 0, vx: 0, vz: 0,
    hp: 100, maxHp: 100, stamina: 100, maxStamina: 100, action: 'attack', elapsed: 0.3,
    progress: 0.4, attack: 'cut', phase: 'active', phaseT: 0.4, moveYaw: 0, hitYaw: 0,
    hitAge: 10, hitPower: 0, sprinting: false, sandCooldown: 0, riposte: 0,
  }
}

function fixture() {
  const player = fighter(0, 1.2)
  const target = fighter(1, -0.335)
  const match: Match = {
    player, actors: [player, target], time: 0, wave: 1, waves: 1, status: 'playing',
    kills: 0, waveTime: 0, events: [], step() {},
  }
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.025, 200)
  camera.position.set(0, 1.6, 3)
  const fx = createImpacts(scene)
  function mesh(name: string) {
    const object = scene.getObjectByName(name)
    assert.ok(object instanceof THREE.Mesh)
    return object as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  }
  const trail = mesh('Blade trails')
  const flying = mesh('Strike fragments')
  const stains = mesh('Ground stains')
  function strike(type: CombatEvent['type'] = 'hit', attack: CombatEvent['attack'] = 'cut', yaw = 0) {
    fx.event(Object.freeze({
      type, source: player.id, target: target.id, attack, yaw, x: 0, z: 0, damage: 35,
    }), match)
  }
  function update(dt = step) { fx.update(dt, camera) }
  return { scene, fx, match, update, player, target, trail, flying, stains, strike }
}

test('only blade contact emits a spray, and a lethal hit emits it once, even during hit-stop', () => {
  const { strike, update, flying, stains } = fixture()
  strike('swing')
  strike('hit', 'kick')
  update()
  assert.equal(flying.visible, false)
  strike()
  update(0)
  const initial = flying.geometry.instanceCount
  assert.ok(initial > 5)
  const snapshot = flying.geometry.getAttribute('center').array.slice()
  strike('death')
  for (let i = 0; i < 30; ++i) update(0)
  assert.equal(flying.geometry.instanceCount, initial)
  assert.deepEqual(flying.geometry.getAttribute('center').array, snapshot)
  assert.equal(stains.visible, false)
  update(1.5)
  assert.equal(flying.visible, false)
  assert.equal(stains.geometry.instanceCount, initial)
  update(30)
  assert.equal(stains.visible, false)
})

test('each strike directs its spray, yaw rotates it, and droplets fall under gravity', () => {
  function meanDisplacement(attack: CombatEvent['attack'], yaw: number) {
    const { strike, update, flying } = fixture()
    strike('hit', attack, yaw)
    update(0)
    const a = flying.geometry.getAttribute('center')
    const heights = Array.from({ length: flying.geometry.instanceCount }, (_, i) => a.getY(i))
    const start = heights.map((_, i) => new THREE.Vector3().fromBufferAttribute(a, i))
    update(0.05)
    const mid = heights.map((_, i) => a.getY(i))
    update(0.05)
    const mean = new THREE.Vector3()
    for (let i = 0; i < heights.length; ++i) {
      const acceleration = (a.getY(i) - 2 * mid[i] + heights[i]) / 0.05 ** 2
      assert.ok(Math.abs(acceleration + 9.81) < 0.001, 'the vertical trajectory must be ballistic')
      mean.add(new THREE.Vector3().fromBufferAttribute(a, i).sub(start[i]))
    }
    return mean.divideScalar(heights.length)
  }
  assert.ok(meanDisplacement('cut', 0).x < -0.1)
  assert.ok(meanDisplacement('backcut', 0).x > 0.1)
  assert.ok(meanDisplacement('cut', Math.PI / 2).z > 0.1)
  assert.ok(meanDisplacement('heavy', 0).x < -0.1)
  assert.ok(meanDisplacement('overhead', 0).y < -0.2)
  assert.ok(meanDisplacement('rise', 0).y > 0.05)
  assert.ok(meanDisplacement('thrust', 0).z < -0.1)
  assert.ok(meanDisplacement('sweep', 0).x < -0.1)
  assert.ok(meanDisplacement('reverse', 0).x > 0.1)
  assert.ok(meanDisplacement('collar', Math.PI / 2).z > 0.1)
})

test('all particles start at the exact blade crossing, including a broken guard', () => {
  const { fx, match, update, player, target, flying } = fixture()
  fx.blade(target, new THREE.Vector3(-.2, 1.31, .12), new THREE.Vector3(.2, 1.31, .12), step)
  update()
  const contact = new THREE.Vector3(.07, 1.52, -.09)
  for (const type of ['hit', 'break', 'block', 'parry'] as const) {
    fx.event(Object.freeze({ type, source: player.id, target: target.id, attack: 'collar',
      yaw: 0, x: contact.x, y: contact.y, z: contact.z }), match)
  }
  update(0)
  const center = flying.geometry.getAttribute('center')
  const style = flying.geometry.getAttribute('style')
  const counts = [0, 0, 0]
  for (let i = 0; i < flying.geometry.instanceCount; i++) {
    counts[style.getX(i)]++
    assert.ok(new THREE.Vector3().fromBufferAttribute(center, i).distanceTo(contact) < 1e-6)
  }
  assert.equal(counts[2], 3)
  assert.ok(counts[0] && counts[1])
})

test('the spray follows the contact point around a moving sweep, even with no rendered pose', () => {
  function travel(t: number, forward = 0) {
    const { player, fx, match, update, flying } = fixture()
    player.attack = 'sweep'
    player.phaseT = t
    player.vz = -forward
    const pose = bladePose('sweep', t, BLADE.rider.length)
    const contact = new THREE.Vector3(0, .5, 0)
      .applyEuler(new THREE.Euler((pose.elevation - 90) * Math.PI / 180, pose.yaw, 0, 'YXZ'))
      .add(new THREE.Vector3(pose.x, pose.y, pose.z + player.z))
    fx.event({ type: 'hit', attack: 'sweep', source: 0, target: 1,
      x: contact.x, y: contact.y, z: contact.z, yaw: 0 }, match)
    update(.05)
    const center = flying.geometry.getAttribute('center')
    return new THREE.Vector3().fromBufferAttribute(center, 0).sub(contact)
  }
  const early = travel(.29), late = travel(.57)
  assert.ok(early.x < -.1 && late.x < -.1)
  assert.ok(early.z < -.05 && late.z > .05, 'the cast must turn with the broad arc')
  assert.ok(travel(.42, 5).z < travel(.42).z - .025, 'the lunge carries the spray forward')
})

test('coarse and fine simulation steps put each stain at the same landing point', () => {
  function marks(frames: number) {
    const { strike, update, stains } = fixture()
    strike('hit', 'rise')
    for (let i = 0; i < frames; ++i) update(1.5 / frames)
    const attr = stains.geometry.getAttribute('deposit')
    const points = Array.from({ length: stains.geometry.instanceCount }, (_, i) =>
      [attr.getX(i), attr.getY(i), attr.getZ(i)].map(n => n.toFixed(4)).join(','))
    assert.ok(points.length > 5)
    return points.sort()
  }
  assert.deepEqual(marks(1), marks(180))
})

test('parry and guard give metal only, while reduced flash removes the glint and dims the sparks', () => {
  const { fx, strike, flying, stains, update } = fixture()
  const style = flying.geometry.getAttribute('style')
  const kinds = () => Array.from({ length: flying.geometry.instanceCount }, (_, i) => style.getX(i))
  strike('block')
  update(0)
  const guarded = kinds()
  assert.ok(guarded.includes(2) && !guarded.includes(0))
  fx.reset()
  strike('parry')
  update(0)
  assert.ok(kinds().length > guarded.length && kinds().includes(2))
  const gain = style.getW(0)
  fx.configure(true, true)
  assert.ok(kinds().every(k => k === 1))
  assert.ok(style.getW(0) < gain / 2)
  update(1)
  assert.ok(!stains.visible && !flying.visible)
  strike('parry')
  update(0)
  assert.ok(!kinds().includes(2))
})

test('switching blood off clears fresh and settled blood without losing guard sparks', () => {
  const { fx, strike, update, flying, stains } = fixture()
  strike()
  update(1)
  assert.ok(stains.visible)
  strike('break')
  update()
  const style = flying.geometry.getAttribute('style')
  const kinds = () => Array.from({ length: flying.geometry.instanceCount }, (_, i) => style.getX(i))
  assert.ok(kinds().includes(0) && kinds().includes(1))
  fx.configure(false, false)
  assert.ok(!stains.visible && flying.visible)
  assert.ok(!kinds().includes(0) && kinds().includes(1))
  fx.configure(true, false)
  update(1)
  assert.ok(!stains.visible && !flying.visible)
  fx.configure(false, true)
  fx.reset()
  strike()
  update()
  assert.ok(!flying.visible)
})

test('guard sparks originate on the target blade, not a staggered attacker', () => {
  const { fx, player, target, strike, update, flying } = fixture()
  target.action = 'guard'
  fx.blade(target, new THREE.Vector3(-.2, 1.45, .12), new THREE.Vector3(.2, 1.45, .12), step)
  fx.blade(player, new THREE.Vector3(-.3, 1.21, 0), new THREE.Vector3(.3, 1.21, 0), step)
  update()
  strike('parry')
  update(0)
  const flash = flying.geometry.instanceCount - 1
  const center = flying.geometry.getAttribute('center')
  assert.ok(Math.abs(center.getY(flash) - 1.45) < .001)
  assert.ok(Math.abs(center.getZ(flash) - .12) < .001)
})

test('a moving blade trails only during release, freezes without adding samples, then fades', () => {
  const { fx, player, trail, update } = fixture()
  const base = Object.freeze(new THREE.Vector3(0, 1, 1))
  const tip = new THREE.Vector3(-.35, 1.2, 0)
  player.phase = 'windup'
  function pose(dt = step) {
    const original = tip.clone()
    fx.blade(Object.freeze(player), base, tip, dt)
    assert.deepEqual(tip, original)
    update(dt)
  }
  pose()
  tip.x += .15
  pose()
  assert.ok(!trail.visible)
  const active: Actor = { ...player, phase: 'active' }
  tip.x += .15
  fx.blade(active, base, tip, step)
  update()
  assert.ok(trail.visible)
  const n = trail.geometry.drawRange.count
  const snapshot = trail.geometry.getAttribute('position').array.slice()
  tip.x += .24
  for (let i = 0; i < 12; i++) {
    fx.blade(active, base, tip, 0)
    update(0)
  }
  assert.equal(trail.geometry.drawRange.count, n)
  assert.deepEqual(trail.geometry.getAttribute('position').array, snapshot)
  active.phase = 'recover'
  fx.blade(active, base, tip, step)
  update()
  assert.equal(trail.geometry.drawRange.count, n)
  update(.1)
  assert.ok(!trail.visible)
})

test('histories do not bridge fighters, missed poses, teleports or restarts', () => {
  const { fx, player, target, trail, update } = fixture()
  function pose(actor: Actor, x: number) {
    fx.blade(actor, new THREE.Vector3(x, 1, 1), new THREE.Vector3(x, 1, 0), step)
  }
  pose(player, 0)
  pose(target, 2)
  update()
  pose(player, .23)
  pose(target, 2.25)
  update()
  assert.ok(trail.visible)
  const position = trail.geometry.getAttribute('position')
  for (let i = 0; i < trail.geometry.drawRange.count * 4 / 6; i++) {
    assert.ok(position.getX(i) < .3 || position.getX(i) > 1.9)
  }
  update()
  pose(player, .38)
  pose(target, 2.39)
  update()
  assert.ok(!trail.visible)
  pose(player, 8)
  update()
  assert.ok(!trail.visible)
  fx.reset()
  pose(player, 8.2)
  update()
  assert.ok(!trail.visible)
  player.attack = 'kick'
  pose(player, 8.4)
  update()
  assert.ok(!trail.visible)
})

test('a burst of contacts stays within the fixed geometry budget and disposal is isolated', () => {
  const { fx, strike, update, scene, flying, stains, trail } = fixture()
  const other = new THREE.Group()
  scene.add(other)
  const saved = [...scene.children]
  const buffer = flying.geometry.getAttribute('center')
  for (let i = 0; i < 120; ++i) strike('break', 'heavy', i)
  update()
  assert.equal(flying.geometry.instanceCount, buffer.count)
  assert.equal(flying.geometry.getAttribute('center'), buffer)
  update(1.2)
  assert.ok(stains.geometry.instanceCount <= stains.geometry.getAttribute('deposit').count)
  assert.deepEqual(scene.children, saved)
  fx.reset()
  assert.ok(!stains.visible && !trail.visible && !flying.visible)
  let released = 0
  for (const mesh of [flying, stains, trail]) {
    mesh.geometry.addEventListener('dispose', () => released++)
    mesh.material.addEventListener('dispose', () => released++)
  }
  fx.dispose()
  fx.dispose()
  assert.equal(released, 6)
  assert.deepEqual(scene.children, [other])
})

test('the guard glint follows the bow of the rider blade in first person', () => {
  const { fx, target, strike, update, flying } = fixture()
  target.kind = 'rider'
  target.action = 'guard'
  fx.blade(target, new THREE.Vector3(-.25, 1.32, .1), new THREE.Vector3(.25, 1.32, .1), step)
  update()
  strike('parry')
  update(0)
  const flash = flying.geometry.instanceCount - 1
  const center = flying.geometry.getAttribute('center')
  assert.ok(Math.abs(center.getY(flash) - 1.27) < .001)
})

test('a rapid change of camera cannot smear a view-model jump across a swing', () => {
  const { fx, player, update, trail } = fixture()
  const base = new THREE.Vector3(.3, 1.21, .64)
  fx.blade(player, base, new THREE.Vector3(.4, 1.4, .2), step)
  update()
  fx.blade(player, base, new THREE.Vector3(-.23, 1.35, .79), step)
  update()
  assert.ok(!trail.visible)
})

test('a deflected blade leaves a short fading edge without tracing the rebound', () => {
  const { fx, player, update, trail } = fixture()
  player.attack = 'reverse'
  function sample(x: number) {
    fx.blade(player, new THREE.Vector3(x, 1.5, .5), new THREE.Vector3(x, 1.1, .2), step)
    update()
  }
  sample(0)
  sample(.17)
  assert.ok(trail.visible)
  const n = trail.geometry.drawRange.count
  player.bladeClash = { attack: 'reverse', phaseT: player.phaseT }
  sample(.04)
  assert.equal(trail.geometry.drawRange.count, n)
  update(.048)
  assert.ok(!trail.visible)
})

test('a short release does not redraw old arcs or double back between uneven samples', () => {
  const { fx, player, update, trail } = fixture()
  player.attack = 'collar'
  const xyz = trail.geometry.getAttribute('position')
  function draw(x: number, dt: number) {
    fx.blade(player, new THREE.Vector3(x, 1.51, .53), new THREE.Vector3(x, 1.51, 0), dt)
    update(dt)
  }
  draw(0, step)
  draw(.16, step)
  const n = trail.geometry.drawRange.count * 4 / 6
  const start = xyz.array.slice(0, n * 3)
  draw(.22, 2 * step)
  const end = trail.geometry.drawRange.count * 4 / 6 - n
  assert.ok(n > 0 && end > 0)
  assert.deepEqual(xyz.array.slice(end * 3, (end + n) * 3), start)
  for (let i = 2; i < end; i += 2) {
    assert.ok(xyz.getX(i) >= xyz.getX(i - 2), 'the blade must keep moving forward')
  }
})

test('a small view switch with a different blade scale also cuts the trail', () => {
  const { fx, player, update, trail } = fixture()
  function sample(x: number, length: number) {
    fx.blade(player, new THREE.Vector3(x, 1, length), new THREE.Vector3(x, 1, 0), 2 * step)
    update(2 * step)
  }
  sample(0, .532)
  sample(.16, .532)
  assert.ok(trail.visible)
  sample(.25, .484)
  assert.ok(!trail.visible)
})
