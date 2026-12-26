import assert from 'node:assert/strict'
import test from 'node:test'
import { STEP, type CombatEvent, type Difficulty, type Kind, type Rank } from '../src/shared.ts'
import { resolve, separate } from '../src/combat/contact.ts'
import { Fighter } from '../src/combat/fighter.ts'
import type { Order } from '../src/combat/orders.ts'
import { Soldier } from '../src/combat/soldier.ts'

function drill(random = () => 0.5, difficulty: Difficulty = 'veteran') {
  const actors: Fighter[] = []
  const troops: { soldier: Soldier; order: Order }[] = []
  const events: (CombatEvent & { time: number })[] = []
  let step = 0
  const emit = (e: CombatEvent) => events.push({ ...e, time: step * STEP })
  function add(id: number, kind: Kind, x: number, z: number, rank: Rank = 0) {
    const f = new Fighter(id, kind, x, z, kind === 'rider' ? 0 : Math.PI, difficulty, emit,
      { rank, force: 1, hp: 100 })
    actors.push(f)
    return f
  }
  function enlist(f: Fighter, target: Fighter, overrides: Partial<Order> = {}) {
    const order = { target, x: target.x, z: target.z, speed: 3.5, mayAttack: true,
      advancing: false, flank: false, ...overrides }
    troops.push({ soldier: new Soldier(f, random), order })
    return order
  }
  function run(count: number) {
    for (let i = 0; i < count; i++) {
      step++
      for (const a of actors) a.begin(STEP, false, true)
      for (const { soldier, order } of troops) soldier.tick(STEP, step * STEP, actors, order)
      for (const a of actors) a.integrate(STEP)
      separate(actors)
      for (const a of actors) a.measure(STEP)
      resolve(actors, emit)
    }
  }
  return { add, enlist, run, events }
}

test('a Legion file levels its points in step, waits for permission and opens with a thrust', () => {
  const { add, enlist, run, events } = drill()
  const foe = add(0, 'rider', 0, 5)
  const guard = add(12, 'guard', 0, -5)
  const order = enlist(guard, foe, { advancing: true, mayAttack: false })
  run(53)
  assert.equal(guard.level, 0)
  run(30)
  assert.ok(guard.level! > 0 && guard.level! < 1)
  run(37)
  assert.equal(guard.level, 1)
  assert.ok(guard.drill! > 0.95)
  assert.ok(guard.z > -5 && guard.z < -3)
  order.advancing = false
  run(360)
  assert.equal(events.length, 0)
  order.mayAttack = true
  run(145)
  assert.equal(events[0].attack, 'thrust')
  assert.ok(events.some(e => e.type === 'hit' && e.target === foe.id))
})

test('opening dives need permission, respect rider cooldowns and surface once in staggered lanes', () => {
  const { add, enlist, run, events } = drill(() => 0)
  const riders: Fighter[] = []
  for (let i = 1; i <= 5; i++) {
    const x = (i - 3) * 3
    const rider = add(i, 'rider', x, 3)
    riders.push(rider)
    const foe = add(11 + i, 'guard', x, -3)
    enlist(rider, foe, { speed: 0, mayAttack: i > 1 })
  }
  run(260)
  const dives = events.filter(e => e.type === 'burrow')
  const exits = events.filter(e => e.type === 'emerge')
  assert.deepEqual(dives.map(e => e.source), [2, 3, 4])
  assert.deepEqual(exits.map(e => e.source), dives.map(e => e.source))
  for (const [i, e] of exits.entries()) {
    if (i) assert.ok(e.time - exits[i - 1].time > 0.18 && e.time - exits[i - 1].time < 0.35)
    assert.ok(riders[e.source - 1].sandCooldown > 0)
  }
  assert.deepEqual(events.filter(e => e.type === 'hit' && e.attack === 'rise').map(e => e.source), [2, 3, 4])
  assert.equal(riders[0].sandCooldown, 0)
})

test('rank, difficulty and the visible windup affect the time to defend', () => {
  function delay(difficulty: Difficulty, rank: Rank) {
    const { add, enlist, run } = drill(() => 0, difficulty)
    const rider = add(0, 'rider', 0, 0)
    const captain = add(12, 'captain', 0, -1.5, rank)
    enlist(captain, rider, { mayAttack: false, speed: 0 })
    rider.strike('sweep')
    for (let i = 1; i < 40; i++) {
      run(1)
      if (captain.action === 'guard') return i
    }
    assert.fail('no defence against a visible sweep')
  }
  assert.ok(delay('master', 2) < delay('master', 0))
  assert.ok(delay('master', 0) < delay('recruit', 0))
  const { add, enlist, run } = drill(() => 0)
  const rider = add(0, 'rider', 0, 0)
  const captain = add(12, 'captain', 0, -1.5, 2)
  enlist(captain, rider, { mayAttack: false, speed: 0 })
  rider.strike('cut')
  run(4)
  rider.guard(true)
  run(30)
  assert.equal(captain.action, 'idle', 'a cancelled cut was parried')
})

