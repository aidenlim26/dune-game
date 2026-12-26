import assert from 'node:assert/strict'
import test from 'node:test'
import { createMatch } from '../src/combat/index.ts'
import { STEP, type Actor, type Army, type Input } from '../src/shared.ts'
import { opposition } from '../src/campaign.ts'

const idle: Input = { right: 0, forward: 0, yaw: 0, sprint: false, guard: false, cut: false,
  holdCut: false, thrust: false, overhead: false, kick: false, evade: false, burrow: false }
const armies = ['guard', 'heavy', 'captain'] as const
function start(kind: Army) {
  const m = createMatch('objective', 'veteran', 17419, kind)
  assert.ok(m.objective)
  assert.equal(opposition('objective', kind), kind)
  assert.equal(m.actors.length, 24)
  return m
}

function move(a: Actor, zone: { x: number, z: number }, side = 0) {
  a.x = zone.x + side
  a.z = zone.z
}

test('a wipe ends either objective stage immediately even outside the ring, exactly once', () => {
  for (const army of armies) for (const phase of [1, 2] as const) {
    const m = start(army), goal = m.objective!
    goal.phase = phase
    for (const a of m.actors.slice(12)) a.hp = 0
    m.step(STEP, idle)
    assert.equal(m.status, 'victory', army)
    assert.equal(m.kills, 12)
    assert.equal(goal.reason, 'All defenders defeated')
    assert.equal(goal.progress, 0)
    assert.equal(m.events.filter(e => e.type === 'victory').length, 1)
    const frozen = [goal.remaining, m.time, goal.progress, m.kills]
    m.step(.25, { ...idle, cut: true })
    assert.deepEqual([goal.remaining, m.time, goal.progress, m.kills], frozen)
    assert.equal(m.events.length, 0)
    assert.equal(start(army).objective!.phase, 1)
  }
})

test('both stages can still be captured while a defender survives', () => {
  for (const army of armies) {
    const m = start(army), goal = m.objective!
    for (const a of m.actors.slice(12)) a.hp = 0
    const survivor = m.actors[13]
    survivor.hp = 10000 // Keep one defender alive through allied attacks for the capture test.
    for (let i = 0; i < 180 && m.status === 'playing'; ++i) {
      move(survivor, { x: -8, z: 11 })
      if (goal.escort) move(m.player, m.actors[goal.escort], -1.3)
      else move(m.player, goal.zone)
      m.step(.2, idle)
    }
    assert.equal(m.status, 'victory', army)
    assert.equal(goal.phase, 2)
    assert.equal(goal.progress, 1)
    assert.equal(m.kills, 11)
  }
})

test('an objective cannot complete in the same tick as player death or a bearer loss', () => {
  for (const kind of armies) {
    const m = start(kind)
    for (const a of m.actors.slice(12)) a.hp = 0
    m.player.hp = 0
    m.step(STEP, idle)
    assert.equal(m.status, 'defeat')
    assert.equal(m.events.at(-1)?.type, 'defeat')
  }
  const m = start('captain')
  m.actors[m.objective!.escort!].hp = 0
  m.step(STEP, idle)
  assert.equal(m.status, 'defeat')
  assert.match(m.objective!.reason, /bearer/i)
})

test('a disputed relay stalls, retreat loses progress and no army can bypass the clock', () => {
  const m = start('heavy'), goal = m.objective!
  move(m.player, goal.zone)
  m.step(.2, idle)
  const held = goal.progress
  assert.ok(held > 0)
  move(m.actors[12], goal.zone, 1)
  m.step(.1, idle)
  assert.equal(goal.progress, held)
  assert.match(goal.instruction, /Contested/)
  move(m.player, { x: 0, z: 5 })
  m.step(.1, idle)
  assert.ok(goal.progress < held && goal.progress > 0)
  goal.remaining = STEP
  m.step(STEP, idle)
  assert.equal(m.status, 'defeat')
  assert.equal(goal.reason, 'Time ran out')
})

test('an isolated bearer waits for the player and a fallen runner receives a replacement', () => {
  const m = start('captain'), goal = m.objective!, b = m.actors[goal.escort!]
  move(m.player, { x: -6, z: 8 })
  const position = [b.x, b.z]
  for (let i = 0; i < 4; ++i) m.step(.2, idle)
  assert.deepEqual([b.x, b.z], position)
  assert.match(goal.instruction, /Return/)
  move(m.player, b, -1.1)
  m.step(.25, idle)
  assert.ok(b.z < position[1])
  const ridge = start('guard'), squad = ridge.objective!.squad
  const id = squad[0]
  ridge.actors[id].hp = 0
  ridge.step(STEP, idle)
  assert.equal(new Set(squad).size, 2)
  assert.ok(!squad.includes(id))
})

test('the last riders can still win by elimination if they cannot rally at the ridge', () => {
  for (const allies of [0, 1]) {
    const m = start('guard'), goal = m.objective!
    for (const rider of m.actors.slice(1 + allies, 12)) rider.hp = 0
    m.step(STEP, idle)
    assert.equal(m.status, 'playing')
    assert.ok(goal.eliminationOnly)
    assert.equal(goal.squad.length, 0)
    assert.equal(goal.progress, 0)
    for (const f of m.actors.slice(12)) f.hp = 0
    m.step(STEP, idle)
    assert.equal(m.status, 'victory')
    assert.equal(goal.reason, 'All defenders defeated')
    assert.equal(start('guard').objective!.eliminationOnly, false)
  }
})

test('trained Legion reserves protect the second position during the opening clash', () => {
  for (const difficulty of ['veteran', 'master', 'legend'] as const) {
    const m = createMatch('objective', difficulty, 17419, 'guard')
    for (let i = 0; i < 16; ++i) m.step(.25, idle)
    const reserves = m.actors.filter(a => a.kind === 'guard' && a.hp > 0 &&
      Math.hypot(a.x - 2.4, a.z + 10.2) <= 3)
    assert.ok(reserves.length >= 2, difficulty + ' left the standard without its guard')
  }
})

test('the same Master ridge can be won with active defense but resists a straight run', () => {
  function play(fight: boolean) {
    const m = createMatch('objective', 'master', 17419, 'guard')
    const player = m.player, goal = m.objective!
    const distance = (a: { x: number, z: number }) => Math.hypot(a.x - player.x, a.z - player.z)
    const face = (a: { x: number, z: number }) => Math.atan2(player.x - a.x, player.z - a.z)
    for (let i = 0; i < 30 * 91 && m.status === 'playing'; i++) {
      const input = { ...idle, yaw: face(goal.zone) }
      const line = m.actors.filter(a => a.kind !== 'rider' && a.hp > 0)
        .sort((a, b) => distance(a) - distance(b))
      const foe = line[0]
      const threat = line.find(a => distance(a) < 2.65 && (a.phase === 'active' || a.phase === 'windup'))
      if (fight && threat && !player.riposte) {
        input.yaw = face(threat)
        if (threat.attack === 'kick') input.evade = threat.phaseT > .55
        else input.guard = threat.phase === 'active' || threat.phaseT > .81
      } else if (fight && foe && distance(foe) < 2.32 && (player.action === 'idle' ||
          player.action === 'guard' || (player.phase === 'recover' && player.phaseT > .53))) {
        input.yaw = face(foe)
        if (distance(foe) > 1.55) input.thrust = true
        else input.cut = true
      } else input.forward = Number(distance(goal.zone) > 1.35)
      m.step(STEP * 4, input)
    }
    return m.status
  }
  assert.equal(play(false), 'defeat')
  assert.equal(play(true), 'victory')
})
