import assert from 'node:assert/strict'
import test from 'node:test'
import { RADIUS, STEP, type Army, type Input } from '../src/shared.ts'
import { Fighter } from '../src/combat/fighter.ts'
import { Formation } from '../src/combat/formation.ts'
import { createMatch } from '../src/combat/index.ts'
import { BODY_RADIUS } from '../src/combat/moves.ts'
import { War } from '../src/combat/war.ts'

const idle: Input = {
  right: 0, forward: 0, yaw: 0, sprint: false, guard: false, cut: false, holdCut: false,
  thrust: false, overhead: false, kick: false, evade: false, burrow: false,
}
const distance = (a: Fighter, b: Fighter) => Math.hypot(a.x - b.x, a.z - b.z)

function battle(kind: Army) {
  const m = createMatch('war', 'veteran', 17419, kind)
  assert.ok(m instanceof War)
  return m
}

test('a rider arriving behind the player takes the open shoulder on its own side', () => {
  for (const side of [-1, 1]) {
    const player = new Fighter(0, 'rider', 0, 0, 0, 'veteran', () => {})
    const rear = new Fighter(1, 'rider', side * 0.4, 4.5, 0, 'veteran', () => {})
    const foe = new Fighter(12, 'guard', 0, -1.4, Math.PI, 'veteran', () => {})
    const formation = new Formation([player, rear, foe], () => 0.5)
    formation.update(STEP, STEP)
    const order = formation.order(rear)
    assert.equal(order.target, foe)
    assert.ok(order.x * side > 1.85 && order.z < rear.z && order.speed > 0, 'path cuts through the player')
  }
})

test('a free rider peels away from the player’s duel when another opponent comes within reach', () => {
  const player = new Fighter(0, 'rider', 0, 0, 0, 'veteran', () => {})
  const ally = new Fighter(1, 'rider', 1, 1, 0, 'veteran', () => {})
  const lead = new Fighter(12, 'guard', 0, -1.4, Math.PI, 'veteran', () => {})
  const wing = new Fighter(13, 'guard', 9, -1.4, Math.PI, 'veteran', () => {})
  const formation = new Formation([player, ally, lead, wing], () => 0.5)
  formation.update(STEP, STEP)
  assert.equal(formation.order(ally).target, lead)
  wing.x = 4.9
  for (let i = 2; i <= 22; i++) formation.update(STEP, i * STEP)
  assert.equal(formation.order(lead).target, player)
  assert.equal(formation.order(ally).target, wing)
  assert.ok(formation.order(ally).mayAttack)
})

test('a reserve stepping out can take over immediately or stop on the last death', () => {
  for (const wiped of [false, true]) {
    const player = new Fighter(0, 'rider', 0, 0, 0, 'veteran', () => {})
    const lead = new Fighter(12, 'guard', 0, -1.3, Math.PI, 'veteran', () => {})
    const other = new Fighter(13, 'guard', -1.8, -1.5, Math.PI, 'veteran', () => {})
    const reserve = new Fighter(14, 'guard', 1.8, -1.5, Math.PI, 'veteran', () => {})
    const formation = new Formation([player, lead, other, reserve], () => 0.5)
    formation.update(STEP, STEP)
    const order = formation.order(reserve)
    assert.equal(order.target, null)
    assert.ok(!order.mayAttack && order.speed > 0 && Math.hypot(order.x, order.z) > 3)
    if (wiped) player.die()
    else { lead.die(); other.die() }
    formation.update(STEP, 2 * STEP)
    assert.equal(order.target, wiped ? null : player)
    assert.equal(order.mayAttack, !wiped)
    assert.equal(order.speed > 0, !wiped)
  }
})

test('both rear ranks press forward on the open flanks before contact', () => {
  for (const kind of ['guard', 'heavy', 'captain'] as const) {
    const m = battle(kind)
    const rear = m.actors.filter(f => Math.abs(f.z) >= 7).map(f => ({ f, z: f.z }))
    for (let i = 0; i < 45; i++) m.step(4 * STEP, idle)
    for (const { f, z } of rear) {
      assert.ok((z - f.z) * Math.sign(z) > 2, `${kind} rear file ${f.id} stayed back`)
    }
  }
})

test('reserves reach the last fight without piling into sword range or blocking the player', () => {
  for (const scene of ['centre', 'rim', 'lone player']) {
    const m = battle('guard')
    const riders = m.actors.slice(1, 12), army = m.actors.slice(12)
    const alone = scene === 'lone player'
    const defender = alone ? m.player : army[0]
    const attackers = alone ? army : riders
    for (const f of alone ? riders : army.slice(1)) f.die()
    if (!alone) {
      defender.z = scene === 'rim' ? -14 : 0
      m.player.z = defender.z + 1.55
    }
    const arrived = new Set<number>(), striking = new Set<number>()
    let samples = 0, close = 0, feet = 0, hits = 0
    for (let i = 0; i < 300 && m.status === 'playing'; i++) {
      m.step(4 * STEP, idle)
      for (const e of m.events) {
        if (e.type === 'windup' && attackers.includes(m.actors[e.source])) striking.add(e.source)
        if (e.damage && e.target === defender.id) hits++
      }
      if (m.time < 4.5) continue
      samples++
      for (const f of attackers) {
        assert.ok(Math.hypot(f.x, f.z) <= RADIUS - BODY_RADIUS + 1e-6)
        const d = distance(f, defender)
        if (d < 6.25) arrived.add(f.id)
        if (f.hp > 0 && d < 2.85) close++
        if (!alone && f.hp > 0 && distance(f, m.player) < 2) feet++
      }
    }
    assert.equal(arrived.size, attackers.length, scene)
    assert.ok(hits >= 3 && striking.size >= 3, `${scene} stalled or did not rotate attackers`)
    assert.ok(close / samples < 2.5, `${scene} averaged ${close / samples} close attackers`)
    assert.ok(feet / samples < 1, `${scene} averaged ${feet / samples} riders at the player's feet`)
  }
})
