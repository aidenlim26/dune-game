import assert from 'node:assert/strict'
import test from 'node:test'
import { STEP, type CombatEvent, type Kind } from '../src/shared.ts'
import { resolve, separate } from '../src/combat/contact.ts'
import { Fighter } from '../src/combat/fighter.ts'
import { BURROW_COST, BURROW_TIME, MOVES } from '../src/combat/moves.ts'
import { Wing } from '../src/combat/wing.ts'

function drill(random = () => 0.5) {
  const actors: Fighter[] = []
  const wings: Wing[] = []
  const events: (CombatEvent & { time: number })[] = []
  let tick = 0
  const emit = (e: CombatEvent) => events.push({ ...e, time: tick * STEP })
  function add(id: number, kind: Kind, x: number, z: number) {
    const f = new Fighter(id, kind, x, z, kind === 'rider' ? 0 : Math.PI, 'veteran', emit)
    actors.push(f)
    if (id === 1 || id === 2) wings.push(new Wing(f, id === 1 ? -1 : 1, random))
    return f
  }
  function run(steps: number, move?: () => void) {
    for (let i = 0; i < steps; i++) {
      tick++
      for (const a of actors) a.begin(STEP, false, true)
      move?.()
      for (const wing of wings) wing.tick(STEP, tick * STEP, actors)
      for (const a of actors) a.integrate(STEP)
      separate(actors)
      for (const a of actors) a.measure(STEP)
      resolve(actors, emit)
    }
  }
  return { add, run, events }
}

test('the wings surface on separate flanks, then use different cuts against real bodies', () => {
  const { add, run, events } = drill()
  const player = add(0, 'rider', 0, 5)
  const left = add(1, 'rider', -2.8, 4.3)
  const right = add(2, 'rider', 2.8, 4.3)
  const captain = add(3, 'captain', 0, -0.8)
  const west = add(4, 'heavy', -3.1, -1.45)
  const east = add(5, 'heavy', 3.1, -1.45)
  add(6, 'guard', -5.3, -2.25)
  add(7, 'guard', 5.3, -2.25)
  run(60)
  assert.ok(left.submerged && right.submerged)
  for (const f of [left, right]) assert.equal(f.stamina, f.maxStamina - BURROW_COST)
  run(80)
  const dives = events.filter(e => e.type === 'burrow')
  const exits = events.filter(e => e.type === 'emerge')
  assert.deepEqual(dives.map(e => e.source), [1, 2])
  assert.deepEqual(exits.map(e => e.source), [1, 2])
  const offset = exits[1].time - exits[0].time
  assert.ok(offset > 0.1 && offset < 0.32)
  assert.ok(exits[0].x < -2.5 && exits[1].x > 2.5)
  exits.forEach((e, i) => assert.ok(Math.abs(e.time - dives[i].time - BURROW_TIME) < STEP))
  assert.equal(west.hp, west.maxHp - MOVES.rise.damage)
  assert.equal(east.hp, east.maxHp, 'a stationary target was hit beyond the second blade')
  run(460)
  const sweep = events.find(e => e.source === 1 && e.type === 'windup' && e.attack === 'sweep')
  const rise = MOVES.rise
  assert.ok(sweep)
  const elapsed = sweep.time - exits[0].time
  assert.ok(elapsed >= rise.windup + rise.active + rise.recover * 0.46)
  assert.ok(elapsed < rise.windup + rise.active + rise.recover, 'lost the opening for a combo')
  const cuts = (id: number) => events.filter(e => e.type === 'hit' && e.source === id).map(e => e.attack)
  assert.deepEqual(cuts(1).slice(0, 3), ['rise', 'sweep', 'cut'])
  assert.deepEqual(cuts(2).slice(0, 2), ['collar', 'reverse'])
  assert.deepEqual([player.x, player.z, player.hp, captain.hp], [0, 5, player.maxHp, captain.maxHp])
})

