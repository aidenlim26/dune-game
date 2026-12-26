import assert from 'node:assert/strict'
import test from 'node:test'
import type { Attack, CombatEvent, Kind } from '../src/shared.ts'
import { STEP } from '../src/shared.ts'
import { resolve, separate } from '../src/combat/contact.ts'
import { Fighter } from '../src/combat/fighter.ts'
import { MOVES } from '../src/combat/moves.ts'
import { offset } from '../src/combat/geometry.ts'

// Isolate blade geometry from AI choices while running the real action clocks,
// root movement, arena contacts and collision resolution at gameplay cadence.
function drill() {
  const bodies: Fighter[] = []
  const events: CombatEvent[] = []
  const emit = (event: CombatEvent) => events.push(event)
  function add(kind: Kind, x: number, z: number, yaw = Math.PI) {
    const body = new Fighter(bodies.length, kind, x, z, yaw, 'veteran', emit)
    bodies.push(body)
    return body
  }
  const player = add('rider', 0, 0, 0)
  function step(held = false) {
    for (const a of bodies) a.begin(STEP, a === player && held, true)
    for (const a of bodies) a.integrate(STEP)
    separate(bodies)
    for (const a of bodies) a.measure(STEP)
    resolve(bodies, emit)
  }
  function release(attack: Attack) {
    player.strike(attack)
    for (let i = 0; i < 150 && player.action === 'attack'; ++i) step()
  }
  return { add, player, step, events, release }
}

test('cuts cross both shoulders in opposite orders, without duplicate or rear hits', () => {
  for (const attack of ['cut', 'backcut'] as const) {
    const drillSet = drill()
    const left = drillSet.add('guard', -0.88, -1.19)
    const right = drillSet.add('guard', 0.88, -1.19)
    const rear = drillSet.add('guard', 0, 1)
    drillSet.release(attack)
    const order = drillSet.events.filter(e => e.type === 'hit').map(e => e.target)
    assert.deepEqual(order, attack === 'cut' ? [right.id, left.id] : [left.id, right.id])
    assert.equal(rear.hp, rear.maxHp)
    assert.ok(left.x < -0.88 && right.x > 0.88, 'the two targets recoil in different directions')
  }
})

test('facing the attacker stops the blade and protects the next target, turning away exposes both', () => {
  for (const facing of [true, false]) {
    const field = drill()
    const blocker = field.add('guard', 0.88, -1.19, facing ? Math.PI : 0)
    const second = field.add('guard', -0.88, -1.19)
    blocker.guard(true, false)
    field.release('cut')
    assert.equal(blocker.hp === blocker.maxHp, facing)
    assert.equal(second.hp === second.maxHp, facing)
    assert.equal(field.events.some(e => e.type === 'block'), facing)
    assert.equal(blocker.stamina < blocker.maxStamina, facing)
  }
})

test('a timed roll evades the whole sweep, but the startup remains vulnerable', () => {
  for (const start of [12, 32]) {
    const { player, add, step, events } = drill()
    const foe = add('heavy', 0, -1.22)
    player.strike('cut')
    for (let i = 0; i < 75; ++i) {
      if (i === start) foe.roll(Math.PI)
      step()
    }
    assert.equal(events.some(e => e.type === 'hit'), start === 32)
  }
})

test('the overhead must descend before it can hit even at very close range', () => {
  const { player, add, step, events } = drill()
  add('heavy', 0, -0.92)
  player.strike('overhead')
  for (let i = 0; i < 85; ++i) {
    step()
    if (events.some(e => e.type === 'hit')) {
      assert.equal(player.phase, 'active')
      assert.ok(player.phaseT >= 0.25 && player.phaseT <= 0.57, `impact at ${player.phaseT}`)
      return
    }
  }
  assert.fail('overhead never connected')
})

test('holding a cut into a charged swing cannot rewind the animation clock', () => {
  const { player, step } = drill()
  player.strike('cut', { holdCut: true })
  let previous = 0
  for (let i = 0; i < 120; ++i) {
    step(true)
    if (player.action !== 'attack') break
    assert.ok(player.progress >= previous, `progress rewound from ${previous} to ${player.progress}`)
    previous = player.progress
  }
  assert.ok(previous > 0.85)
})

test('a charge timed into recovery punishes a missed kick more than a neutral hit', () => {
  const damage = (opening: boolean) => {
    const { player, add, step, events } = drill()
    const target = add('heavy', 0, opening ? -2.35 : -1.99)
    if (opening) target.strike('kick')
    for (let i = 0; i < 33; ++i) step()
    player.strike('cut', { holdCut: true })
    for (let i = 0; i < 92; ++i) step(true)
    return events.find(e => e.type === 'hit' && e.source === 0 && e.attack === 'heavy')?.damage
  }
  assert.equal(damage(false), 62)
  assert.equal(damage(true), 74)
})

test('walking into a planted guard stops the walker without sliding the guard across the sand', () => {
  const { player, add } = drill()
  const guard = add('heavy', 0, -1.35)
  guard.guard(true, false)
  for (let i = 0; i < 90; ++i) {
    player.begin(STEP, false, true)
    guard.begin(STEP, false, true)
    player.velocity(0, -4.25)
    player.integrate(STEP)
    guard.integrate(STEP)
    separate([player, guard])
    player.measure(STEP)
  }
  assert.ok(Math.abs(guard.z + 1.35) < 0.001)
  assert.ok(Math.abs(player.vz) < 0.01)
})

