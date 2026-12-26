import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera, Ray, Raycaster, Vector3 } from 'three'
import { createMatch } from '../src/combat/index.ts'
import { BURROW_TIME } from '../src/combat/moves.ts'
import { createFighter } from '../src/fighters/index.ts'
import { Director } from '../src/play/director.ts'
import { ReplayBuffer } from '../src/play/replay.ts'
import { STEP, type Match } from '../src/shared.ts'

function lens(attacker: number, victim: number, motion = .65) {
  const camera = new PerspectiveCamera(54, 16 / 9, .025, 550)
  const focus = new Vector3()
  const director = new Director(attacker, victim, motion)
  return { camera, focus, director, draw: (m: Match, dt = 0) => director.compose(camera, focus, m, dt) }
}

// With only the two participants, the same camera gives the original unobstructed orbit.
function pair(m: Match, attacker: number, victim: number) {
  return { ...m, actors: m.actors.filter(a => a.id === attacker || a.id === victim), step: m.step }
}

function crossing() {
  const m = createMatch('rush', 'veteran')
  for (const a of m.actors) { a.x = -7; a.z = a.id - 4 }
  const [rider, captain, heavy] = [m.player, m.actors[3], m.actors[4]]
  rider.x = captain.x = 0
  rider.z = .66
  captain.z = -.66
  const position = (distance: number, across = 0, actor = heavy) => {
    const yaw = 1.08
    actor.x = Math.sin(yaw) * distance + Math.cos(yaw) * across
    actor.z = Math.cos(yaw) * distance - Math.sin(yaw) * across
    actor.yaw = yaw
  }
  return { m, rider, captain, heavy, position }
}

test('the opening shot clears an actual armoured mesh in front of both fighters', t => {
  const { m, rider, captain, heavy, position } = crossing()
  position(2.15)
  const body = createFighter(heavy.kind)
  t.after(body.dispose)
  body.root.position.set(heavy.x, 0, heavy.z)
  body.root.rotation.y = heavy.yaw
  body.update(heavy, STEP, 0)
  body.root.updateMatrixWorld(true)
  const original = lens(0, 3), shot = lens(0, 3)
  original.draw(pair(m, 0, 3))
  const before = JSON.stringify(m.actors)
  shot.draw(m)
  const points = [rider, captain, shot.focus].map(p => new Vector3(p.x, 1.22, p.z))
  function obscured(camera: PerspectiveCamera) {
    return points.filter(point => {
      const ray = new Raycaster(camera.position, point.clone().sub(camera.position).normalize(),
        camera.near, camera.position.distanceTo(point))
      return ray.intersectObject(body.root).length > 0
    }).length
  }
  assert.equal(obscured(original.camera), points.length)
  assert.equal(obscured(shot.camera), 0)
  for (const point of points) {
    const p = point.project(shot.camera)
    assert.ok(Math.abs(p.x) < .9 && Math.abs(p.y) < .9 && p.z < 1)
  }
  assert.deepEqual(shot.focus, original.focus)
  assert.equal(JSON.stringify(m.actors), before)
})

test('a moving bystander crosses the lens smoothly without intersecting it', () => {
  const { m, heavy, position } = crossing()
  for (const stride of [1, 4]) {
    const shot = lens(0, 3, 0)
    const previous = new Vector3()
    for (let i = 0; i <= 360; i += stride) {
      position(2.94, (i - 108) * STEP * 3.2)
      shot.draw(m, i ? STEP * stride : 0)
      const p = shot.camera.position
      assert.ok(Math.hypot(p.x - heavy.x, p.z - heavy.z) > .48 || p.y > 1.98, 'entered the heavy')
      if (i) assert.ok(p.distanceTo(previous) < .065 * stride, 'jump cut')
      previous.copy(p)
    }
    assert.ok(Math.abs(shot.camera.rotation.x + .145) < .003)
  }
})

test('a rider surfacing at the lens has clearance before the rise starts', () => {
  const { m, position } = crossing()
  const ally = m.actors[1]
  position(2.94, 0, ally)
  const { camera, draw } = lens(0, 3, 0)
  ally.action = 'burrow'
  ally.progress = .6
  draw(m)
  const previous = camera.position.clone()
  for (let i = 1; ally.progress < 1; i++) {
    ally.progress = Math.min(1, .6 + i * STEP / BURROW_TIME)
    draw(m, STEP)
    assert.ok(camera.position.distanceTo(previous) < .065)
    previous.copy(camera.position)
  }
  assert.ok(camera.position.y >= 1.98)
  Object.assign(ally, { action: 'attack', attack: 'rise', progress: 0 })
  draw(m, STEP)
  assert.ok(camera.position.distanceTo(previous) < .065)
})

