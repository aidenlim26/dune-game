import assert from 'node:assert/strict'
import test from 'node:test'
import type { CombatEvent, Input, Kind, Match } from '../src/shared.ts'
import { STEP } from '../src/shared.ts'
import { resolve, separate } from '../src/combat/contact.ts'
import { Controller } from '../src/combat/controller.ts'
import { Fighter } from '../src/combat/fighter.ts'
import { heading } from '../src/combat/geometry.ts'
import { BODY_RADIUS } from '../src/combat/moves.ts'
import { CameraRig, pickOpponent } from '../src/play/camera.ts'
import { defaultSettings } from '../src/play/preferences.ts'

// Script both sides so target selection and contact can be checked without AI.
function field() {
  const actors: Fighter[] = []
  const events: CombatEvent[] = []
  const emit = (e: CombatEvent) => events.push(e)
  const controller = new Controller(emit)
  const rig = new CameraRig({ ...defaultSettings, shake: 100 })
  rig.reset()
  function add(kind: Kind, x: number, z: number, yaw = Math.PI) {
    const f = new Fighter(actors.length, kind, x, z, yaw, 'veteran', emit)
    actors.push(f)
    return f
  }
  const player = add('rider', 0, 0, 0)
  function step(dt = STEP, input?: Input) {
    for (const f of actors) f.begin(dt, false, true)
    if (input) controller.tick(dt, input, player, actors)
    for (const f of actors) f.integrate(dt)
    separate(actors)
    for (const f of actors) f.measure(dt)
    resolve(actors, emit)
  }
  const match: Match = {
    player, actors, events, step, time: 0, wave: 1, waves: 1, waveTime: 0, status: 'playing', kills: 0,
  }
  return { match, rig, player, add, events, step }
}

test('Tab tracks a defender across a nearer rider and X cycles only living defenders', () => {
  const { match, rig, add } = field()
  add('rider', 0, -1)
  const center = add('guard', 0, -4)
  add('rider', -1, -2)
  add('guard', 0, -2).die()
  const flank = add('heavy', 5, -3)
  assert.equal(pickOpponent(match, 0)?.id, center.id)
  assert.equal(pickOpponent(match, 0, center.id)?.id, flank.id)
  assert.ok(rig.toggleLock(match))
  for (const x of [-1, 0, 1]) {
    center.x = x
    assert.equal(rig.aim(match), heading(x, center.z))
    assert.equal(rig.target(match)?.id, center.id)
    for (let i = 0; i < 40; i++) rig.update(1 / 60, match)
    assert.ok(Math.abs(rig.yaw - heading(x, center.z)) < 1e-6)
  }
  rig.cycle(match)
  assert.equal(rig.target(match)?.id, flank.id)
  rig.cycle(match)
  assert.equal(rig.target(match)?.id, center.id)
  center.die()
  assert.equal(rig.aim(match), heading(flank.x, flank.z))
  assert.equal(rig.target(match)?.id, flank.id)
  flank.die()
  rig.aim(match)
  assert.equal(rig.locked, false)
  assert.equal(rig.cycle(match), false)
  assert.equal(pickOpponent(match, 0), null)
})

test('a wave event with a rider ID cannot steer the locked camera onto a teammate', () => {
  const { match, rig, add } = field()
  const enemy = add('guard', 0, -3)
  const ally = add('rider', 2, -3)
  rig.toggleLock(match)
  rig.onEvent({ type: 'wave', source: ally.id, x: ally.x, z: ally.z, yaw: ally.yaw }, match.player.id)
  assert.equal(rig.target(match), null)
  rig.update(1 / 60, match)
  assert.equal(rig.yaw, 0)
  rig.aim(match)
  assert.equal(rig.target(match)?.id, enemy.id)
})

test('only a nearby opponent raises the chase camera', () => {
  const { match, rig, add } = field()
  rig.update(1 / 60, match)
  const height = rig.camera.position.y
  add('rider', 0, -1)
  add('heavy', 0, -2).die()
  rig.update(1 / 60, match)
  assert.equal(rig.camera.position.y, height)
  add('captain', 0, -2.5)
  rig.update(1 / 60, match)
  assert.ok(rig.camera.position.y > height)
})

test('remote impacts leave the lens still while player attacks and incoming hits retain feedback', () => {
  const { match, rig, add, player } = field()
  const ally = add('rider', -4, -4)
  const enemy = add('captain', -4, -5)
  const event = { source: ally.id, target: enemy.id, x: enemy.x, z: enemy.z, yaw: 0 }
  function lens() {
    rig.update(1 / 60, match)
    return [...rig.camera.matrixWorld.elements, rig.camera.fov]
  }
  const rest = lens()
  for (const type of ['hit', 'block', 'parry', 'break', 'death', 'emerge'] as const) {
    rig.onEvent({ ...event, type, target: type === 'emerge' ? undefined : enemy.id }, player.id)
    assert.deepEqual(lens(), rest, type)
  }
  rig.onEvent({ ...event, type: 'hit', source: player.id }, player.id)
  assert.notDeepEqual(lens(), rest)
  rig.reset()
  rig.onEvent({ ...event, type: 'hit', source: enemy.id, target: player.id }, player.id)
  assert.notDeepEqual(lens(), rest)
})