test('Court blades parry on a read and use the earned riposte only on their turn', () => {
  for (const mayAttack of [true, false]) {
    const { add, enlist, run, events } = drill(() => 0)
    const rider = add(0, 'rider', 0, 0)
    const captain = add(12, 'captain', 0, -1.45, 2)
    enlist(captain, rider, { mayAttack, speed: 0 })
    rider.strike('cut')
    run(110)
    assert.ok(events.some(e => e.type === 'parry' && e.target === captain.id))
    assert.equal(captain.hp, captain.maxHp)
    assert.equal(events.some(e => e.type === 'windup' && e.source === captain.id), mayAttack)
    assert.equal(events.some(e => e.type === 'hit' && e.riposte && e.target === rider.id), mayAttack)
  }
})

test('a heavy breaks a held guard, while a mobile soldier evades pressure even off turn', () => {
  const { add, enlist, run, events } = drill(() => 0)
  const rider = add(2, 'rider', 0, 0)
  const heavy = add(12, 'heavy', 0, -1.3)
  rider.guard(true)
  run(52)
  enlist(heavy, rider)
  const captain = add(13, 'captain', 5, -1.4)
  const second = add(1, 'rider', 5, 0)
  enlist(captain, second, { mayAttack: false })
  second.strike('overhead')
  run(115)
  assert.ok(events.some(e => e.type === 'break' && e.source === heavy.id && e.attack === 'kick'))
  assert.ok(events.some(e => e.type === 'roll' && e.source === captain.id))
  assert.equal(captain.hp, captain.maxHp)
  assert.equal(captain.sequence, 0)
})

test('an exhausted soldier backs out, regains a reserve and leaves the fallen alone', () => {
  const { add, enlist, run, events } = drill()
  const foe = add(0, 'rider', 0, 0)
  const guard = add(12, 'guard', 0, -1.22)
  enlist(guard, foe, { speed: 1.55 })
  guard.spend(96)
  run(120)
  assert.equal(events.length, 0)
  assert.ok(guard.z < -1.95 && guard.stamina > 15)
  run(205)
  assert.ok(events.some(e => e.type === 'hit' && e.source === guard.id))
  foe.die()
  const sequence = guard.sequence
  run(250)
  assert.equal(guard.sequence, sequence)
  guard.die()
  const before = [guard.yaw, guard.drill, guard.level, guard.stamina]
  run(240)
  assert.deepEqual([guard.yaw, guard.drill, guard.level, guard.stamina], before)
  assert.equal(guard.action, 'dead')
})

test('a stale order cannot reveal a submerged rider or draw a soldier toward a corpse', () => {
  const { add, enlist, run } = drill()
  const rider = add(0, 'rider', 0, 1)
  const guard = add(12, 'guard', 0, -2)
  rider.burrow(-Math.PI / 2, 4)
  run(35)
  assert.ok(rider.submerged)
  enlist(guard, rider, { x: rider.x, z: rider.z })
  run(24)
  assert.deepEqual([guard.yaw, guard.x, guard.z], [Math.PI, 0, -2])
  rider.die()
  run(80)
  assert.deepEqual([guard.yaw, guard.x, guard.z, guard.sequence], [Math.PI, 0, -2, 0])
})

test('a support file follows its destination within the order speed limit and yields to the player', () => {
  const { add, enlist, run } = drill()
  const player = add(0, 'rider', 0, 1)
  const rider = add(1, 'rider', 1, 1)
  const guard = add(12, 'guard', 0, -8)
  enlist(rider, guard, { x: 1, z: -6, speed: 1.1, mayAttack: false })
  for (let i = 0; i < 120; i++) {
    run(1)
    assert.ok(Math.hypot(rider.vx, rider.vz) <= 1.1 + 1e-6)
  }
  assert.ok(rider.z < 0.2 && rider.x > 1)
  assert.deepEqual([player.x, player.z, rider.sequence], [0, 1, 0])
})

test('a regular block pays stamina and the soldier can answer when a turn opens', () => {
  const { add, enlist, run, events } = drill(() => 0.18)
  const rider = add(0, 'rider', 0, 0)
  const guard = add(12, 'guard', 0, -1.4)
  const order = enlist(guard, rider, { speed: 0, mayAttack: false })
  rider.strike('cut')
  run(38)
  assert.ok(events.some(e => e.type === 'block' && e.target === guard.id))
  assert.ok(guard.stamina < guard.maxStamina)
  assert.equal(guard.riposte, 0)
  assert.equal(guard.sequence, 0)
  order.mayAttack = true
  run(120)
  assert.ok(events.some(e => e.type === 'hit' && e.source === guard.id && !e.riposte))
})

test('committed thrusts cannot pivot to a new opponent or track a late dodge', () => {
  const { add, enlist, run, events } = drill()
  const rider = add(0, 'rider', 0, 0)
  const other = add(1, 'rider', 1.6, -2.1)
  const guard = add(12, 'guard', 0, -2.1)
  const order = enlist(guard, rider, { speed: 0 })
  run(32)
  assert.equal(guard.attack, 'thrust')
  const yaw = guard.yaw
  rider.roll(Math.PI / 2)
  order.target = other
  run(84)
  assert.equal(guard.yaw, yaw)
  assert.ok(events.some(e => e.type === 'swing' && e.source === guard.id))
  assert.ok(!events.some(e => e.type === 'hit'))
})
