import assert from 'node:assert/strict'
import test from 'node:test'
import { createMatch } from '../src/combat/index.ts'
import { BODY_RADIUS } from '../src/combat/moves.ts'
import { heading, offset } from '../src/combat/geometry.ts'
import { companion, difficulties, hostile, RADIUS, STEP, type Input, type Match } from '../src/shared.ts'
import { ReplayBuffer } from '../src/play/replay.ts'

const idle: Input = {
  yaw: 0, right: 0, forward: 0, sprint: false, guard: false, cut: false, holdCut: false,
  thrust: false, overhead: false, kick: false, evade: false, burrow: false,
}
type Route = 'riders' | 'relay'
type Point = { x: number, z: number }
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
const face = (a: Point, b: Point) => heading(b.x - a.x, b.z - a.z)
const enemies = (m: Match) => m.actors.filter(a => hostile(a) && a.hp > 0)

test('the moving convoy approaches a real squad fight and standing idle loses exactly once', () => {
  const m = createMatch('raid', 'veteran')
  assert.equal(m.raid?.phase, 'ambush')
  assert.equal(m.actors.filter(companion).length, 2)
  const start = m.raid.convoy.x
  m.step(.25, idle)
  assert.ok(m.raid.convoy.x > start)
  let defeats = 0
  for (let i = 0; i < 60 * 120 && m.status === 'playing'; ++i) {
    m.step(STEP, idle)
    defeats += m.events.filter(e => e.type === 'defeat').length
  }
  assert.equal(m.status, 'defeat')
  assert.equal(defeats, 1)
  const time = m.time
  m.step(.25, { ...idle, cut: true })
  assert.equal(m.time, time)
  assert.deepEqual(m.events, [])
  const next = createMatch('raid', 'veteran')
  assert.equal(next.raid?.phase, 'ambush')
  assert.equal(next.raid.choice, null)
  assert.equal(next.raid.convoy.x, start)
  assert.equal(next.kills, 0)
  assert.equal(next.player.hp, next.player.maxHp)
})

test('a cleared patrol immediately opens the fork, but proximity, kicks and missed cuts do nothing', () => {
  const m = createMatch('raid', 'veteran')
  for (const a of enemies(m)) a.hp = 0
  m.step(STEP, idle)
  assert.equal(m.raid?.phase, 'choice')
  const target = m.raid.relay
  m.player.x = target.x
  m.player.z = target.z + 1.25
  for (let i = 0; i < 360; i++) {
    m.step(STEP, { ...idle, forward: i < 120 ? 1 : 0, kick: i === 120, cut: i === 240, yaw: i >= 240 ? Math.PI : 0 })
    assert.ok(distance(m.player, target) > .88)
    assert.equal(m.raid.choice, null)
  }
  m.step(.25, { ...idle, cut: true })
  assert.equal(m.raid.choice, 'relay')
  assert.equal(m.wave, 3)
})

// Drive the same controls as a player. Follow the nearest visible threat, wait for
// a committed swing and answer a parry with a cut or a thrust at longer range.
function counter(m: Match, route: Route): Input {
  const p = m.player
  if (m.raid?.phase === 'choice') {
    const target = m.raid[route]
    const near = distance(p, target) < 1.4
    return { ...idle, yaw: face(p, target), forward: near ? 0 : 1, cut: near && p.action === 'idle' }
  }
  const foes = enemies(m).sort((a, b) => distance(p, a) - distance(p, b))
  const nearest = foes[0]
  const input = { ...idle, yaw: face(p, nearest) }
  const danger = foes.find(a => (a.phase === 'windup' || a.phase === 'active') && distance(p, a) < 2.9)
  if (p.riposte > 0 && distance(p, nearest) < 2.45) {
    const mark = foes.find(a => a.bladeClash && a.action === 'stagger' && distance(p, a) < 2.45) ?? nearest
    input.yaw = face(p, mark)
    if (distance(p, mark) <= 1.35) input.cut = true
    else input.thrust = true
  } else if (danger) {
    input.yaw = face(p, danger)
    if (danger.attack === 'kick') input.evade = danger.phaseT > .56 && p.stamina >= 18
    else input.guard = danger.phase === 'active' || danger.phaseT > .93
  } else if ((p.action === 'idle' || p.action === 'guard') && p.sandCooldown <= 0 &&
      distance(p, nearest) < 6.5 && p.stamina >= 35) input.burrow = true
  return input
}

