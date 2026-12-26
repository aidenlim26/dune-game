import assert from 'node:assert/strict'
import test from 'node:test'
import { RADIUS, STEP, opposed, type Army, type Kind } from '../src/shared.ts'
import { Fighter } from '../src/combat/fighter.ts'
import { Formation } from '../src/combat/formation.ts'
import { BODY_RADIUS } from '../src/combat/moves.ts'

function fighter(id: number, kind: Kind, x: number, z: number) {
  return new Fighter(id, kind, x, z, kind === 'rider' ? 0 : Math.PI, 'veteran', () => {})
}

function field(actors: Fighter[], seed = 1) {
  const formation = new Formation(actors, () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  })
  let time = 0
  function step(count = 1) {
    for (let i = 0; i < count; i++) {
      for (const f of actors) f.begin(STEP, false, true)
      time += STEP
      formation.update(STEP, time)
    }
  }
  const order = (f: Fighter) => formation.order(f)
  step()
  return { order, step, licensed: () => actors.filter(f => order(f).mayAttack) }
}

function opening(army: Army, seed = 1) {
  const actors = Array.from({ length: 24 }, (_, i) => {
    const rear = i % 12 >= 6
    return fighter(i, i < 12 ? 'rider' : army, (i % 6 - 2.5) * 2.5 + (rear ? 1 : 0),
      (i < 12 ? 1 : -1) * (rear ? 7.5 : 5.5))
  })
  const positions = actors.map(f => [f.x, f.z, f.yaw, f.hp, f.stamina, f.action])
  const { order } = field(actors, seed)
  assert.deepEqual(actors.map(f => [f.x, f.z, f.yaw, f.hp, f.stamina, f.action]), positions)
  assert.equal(order(actors[0]).target, null)
  for (const f of actors.slice(1)) {
    const o = order(f)
    assert.ok(o.target && opposed(f, o.target))
    assert.ok(o.advancing && o.speed > 0 && (o.z - f.z) * f.z < 0)
    assert.ok(Math.hypot(o.x, o.z) <= RADIUS - BODY_RADIUS + 1e-6)
  }
  return actors.map(f => ({ ...order(f), target: order(f).target?.id, origin: f.x }))
}

test('two ranks keep lanes while the three armies approach differently', () => {
  const legion = opening('guard')
  const ash = opening('heavy')
  const court = opening('captain')
  assert.deepEqual(legion, opening('guard'))
  assert.notDeepEqual(legion, opening('guard', 9816))
  assert.equal(new Set(legion.slice(12).map(o => o.speed)).size, 1)
  assert.ok(legion.slice(12).every(o => o.origin === o.x && !o.flank))
  assert.ok(new Set(legion.slice(12).map(o => o.target)).size >= 10)
  assert.ok(new Set(legion.slice(1, 12).map(o => o.target)).size >= 10)
  assert.ok(ash[14].speed > ash[12].speed && ash[12].x > ash[12].origin)
  assert.ok(court[12].flank && court[12].x < court[12].origin)
  assert.ok(court[17].flank && court[17].x > court[17].origin)
  assert.ok(court[12].speed > court[14].speed)
  assert.ok(new Set(legion.slice(1, 12).map(o => o.speed)).size > 6)
})

test('a crowded duel rotates turns, protects a stagger and leaves another fight open', () => {
  const player = fighter(0, 'rider', 0, 0)
  const crowd = [fighter(12, 'guard', 0, -1.4), fighter(13, 'guard', -1.4, 0),
    fighter(14, 'guard', 1.4, 0), fighter(15, 'guard', 0, 1.4)]
  const rider = fighter(1, 'rider', 10, 0)
  const guard = fighter(16, 'guard', 10, -1.4)
  const { order, step } = field([player, rider, ...crowd, guard])
  const seen = new Set<number>()
  for (let i = 0; i < 600; i++) {
    const turn = crowd.filter(f => order(f).mayAttack)
    assert.equal(turn.length, 1)
    assert.equal(order(turn[0]).target, player)
    seen.add(turn[0].id)
    assert.ok(order(guard).mayAttack && order(rider).mayAttack)
    step()
  }
  assert.equal(seen.size, crowd.length)
  const first = crowd.find(f => order(f).mayAttack)!
  first.strike('thrust')
  for (let i = 0; i < 80; i++) {
    step()
    assert.ok(crowd.every(f => !order(f).mayAttack))
    assert.ok(order(guard).mayAttack)
  }
  player.stagger(0.67)
  step(60)
  assert.ok(crowd.every(f => !order(f).mayAttack))
  step(25)
  assert.equal(crowd.filter(f => order(f).mayAttack).length, 1)
  assert.ok(!order(first).mayAttack)
})

