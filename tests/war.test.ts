import assert from 'node:assert/strict'
import test from 'node:test'
import type { Actor, Army, CombatEvent, Difficulty, Input } from '../src/shared.ts'
import { companion, hostile, opposed, RADIUS, STEP } from '../src/shared.ts'
import { heading } from '../src/combat/geometry.ts'
import { createMatch } from '../src/combat/index.ts'
import { BODY_RADIUS, MOVES, ROLE, SKILL } from '../src/combat/moves.ts'
import { War } from '../src/combat/war.ts'

const idle: Input = {
  right: 0, forward: 0, yaw: 0, sprint: false, guard: false, cut: false, holdCut: false,
  thrust: false, overhead: false, kick: false, evade: false, burrow: false,
}
const armies = ['guard', 'heavy', 'captain'] as const
const skills = ['recruit', 'veteran', 'master'] as const

function battle(army: Army, difficulty: Difficulty = 'veteran', seed = 17419) {
  const m = createMatch('war', difficulty, seed, army)
  assert.ok(m instanceof War)
  return m
}

test('each side fields twelve fighters in two ranks with a clear player lane and a common player kit', () => {
  for (const army of armies) {
    let lastHp = 0
    for (const skill of skills) {
      const m = battle(army, skill)
      const { actors, player } = m
      assert.equal(m.wave, 1)
      assert.equal(m.waves, 1)
      assert.equal(actors.length, 24)
      assert.equal(actors[0], player)
      assert.deepEqual([player.x, player.z, player.yaw], [0, 5.5, 0])
      assert.deepEqual([player.maxHp, player.maxStamina, player.force], [ROLE.rider.hp, 300, 1])
      for (const [i, a] of actors.entries()) {
        assert.equal(a.id, i)
        assert.equal(a.kind, i < 12 ? 'rider' : army)
        assert.equal(a.yaw, i < 12 ? 0 : Math.PI)
        if (companion(a)) assert.ok(Math.abs(a.x) > 2 && a.z > player.z)
        assert.ok(Math.hypot(a.x, a.z) < RADIUS - BODY_RADIUS)
        for (const b of actors.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1.6)
      }
      for (const side of [actors.slice(0, 12), actors.slice(12)]) {
        assert.equal(side.filter(f => Math.abs(f.z) < 6.5).length, 7)
        assert.deepEqual([0, 1, 2].map(r => side.filter(f => f.rank === r).length), [6, 4, 2])
        const troops = side.filter(f => f !== player)
        const [line, veteran, champion] = [0, 1, 2].map(r => troops.find(f => f.rank === r)!)
        assert.ok(line.maxHp < veteran.maxHp && veteran.maxHp < champion.maxHp)
        assert.ok(line.force < veteran.force && veteran.force < champion.force)
      }
      assert.ok(actors[12].hp > lastHp)
      lastHp = actors[12].hp
    }
  }
})

test('a ranked blade applies force and difficulty exactly once through normal contact', () => {
  for (const army of armies) {
    for (const skill of skills) {
      const m = battle(army, skill)
      const attacker = m.actors[12]
      const target = m.player
      attacker.z = target.z - 1.55
      target.stagger(2)
      attacker.strike('thrust')
      for (let i = 0; i < 120 && target.hp === target.maxHp; ++i) m.step(STEP, idle)
      const expected = Math.round(MOVES.thrust.damage * attacker.force * ROLE[army].damage * SKILL[skill].damage)
      assert.equal(target.maxHp - target.hp, expected)
      assert.ok(m.events.some(e => e.source === attacker.id && e.target === 0 && e.damage === expected))
    }
  }
})

test('a player or ally can win and finish the swing while the score stays final', () => {
  for (const finisher of [0, 1]) {
    const m = battle('guard')
    const attacker = m.actors[finisher]
    const last = m.actors[12]
    for (const f of m.actors) {
      if (f !== m.player && f !== attacker && f !== last) f.die()
    }
    last.x = attacker.x
    last.z = attacker.z - 1.45
    last.hp = 1
    last.stagger(2)
    if (finisher) attacker.strike('thrust')
    m.step(STEP, { ...idle, thrust: !finisher })
    assert.equal(m.kills, 11)
    assert.equal(m.status, 'playing')
    for (let i = 0; i < 120 && last.hp; ++i) m.step(STEP, idle)
    assert.deepEqual(m.events.filter(e => e.type === 'death').map(e => e.source), [finisher])
    assert.equal(m.status, 'victory')
    assert.equal(m.kills, 12)
    assert.equal(m.events.filter(e => e.type === 'victory').length, 1)
    assert.equal(attacker.action, 'attack')
    const fixed = [m.time, m.kills, m.player.hp, m.player.yaw, m.player.stamina]
    for (let i = 0; i < 8; ++i) {
      m.step(0.25, { ...idle, yaw: 2, forward: 1, burrow: true })
      assert.equal(m.events.length, 0)
    }
    assert.deepEqual([m.waveTime, m.kills, m.player.hp, m.player.yaw, m.player.stamina], fixed)
    assert.equal(attacker.action, 'idle', 'a victorious fighter should finish the strike and settle')
    assert.ok(Math.hypot(attacker.vx, attacker.vz) < .01)
    assert.equal(last.progress, 1)
    assert.equal(m.actors.length, 24)
  }
})