test('Z dives past a rider toward a defender and escapes straight if no defender remains', () => {
  for (const hasFoe of [false, true]) {
    const { match, events, add } = field()
    const ally = add('rider', 0, -1.2)
    const foe = add('heavy', 0, -5.4)
    if (!hasFoe) foe.die()
    for (let i = 0; i < 130; i++) {
      match.step(STEP, {
        yaw: 0, right: 0, forward: 0, guard: false, sprint: false, cut: false, holdCut: false,
        thrust: false, overhead: false, kick: false, evade: false, burrow: i === 0,
      })
    }
    const exit = events.find(e => e.type === 'emerge')
    assert.ok(exit && Math.abs(exit.x) < 1e-6, 'a rider pulled the dive sideways')
    assert.ok(Math.abs(exit.z + (hasFoe ? 5.4 - 1.79 : 5.6)) < 1e-6)
    assert.deepEqual(events.filter(e => e.type === 'hit').map(e => e.target), hasFoe ? [foe.id] : [])
    assert.equal(ally.hp, ally.maxHp)
  }
})

test('a teammate cannot intercept or deflect a cut before it reaches an opposing guard', () => {
  for (const side of ['player', 'companion', 'defender']) {
    const { player, add, step, events } = field()
    const source = side === 'player' ? player : add(side === 'companion' ? 'rider' : 'captain', 0, 0, 0)
    const friend = side === 'companion' ? player : add(side === 'defender' ? 'heavy' : 'rider', 0, 0)
    const opposing = side === 'defender' ? player : add('guard', 0, 0)
    Object.assign(friend, { x: .88, z: -1.19, yaw: Math.PI })
    Object.assign(opposing, { x: -.88, z: -1.19, yaw: Math.PI })
    friend.guard(true, false)
    opposing.guard(true, false)
    source.strike('cut')
    let predicted = false
    for (let i = 0; i < 120; i++) {
      step()
      assert.equal(friend.guardIntercept, undefined, side)
      if (opposing.guardIntercept && opposing.guardIntercept.timeToImpact > 0) predicted = true
    }
    assert.ok(predicted)
    assert.deepEqual([...source.contacted], [opposing.id])
    assert.deepEqual(events.filter(e => e.target !== undefined).map(e => e.type), ['block'])
    assert.equal(friend.stamina, friend.maxStamina)
    assert.equal(friend.hp, friend.maxHp)
  }
})

test('allied riders still collide and cannot damage each other at point blank', () => {
  const { player, add, step, events } = field()
  const ally = add('rider', 0, -.5)
  player.strike('kick')
  ally.strike('thrust')
  for (let i = 0; i < 120; i++) {
    step()
    assert.ok(player.z - ally.z >= BODY_RADIUS * 2 - .0001)
  }
  assert.deepEqual(events.filter(e => e.target !== undefined), [])
  assert.equal(player.hp, player.maxHp)
  assert.equal(ally.hp, ally.maxHp)
})

test('first switch stays near the rider, favors the mouse side and can reach distant targets on repeat', () => {
  for (const side of [-1, 1]) {
    const { match, rig, add } = field()
    const current = add('guard', 0, -1.5)
    const distant = add('heavy', 6.37, 2.19)
    const left = add('guard', -1.2, -2)
    const right = add('captain', 1.2, -2)
    add('rider', 1, -1)
    rig.toggleLock(match)
    assert.equal(rig.target(match), current)
    rig.move(60 * side, 0)
    rig.cycle(match)
    assert.equal(rig.target(match), side < 0 ? left : right)
    rig.cycle(match)
    assert.equal(rig.target(match), side < 0 ? right : left)
    rig.cycle(match)
    assert.equal(rig.target(match), distant)
    match.time += 2
    rig.cycle(match)
    assert.equal(rig.target(match), current)
  }
})

test('a wide X handoff changes the blade bearing before the feet and limits camera speed', () => {
  const { match, rig, add } = field()
  add('guard', 0, -1.4)
  add('heavy', 1, 2)
  rig.toggleLock(match)
  rig.cycle(match)
  assert.ok(Math.abs(rig.aim(match)) > 2)
  assert.equal(rig.travelYaw(rig.aim(match)), 0)
  for (let i = 0; i < 50; ++i) {
    const before = rig.yaw
    rig.update(1 / 60, match)
    assert.ok(Math.abs(rig.yaw - before) <= 13 / 60 + 1e-6)
  }
  assert.ok(Math.abs(rig.aim(match) - rig.travelYaw(rig.aim(match))) < .001)
})