test('a reserve takes a fallen ally’s place immediately and avoids a hidden target', () => {
  const rider = fighter(1, 'rider', 0, 1)
  const first = fighter(12, 'guard', 0, -0.5)
  const second = fighter(13, 'guard', -1, -1.6)
  const { order, step } = field([second, rider, first])
  assert.ok(order(first).mayAttack && !order(second).mayAttack)
  assert.ok(order(second).flank)
  first.die()
  step()
  assert.equal(order(first).target, null)
  assert.equal(order(first).speed, 0)
  assert.ok(order(second).mayAttack)
  rider.burrow(0, 2)
  step(20)
  assert.ok(rider.submerged && !order(second).mayAttack)
  rider.die()
  step()
  assert.equal(order(second).target, null)
  assert.equal(order(second).speed, 0)
})

test('a committed strike cannot turn onto a replacement when its mark dies', () => {
  const target = fighter(1, 'rider', 0, 1)
  const spare = fighter(2, 'rider', -3, 1)
  const guard = fighter(12, 'guard', 0, -0.5)
  const { order, step } = field([target, spare, guard])
  assert.equal(order(guard).target, target)
  guard.strike('overhead')
  target.die()
  step(40)
  assert.equal(order(guard).target, null)
  assert.ok(!order(guard).mayAttack)
  step(145)
  assert.equal(order(guard).target, spare)
  assert.ok(order(guard).mayAttack)
})

test('a counter waits for a friendly thrust to clear the same defender', () => {
  const rider = fighter(0, 'rider', 0, 0)
  const guard = fighter(12, 'guard', -0.7, -1.35)
  const partner = fighter(13, 'guard', 0.7, -1.35)
  const { order, step } = field([rider, guard, partner])
  const [lead, second] = order(guard).mayAttack ? [guard, partner] : [partner, guard]
  lead.strike('thrust')
  rider.bladeClash = { attack: 'cut', phaseT: 0.3 }
  second.riposte = 0.58
  step()
  assert.equal(order(second).mayAttack, false)
  lead.stagger(0.4)
  step()
  assert.ok(order(second).mayAttack)
})

test('the front rank carries a clear approach through nearby fighting', () => {
  const player = fighter(0, 'rider', 0, 5.5)
  const ally = fighter(1, 'rider', 2.4, 5.8)
  const lead = fighter(12, 'heavy', 0, -5.0)
  const file = fighter(13, 'heavy', 2, -5.1)
  const { step, order } = field([player, ally, lead, file])
  assert.equal(order(lead).target, player)
  lead.z = 2.05
  file.z = -1.3
  ally.x = 1.65
  ally.z = 0.75
  step(25)
  assert.equal(order(lead).target, player)
  assert.equal(order(file).target, ally)
  assert.ok(!order(lead).advancing)
})

test('a long wait gives every equally placed reserve a turn around a lone survivor', () => {
  const player = fighter(0, 'rider', 0, 0)
  const guards = Array.from({ length: 12 }, (_, i) => {
    const a = i * Math.PI / 6
    return fighter(i + 12, 'guard', 2.2 * Math.cos(a), 2.2 * Math.sin(a))
  })
  const { step, licensed } = field([player, ...guards])
  const seen = new Set<number>()
  for (let i = 0; i < 12 * 120; i++) {
    const turn = licensed()
    assert.equal(turn.length, 1)
    seen.add(turn[0].id)
    step()
  }
  assert.equal(seen.size, guards.length)
})

test('a free reserve crosses to cover a wounded ally facing a windup', () => {
  const left = fighter(1, 'rider', -2.4, 1.4)
  const right = fighter(2, 'rider', 2.4, 1.4)
  const reserve = fighter(3, 'rider', 0.1, 1.8)
  const west = fighter(12, 'heavy', -2.4, 0)
  const east = fighter(13, 'heavy', 2.4, 0)
  const { order, step } = field([left, right, reserve, west, east])
  assert.equal(order(reserve).target, east)
  reserve.z = 3.5
  left.hp = 8
  west.strike('overhead')
  step(24)
  assert.equal(order(reserve).target, west)
  assert.ok(order(reserve).flank && !order(reserve).mayAttack)
  assert.equal(order(right).target, east)
})

test('a nearby rider breaking through a busy line draws one free defender, then can disappear under it', () => {
  const p = fighter(0, 'rider', 0, 8)
  const left = fighter(1, 'rider', -1.4, .98)
  const right = fighter(2, 'rider', 1.4, .98)
  const a = fighter(12, 'guard', -1.4, 0)
  const b = fighter(13, 'guard', 1.4, 0)
  const { step, order } = field([p, left, right, a, b])
  assert.equal(order(a).target, left)
  assert.equal(order(b).target, right)
  p.x = .15
  p.z = -.7
  p.vz = -5
  a.strike('thrust')
  step(22)
  assert.equal(order(a).target, left, 'a live blade cannot be reassigned')
  assert.equal(order(b).target, p, 'both defenders ignored a breakthrough')
  assert.ok(order(b).mayAttack)
  p.burrow(0, 2)
  step(26)
  assert.ok(p.submerged)
  assert.ok(![a, b].some(f => order(f).target === p && order(f).mayAttack))
})