test('distant, buried and fallen fighters leave the original view alone', () => {
  const { m, heavy, position } = crossing()
  const shot = lens(0, 3), original = lens(0, 3)
  const onlyPair = pair(m, 0, 3)
  function unchanged(distance: number) {
    position(distance)
    assert.equal(shot.draw(m, STEP), original.draw(onlyPair, STEP))
    assert.deepEqual(shot.camera.matrixWorld.elements, original.camera.matrixWorld.elements)
  }
  unchanged(-2)
  unchanged(5)
  Object.assign(heavy, { action: 'burrow', progress: .68 })
  unchanged(2)
  Object.assign(heavy, { hp: 0, action: 'dead', elapsed: 1.4 })
  unchanged(2)
})

test('a lifted shot holds still at zero motion, zooms in place and yields to the first drag', () => {
  const { m, position } = crossing()
  const { camera, focus, director, draw } = lens(0, 3, 0)
  position(1.6)
  draw(m)
  const start = camera.position.clone()
  const { x, y } = camera.rotation
  assert.ok(-x > .3)
  for (let i = 0; i < 60; i++) draw(m, STEP)
  assert.ok(camera.position.distanceTo(start) < 1e-8)
  position(-4)
  draw(m)
  assert.ok(camera.position.distanceTo(start) < 1e-8)
  director.zoom(-120)
  draw(m)
  assert.ok(Math.abs(camera.position.distanceTo(focus) / start.distanceTo(focus) - Math.exp(-120 * .0013)) < 1e-8)
  assert.equal(camera.rotation.x, x)
  director.orbit(20, -10)
  draw(m)
  const manual = camera.position.clone()
  assert.ok(Math.abs(camera.rotation.x - (x + .045)) < 1e-8)
  assert.ok(Math.abs(camera.rotation.y - (y - .11)) < 1e-8)
  position(.95)
  for (let i = 0; i < 60; i++) draw(m, STEP)
  assert.ok(camera.position.distanceTo(manual) < 1e-8)
})

// Independent physical proxy around the torso and head, bounded by the contact depth.
function blocked(eye: Vector3, point: Vector3, m: Match, attacker: number, victim: number) {
  const ray = new Ray(eye, point.clone().sub(eye).normalize())
  const closest = new Vector3()
  return m.actors.some(a => {
    if (a.id === attacker || a.id === victim || (a.hp <= 0 && a.elapsed > .5)) return false
    const d2 = ray.distanceSqToSegment(new Vector3(a.x, .33, a.z), new Vector3(a.x, 1.54, a.z), closest)
    return d2 < .335 ** 2 && closest.distanceToSquared(eye) < point.distanceToSquared(eye)
  })
}

test('recorded 120 Hz Breakthrough finishes keep the lethal contact visible', t => {
  let originalHits = 0, hidden = 0
  // The shorter reverse stagger moved the old crowd. Include an actual
  // obstructed finish from this simulation alongside the original fixtures.
  const finishes = [['veteran', 17419, 1], ['master', 0, -1], ['recruit', 17419, -1], ['master', 2, 1]] as const
  for (const [skill, seed, side] of finishes) {
    const m = createMatch('rush', skill, seed)
    const buffer = new ReplayBuffer()
    buffer.reset(m)
    for (let tick = 0; tick < 30 * 120 && m.status === 'playing'; tick++) {
      m.step(STEP, {
        right: tick < (side > 0 ? 105 : 108) ? side : 0, forward: tick < (side > 0 ? 130 : 102) ? 1 : 0,
        sprint: tick < (side > 0 ? 125 : 124), yaw: 0, guard: false, cut: false, holdCut: false,
        thrust: false, overhead: false, kick: false, evade: false, burrow: false,
      })
      buffer.record(m)
    }
    const clip = buffer.clip()
    assert.ok(clip)
    const { attackerId: a, victimId: b, match } = clip
    const original = lens(a, b), shot = lens(a, b)
    const onlyPair = pair(match, a, b)
    do {
      const dt = clip.position ? STEP : 0
      original.draw(onlyPair, dt)
      shot.draw(match, dt)
    } while (clip.advance())
    const death = match.events.find(e => e.type === 'death' && e.target === b)
    assert.ok(death)
    const hit = new Vector3(death.x, death.y ?? 1.1, death.z)
    if (blocked(original.camera.position, hit, match, a, b)) originalHits++
    if (blocked(shot.camera.position, hit, match, a, b)) hidden++
  }
  t.diagnostic(`Blocked impacts in ${finishes.length} finishes: ${originalHits} original, ${hidden} directed`)
  assert.ok(originalHits > 0)
  assert.equal(hidden, 0)
})