test('each guarded strike predicts a local crossing and freezes both blade poses at that same point', () => {
  for (const attack of ['cut', 'backcut', 'sweep', 'collar', 'reverse', 'thrust', 'overhead', 'heavy'] as const) {
    for (const timed of [false, true]) {
      for (const yaw of [-2.81, -0.78, 0, 2.97]) {
        const { player, add, step, events } = drill()
        player.yaw = yaw
        const at = offset(0, attack === 'reverse' ? 1.28 : 1.7, yaw)
        const foe = add('captain', at.x, at.z, yaw + Math.PI)
        if (!timed) foe.guard(true, false)
        player.strike(attack)
        let anticipated = false
        let crossed = false
        for (let i = 0; i < 120; ++i) {
          if (timed && player.phase === 'windup' && player.releaseIn < 0.055) foe.guard(true)
          step()
          const point = foe.guardIntercept
          const event = events.find(e => e.target === foe.id)
          if (!event) {
            if (point) {
              assert.ok(point.timeToImpact > 0 && point.timeToImpact <= 0.16)
              assert.equal(point.attack, attack)
              anticipated = true
            }
            continue
          }
          assert.equal(event.type, timed ? 'parry' : 'block')
          assert.ok(anticipated && point)
          assert.equal(point.timeToImpact, 0)
          assert.equal(player.bladeClash?.attack, attack)
          assert.equal(player.action, timed ? 'stagger' : 'attack')
          const delta = offset(point.x, -point.z, foe.yaw)
          assert.ok(Math.abs(event.x - foe.x - delta.x) < 1e-9)
          assert.ok(Math.abs(event.z - foe.z - delta.z) < 1e-9)
          assert.equal(event.y, point.y)
          step()
          assert.equal(foe.guardIntercept?.timeToImpact, -STEP)
          assert.equal(point.timeToImpact, 0, 'a stored contact was mutated after the impact')
          for (let frame = 0; frame < 24; ++frame) step()
          assert.equal(foe.guardIntercept, undefined)
          for (let frame = 0; frame < 80; ++frame) step()
          assert.equal(player.bladeClash, undefined)
          assert.equal(events.filter(e => e.target === foe.id).length, 1)
          crossed = true
          break
        }
        assert.ok(crossed, attack + ' did not meet the raised blade')
      }
    }
  }
})

test('the guard drops a forecast immediately if the attacker feints or turns away', () => {
  for (const feint of [false, true]) {
    const { player, add, step } = drill()
    const foe = add('guard', 0, -1.38)
    foe.guard(true, false)
    player.strike('cut')
    for (let i = 0; i < 26 && !foe.guardIntercept; ++i) step()
    assert.ok(foe.guardIntercept)
    if (feint) {
      assert.ok(player.canFeint)
      player.guard(true)
    } else player.yaw = Math.PI
    step()
    assert.equal(foe.guardIntercept, undefined)
    assert.equal(foe.action, 'guard')
    assert.equal(foe.stamina, foe.maxStamina)
  }
})

test('near misses in front clear the chest, while a side-on shoulder still catches the point', () => {
  for (const sideways of [false, true]) {
    const { add, release, events } = drill()
    const reach = MOVES.thrust.reach + MOVES.thrust.lunge
    const foe = add('heavy', 0, -(reach + 0.26), sideways ? Math.PI / 2 : Math.PI)
    release('thrust')
    const hit = events.find(e => e.type === 'hit')
    assert.equal(foe.hp < foe.maxHp, sideways)
    if (sideways) {
      assert.ok(hit && hit.y !== undefined && hit.y > 1.1 && hit.y < 1.45)
      assert.ok(Math.abs(hit.z + reach) < 0.09)
    } else assert.equal(hit, undefined)
  }
})

test('the low sweep travels right to left and catches enemies on opposite flanks', () => {
  const { add, release, events } = drill()
  const right = add('heavy', 1.02, -0.50)
  const left = add('heavy', -1.02, -0.50)
  const behind = add('heavy', 0, 1.05)
  release('sweep')
  const hits = events.filter(e => e.type === 'hit')
  assert.deepEqual(hits.map(e => e.target), [right.id, left.id])
  assert.ok(hits.every(e => e.y !== undefined && e.y > 0.73 && e.y < 1.2), 'the sweep left waist height')
  assert.equal(behind.hp, behind.maxHp)
})

test('a reverse-grip hook catches the left opponent first and stops there', () => {
  const { add, release, events } = drill()
  const left = add('heavy', -0.51, -0.95)
  const right = add('heavy', 0.51, -0.95)
  release('reverse')
  const hits = events.filter(e => e.type === 'hit')
  assert.deepEqual(hits.map(e => e.target), [left.id])
  assert.equal(hits[0].damage, 27)
  assert.equal(right.hp, right.maxHp)
})

test('a high horizontal cut catches the collar seam on both armoured classes', () => {
  for (const kind of ['guard', 'heavy', 'captain'] as const) {
    const { add, release, events } = drill()
    add(kind, 0, -1.61)
    release('collar')
    const hit = events.find(e => e.type === 'hit')
    assert.ok(hit && hit.y !== undefined && hit.y > 1.44 && hit.y < 1.58, 'missed the collar')
    assert.equal(hit.damage, kind === 'guard' ? 38 : 46)
  }
})

test('a chained backcut can still charge before release without a second attack window', () => {
  const { player, step, events } = drill()
  player.strike('cut')
  for (let i = 0; i < 65 && player.phase !== 'recover'; ++i) step()
  assert.equal(player.phase, 'recover')
  player.strike('cut', { holdCut: true })
  assert.equal(player.attack, 'backcut')
  for (let i = 0; i < 120; ++i) step(true)
  assert.deepEqual(events.filter(e => e.type === 'swing').map(e => e.attack), ['cut', 'heavy'])
  assert.equal(player.stamina, player.maxStamina - MOVES.cut.cost - MOVES.heavy.cost)
})