test('player death ends the battle even with surviving allies or all enemies down', () => {
  for (const wipe of [false, true]) {
    const m = battle('heavy')
    if (wipe) {
      for (const f of m.actors) if (hostile(f) || f === m.player) f.die()
    } else {
      m.player.hp = 1
      m.player.stagger(2)
      const heavy = m.actors[12]
      heavy.z = m.player.z - 1.55
      heavy.strike('overhead')
    }
    for (let i = 0; i < 120 && m.status === 'playing'; ++i) m.step(STEP, idle)
    assert.equal(m.status, 'defeat')
    assert.equal(m.kills, wipe ? 12 : 0)
    assert.deepEqual(m.events.filter(e => e.type === 'defeat' || e.type === 'victory').map(e => e.type), ['defeat'])
    const time = m.time, elapsed = m.player.elapsed
    m.step(0.25, { ...idle, cut: true })
    assert.equal(m.time, time)
    assert.equal(m.events.length, 0)
    assert.ok(Math.abs(m.player.elapsed - elapsed - 0.25) < 1e-9)
  }
})

test('coarse and fixed input samples reproduce the same orders, blade events and losses', () => {
  function run(stride: number) {
    const m = battle('captain', 'veteran', 43)
    const events: CombatEvent[] = []
    const deaths = new Set<number>()
    for (let i = 0; i < 120 * 8; i += stride) {
      m.step(stride * STEP, { ...idle, burrow: i === 0, thrust: i === 144, cut: i === 288, evade: i === 360 })
      for (const e of m.events) {
        events.push(e)
        if (e.target === undefined) continue
        assert.ok(opposed(m.actors[e.source], m.actors[e.target]))
        if (e.type === 'death' && hostile(m.actors[e.target])) deaths.add(e.target)
      }
      assert.equal(m.kills, deaths.size)
    }
    assert.deepEqual(events.filter(e => e.type === 'wave').map(e => e.source), [12])
    assert.equal(events.filter(e => e.type === 'burrow' && e.source === 0).length, 1)
    return { events, status: m.status, time: m.time,
      actors: m.actors.map(f => [f.x, f.z, f.yaw, f.hp, f.stamina, f.action, f.elapsed, f.drill, f.level]) }
  }
  assert.deepEqual(run(4), run(1))
})

// Use only visible actions and the player's own resources. Sample at 30 Hz.
function engage(m: War) {
  const p = m.player
  const gap = (a: Actor) => Math.hypot(a.x - p.x, a.z - p.z)
  const aim = (a: Actor) => heading(a.x - p.x, a.z - p.z)
  const foes = m.actors.filter(a => hostile(a) && a.hp > 0).sort((a, b) => gap(a) - gap(b))
  const d = gap(foes[0])
  const input = { ...idle, yaw: aim(foes[0]) }
  const threat = foes.find(a => gap(a) < 2.7 && (a.phase === 'windup' || a.phase === 'active'))
  if (threat && !p.riposte) {
    input.yaw = aim(threat)
    if (threat.attack === 'kick') input.evade = threat.phaseT > 0.5
    else input.guard = threat.phase === 'active' || threat.phaseT > 0.8
  } else if (p.ready || (p.phase === 'recover' && p.phaseT > 0.5)) {
    if (!p.sandCooldown && d <= 6.5 && d > 2.5 && p.stamina >= 30) input.burrow = true
    else if (d > 2.35) input.forward = 1
    else if (d > 1.55) input.thrust = true
    else input.cut = true
  }
  return input
}

test('full veteran battles reach a result with losses on both sides and no replacements', () => {
  const wins = []
  for (const army of armies) {
    const m = battle(army)
    const roster = [...m.actors]
    const fallen = new Set<number>()
    let kills = 0
    for (let tick = 0; tick < 45 * 30 && m.status === 'playing'; ++tick) {
      m.step(4 * STEP, engage(m))
      for (const e of m.events) {
        if (e.type !== 'death') continue
        assert.ok(e.target !== undefined && !fallen.has(e.target))
        fallen.add(e.target)
        if (hostile(m.actors[e.target])) kills++
      }
      assert.equal(m.kills, kills)
    }
    assert.equal(m.actors.length, 24)
    assert.ok(roster.every((f, i) => m.actors[i] === f))
    assert.ok(kills > 0 && fallen.size > kills, army)
    assert.equal(m.status, m.player.hp > 0 ? 'victory' : 'defeat', army)
    if (m.status === 'victory') {
      assert.equal(kills, 12)
      wins.push(army)
    }
  }
  assert.ok(wins.length > 0)
})

test('calling support sends one living rider at a defender and protects the bearer, cooldown and result', () => {
  for (const army of armies) {
    const m = createMatch('objective', 'master', 17419, army)
    assert.ok(m.callSupport)
    assert.equal(m.callSupport(2), 'invalid')
    assert.equal(m.callSupport(12), 'sent')
    const signal = m.support!
    assert.equal(signal.enemy, 12)
    const ally = m.actors[signal.ally]
    assert.ok(companion(ally) && !m.objective!.squad.includes(ally.id))
    const start = Math.hypot(ally.x, ally.z + 5)
    assert.equal(m.callSupport(13), 'recovering')
    for (let i = 0; i < 4; ++i) m.step(.2, idle)
    assert.ok(Math.hypot(ally.x, ally.z + 5) < start - 1)
    m.actors[12].hp = 0
    m.step(STEP, idle)
    assert.equal(m.support, undefined)
    assert.equal(m.callSupport(12), 'invalid')
    assert.equal(m.callSupport(13), 'recovering')
    m.player.hp = 0
    m.step(STEP, idle)
    assert.equal(m.callSupport(13), 'invalid')
  }
})