test('a closing defender can run into the second rise or stop short of its edge', () => {
  function approach(seed: number) {
    const { add, run, events } = drill(() => seed)
    add(2, 'rider', 2.8, 4.3)
    const defender = add(5, 'heavy', 3.1, -1.45)
    run(135, () => { if (defender.ready) defender.velocity(0, 1.1) })
    return events
  }
  const close = approach(0.1)
  assert.deepEqual(close, approach(0.1))
  assert.ok(close.some(e => e.type === 'hit' && e.attack === 'rise' && e.target === 5))
  assert.ok(!approach(0.9).some(e => e.type === 'hit'))
})

test('a defender can leave the committed dive, and the wings leave the captain for the player', () => {
  const { add, run, events } = drill()
  add(0, 'rider', 0, 5)
  const wing = add(1, 'rider', -2.8, 4.3)
  const captain = add(3, 'captain', 0, -0.8)
  const guard = add(4, 'guard', -3, -1.3)
  run(20)
  guard.roll(Math.PI / 2)
  run(120)
  assert.equal(guard.hp, guard.maxHp, 'the sand dive followed a sidestep')
  assert.ok(wing.x > -4)
  guard.die()
  run(1200)
  assert.equal(captain.hp, captain.maxHp)
  assert.deepEqual(events.filter(e => e.type === 'windup').map(e => e.attack), ['rise'])
  assert.equal(events.filter(e => e.type === 'burrow').length, 1)
})

test('only one wing engages a shared target, and the survivor takes over after a fall', () => {
  const { add, run, events } = drill()
  add(0, 'rider', 0, 5)
  const left = add(1, 'rider', -2.8, 4.3)
  add(2, 'rider', 2.8, 4.3)
  const foe = add(4, 'heavy', -3.1, -1.45)
  run(120)
  assert.deepEqual(events.filter(e => e.type === 'burrow').map(e => e.source), [1])
  left.die()
  run(480)
  assert.equal(foe.hp, 0)
  assert.equal(events.find(e => e.type === 'death')?.source, 2)
  assert.equal(left.action, 'dead')
  assert.equal(events.filter(e => e.type === 'burrow').length, 1)
})

test('a wing yields a close duel, makes room and attacks after the player moves away', () => {
  const { add, run, events } = drill()
  const player = add(0, 'rider', -2, 0)
  const wing = add(1, 'rider', -3, 0)
  const guard = add(4, 'guard', -2, -1.3)
  run(120)
  assert.equal(events.length, 0)
  assert.ok(Math.hypot(wing.x - player.x, wing.z - player.z) > 2.5)
  player.roll(Math.PI)
  run(200)
  assert.ok(guard.hp < guard.maxHp)
})

test('an exhausted wing backs away and rebuilds stamina before spending it', () => {
  const { add, run, events } = drill()
  const wing = add(1, 'rider', -3, 0)
  const heavy = add(4, 'heavy', -3, -1.3)
  wing.spend(94)
  run(120)
  assert.ok(Math.hypot(wing.x - heavy.x, wing.z - heavy.z) > 2)
  assert.equal(events.length, 0)
  run(180)
  assert.equal(events.find(e => e.type === 'windup')?.attack, 'sweep')
  assert.ok(wing.stamina >= 38 - MOVES.sweep.cost)
})

test('the right wing reads a visible windup once, holds the line and counters a blocked cut', () => {
  let decisions = 0
  const { add, run, events } = drill(() => { decisions++; return 0 })
  const wing = add(2, 'rider', 3, 0)
  const guard = add(5, 'guard', 3, -2.1)
  guard.strike('cut')
  run(20)
  assert.equal(wing.action, 'idle')
  run(20)
  assert.equal(wing.action, 'guard')
  assert.equal(decisions, 1)
  run(110)
  assert.ok(events.some(e => e.type === 'block' && e.target === wing.id))
  assert.ok(events.some(e => e.type === 'hit' && e.target === guard.id && !e.riposte))
  assert.equal(wing.hp, wing.maxHp)
})