for (const route of ['riders', 'relay'] as const) {
  test('a player can complete the ' + route + ' route and replay the isolated duel', () => {
    for (const difficulty of difficulties) {
      const m = createMatch('raid', difficulty)
      const replay = new ReplayBuffer()
      replay.reset(m)
      const waves: string[] = []
      let wins = 0, assists = 0
      for (let i = 0; i < 100 * 120 && m.status === 'playing'; ++i) {
        const protectedDive = (m.player.action === 'burrow' && m.player.elapsed >= .09) ||
          (m.player.attack === 'rise' && m.player.elapsed + STEP < .08)
        m.step(STEP, counter(m, route))
        replay.record(m)
        assert.ok(m.raid)
        for (const e of m.events) {
          if (e.type === 'victory') wins++
          if (protectedDive) assert.ok(!e.damage || e.target !== m.player.id)
          if (m.wave === 3 && e.damage && m.actors.some(a => a.id === e.source && companion(a))) assists++
          if (e.type !== 'wave') continue
          waves.push(m.raid.phase)
          if (m.raid.phase === 'reinforcements') {
            assert.equal(enemies(m).length, route === 'riders' ? 4 : 2)
            assert.equal(m.actors.filter(a => companion(a) && a.hp > 0).length, route === 'riders' ? 2 : 0)
          }
        }
        if (m.wave >= 3) assert.equal(m.raid.choice, route)
        if (m.wave === 4 && m.status === 'playing') {
          assert.deepEqual(enemies(m).map(a => a.kind), ['captain'])
          assert.ok(!m.actors.some(a => companion(a) && a.hp > 0 && a.action !== 'burrow'))
        }
      }
      assert.equal(m.status, 'victory', difficulty + ' ' + m.raid?.phase)
      assert.equal(wins, 1)
      assert.deepEqual(waves, ['ambush', 'choice', 'reinforcements', 'captain'])
      assert.equal(m.kills, route === 'riders' ? 9 : 7)
      assert.equal(assists > 0, route === 'riders')
      const time = m.time
      m.step(.25, { ...idle, burrow: true })
      assert.equal(m.time, time)
      assert.deepEqual(m.events, [])
      const clip = replay.clip()
      assert.ok(clip)
      assert.equal(clip.match.wave, 4)
      assert.equal(clip.match.raid?.phase, 'captain')
      assert.equal(clip.match.raid.choice, route)
      assert.notEqual(clip.match.raid.convoy, m.raid?.convoy)
      assert.equal(clip.attackerId, m.player.id)
      assert.equal(clip.match.actors.find(a => a.id === clip.victimId)?.kind, 'captain')
    }
  })
}

test('the killing stroke over the relay cannot also choose it, and the follow-up works through a fallen body', () => {
  const m = createMatch('raid', 'veteran')
  const [last, ...others] = enemies(m)
  for (const a of others) a.hp = 0
  const { x, z } = m.raid!.relay
  Object.assign(m.player, { x, z: z + 1.2 })
  Object.assign(last, { hp: 1, x: x + .84, z: z + .3, yaw: 0 })
  m.step(.25, { ...idle, cut: true })
  assert.ok(m.events.some(e => e.type === 'death' && e.target === last.id))
  assert.equal(m.raid?.phase, 'choice')
  for (let i = 0; i < 3; ++i) m.step(.25, idle)
  assert.equal(m.raid.choice, null)
  m.step(.25, { ...idle, cut: true })
  assert.equal(m.raid.choice, 'relay')
})

test('both reinforcement lines and the captain have room to approach even when facing the rim', () => {
  for (const route of ['riders', 'relay'] as const) {
    for (let turn = 0; turn < 24; turn++) {
      const m = createMatch('raid', 'legend')
      for (const a of enemies(m)) a.hp = 0
      m.step(STEP, idle)
      const yaw = turn * Math.PI / 12
      const target = m.raid![route]
      const back = offset(0, -1.2, yaw)
      Object.assign(m.player, { x: target.x + back.x, z: target.z + back.z })
      m.step(.25, { ...idle, yaw, cut: true })
      assert.equal(m.raid?.choice, route)
      const checkEntry = () => {
        for (const foe of enemies(m)) {
          assert.ok(Math.hypot(foe.x, foe.z) <= RADIUS - BODY_RADIUS)
          assert.ok(distance(m.player, foe) > 5.5)
          assert.equal(foe.phase, 'none')
        }
        const before = m.player.hp
        for (let i = 0; i < 3; i++) {
          m.step(.25, { ...idle, yaw })
          assert.ok(m.events.every(e => e.type !== 'hit' && e.type !== 'break'))
        }
        assert.equal(m.player.hp, before)
      }
      checkEntry()
      const edge = offset(0, RADIUS - BODY_RADIUS, yaw)
      Object.assign(m.player, edge)
      for (const a of enemies(m)) a.hp = 0
      m.step(STEP, { ...idle, yaw })
      assert.equal(m.raid.phase, 'captain')
      assert.deepEqual(enemies(m).map(a => a.kind), ['captain'])
      checkEntry()
      assert.ok(!m.actors.some(a => companion(a) && a.hp > 0))
      assert.equal(m.raid.choice, route)
    }
  }
})

for (const exit of ['quiet', 'roll', 'rise'] as const) {
  test('the first deliberate cut counts after a ' + exit + ' exit crosses the raid choice', () => {
    const m = createMatch('raid', 'veteran')
    const target = m.raid!.relay
    m.step(.22, { ...idle, burrow: true, holdBurrow: true })
    assert.equal(m.player.sand?.phase, 'travel')
    for (const enemy of enemies(m)) enemy.hp = 0
    m.step(STEP, { ...idle, holdBurrow: true })
    assert.equal(m.raid?.phase, 'choice')
    Object.assign(m.player, { x: target.x, z: target.z + 1.25 })
    m.step(STEP, { ...idle, cut: exit === 'rise', evade: exit === 'roll' })
    for (let i = 0; i < 180; ++i) m.step(STEP, idle)
    assert.equal(m.raid.choice, null, 'surfacing from a prior dive must not pick a route')
    assert.equal(m.player.action, 'idle')
    Object.assign(m.player, { x: target.x, z: target.z + 1.25 })
    m.step(.28, { ...idle, cut: true })
    assert.equal(m.raid.choice, 'relay', 'the next blade swing must work')
  })
}
