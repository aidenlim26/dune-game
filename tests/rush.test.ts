import assert from 'node:assert/strict'
import test from 'node:test'
import type { Actor, CombatEvent, Input, Match } from '../src/shared.ts'
import { companion, hostile, opposed, STEP } from '../src/shared.ts'
import { createMatch } from '../src/combat/index.ts'
import { Fighter } from '../src/combat/fighter.ts'
import { heading } from '../src/combat/geometry.ts'
import { BODY_RADIUS } from '../src/combat/moves.ts'
import { Rush } from '../src/combat/rush.ts'

const idle: Input = {
  yaw: 0, right: 0, forward: 0, sprint: false, guard: false, cut: false, holdCut: false,
  thrust: false, overhead: false, kick: false, evade: false, burrow: false,
}
const gap = (a: Actor, b: Actor) => Math.hypot(a.x - b.x, a.z - b.z)
const aim = (a: Actor, b: Actor) => heading(b.x - a.x, b.z - a.z)
const skills = ['recruit', 'veteran', 'master'] as const

test('Breakthrough opens on one defended line and accepts a sand dive on the first tick', () => {
  for (const skill of skills) {
    const m = createMatch('rush', skill)
    assert.equal(m.wave, 1)
    assert.equal(m.waves, 1)
    const [p, left, right, captain, ...flanks] = m.actors
    assert.equal(p, m.player)
    assert.deepEqual(m.actors.filter(companion).map(a => a.id), [1, 2])
    assert.deepEqual(m.actors.filter(hostile).map(a => a.id), [3, 4, 5, 6, 7])
    assert.ok(left.x < p.x && right.x > p.x)
    assert.equal(captain.kind, 'captain')
    assert.equal(captain.action, 'guard')
    assert.ok(gap(p, captain) > 5.5 && gap(p, captain) < 6)
    assert.ok(flanks.some(a => a.kind === 'heavy'))
    for (const f of flanks) {
      const distance = Math.min(gap(f, left), gap(f, right))
      assert.ok(distance >= 5.5 && distance <= 7.5)
    }
    const events: CombatEvent[] = []
    const times: number[] = []
    for (let tick = 0; tick < 120; tick++) {
      m.step(STEP, tick ? idle : { ...idle, burrow: true })
      if (!tick) assert.equal(p.action, 'burrow')
      if (m.events.some(e => e.type === 'emerge' && e.source !== 0)) times.push(m.time)
      events.push(...m.events)
    }
    assert.deepEqual(events.filter(e => e.type === 'wave').map(e => e.source), [captain.id])
    assert.ok(events.some(e => e.source === 0 && e.target === captain.id && e.attack === 'rise' && e.damage))
    assert.ok(captain.hp > 0)
    const exits = events.filter(e => e.type === 'emerge' && e.source !== 0)
    assert.deepEqual(exits.map(e => e.source), [left.id, right.id])
    assert.ok(exits[0].x < -2 && exits[1].x > 2)
    assert.ok(times[1] - times[0] > 0.1 && times[1] - times[0] < 0.32)
  }
})

test('a closer threat can draw a defender, but a dive, committed swing and death constrain changes', () => {
  const player = new Fighter(0, 'rider', 0, 5, 0, 'veteran', () => {})
  const rush = new Rush(player, () => 0.5, () => {})
  const [center, left, right] = rush.fronts
  const actors = [player, left.rider, right.rider, ...rush.opponents.map(ai => ai.fighter)]
  const [, iron] = rush.opponents
  const think = (now: number) => rush.tick(STEP, now, actors)
  think(1.2)
  assert.ok(left.opponents.includes(iron))
  player.x = iron.fighter.x
  player.z = iron.fighter.z + 1.4
  player.strike('thrust')
  iron.fighter.strike('cut')
  think(1.5)
  assert.ok(left.opponents.includes(iron), 'switched targets mid-swing')
  iron.fighter.begin(1, false, true)
  think(1.8)
  assert.ok(center.opponents.includes(iron), 'ignored an incoming thrust at arm’s length')
  player.burrow(0, 2)
  player.begin(0.2, false, true)
  think(2.1)
  assert.ok(left.opponents.includes(iron), 'continued to chase a submerged rider')
  player.begin(0.6, false, true)
  player.begin(0.1, false, true)
  left.rider.die()
  right.rider.die()
  think(2.2)
  assert.deepEqual(center.opponents, rush.opponents)
  assert.equal(left.opponents.length + right.opponents.length, 0)
})

test('separate fights can overlap until the same rider is in reach of both attackers', () => {
  const player = new Fighter(0, 'rider', 0, 5, 0, 'veteran', () => {})
  const rush = new Rush(player, () => 0.5, () => {})
  const left = rush.fronts[1].rider
  const [captain, iron] = rush.opponents.map(ai => ai.fighter)
  captain.z = player.z - 1.4
  iron.z = left.z - 1.5
  captain.strike('cut')
  assert.equal(rush.wouldOverlap(iron, left), false)
  iron.x = -1.4
  assert.equal(rush.wouldOverlap(iron, left), true)
  captain.stagger(0.25)
  assert.equal(rush.wouldOverlap(iron, left), false)
  player.stagger(0.25)
  assert.equal(rush.wouldOverlap(iron, left), true)
})

// Use only visible cues, normal input and the same timing as the gauntlet counter test.
function counter(m: Match): Input {
  const p = m.player
  const enemies = m.actors.filter(a => hostile(a) && a.hp > 0).sort((a, b) => gap(p, a) - gap(p, b))
  const nearest = enemies[0]
  const input = { ...idle, yaw: aim(p, nearest) }
  const danger = enemies.find(a => (a.phase === 'windup' || a.phase === 'active') && gap(a, p) < 2.9)
  if (p.riposte > 0 && gap(p, nearest) < 2.45) {
    const opening = enemies.find(a => a.bladeClash && a.action === 'stagger' && gap(p, a) < 2.45)
    input.yaw = aim(p, opening ?? nearest)
    // Exploit a close opening with a short stroke. The thrust is for reach.
    if (gap(p, opening ?? nearest) <= 1.35) input.cut = true
    else input.thrust = true
  } else if (danger) {
    input.yaw = aim(p, danger)
    if (danger.attack === 'kick') input.evade = danger.phaseT > 0.56 && p.stamina >= 18
    else input.guard = danger.phase === 'active' || danger.phaseT > 0.93
  } else if ((p.action === 'idle' || p.action === 'guard') &&
      p.sandCooldown <= 0 && gap(p, nearest) < 6.5 && p.stamina >= 35) input.burrow = true
  return input
}

test('idle loses and a timed defence can win on each difficulty with live fights on both flanks', () => {
  const engaged = new Set<number>()
  const scorers = new Set<number>()
  let simultaneous = false
  for (const skill of skills) {
    for (const seed of [0, 1, 17419]) {
      for (const active of [false, true]) {
        const m = createMatch('rush', skill, seed)
        const defeated = new Set<number>()
        let ready = true, results = 0
        for (let tick = 0; tick < 36 * 120 && m.status === 'playing'; tick++) {
          if (m.player.action !== 'stagger') ready = true
          m.step(STEP, active ? counter(m) : idle)
          if (m.actors.filter(a => hostile(a) && a.phase === 'windup').length > 1) simultaneous = true
          for (const e of m.events) {
            if (e.type === 'defeat' || e.type === 'victory') results++
            if (e.target === undefined) continue
            assert.ok(opposed(m.actors[e.source], m.actors[e.target]))
            if (e.type === 'death' && hostile(m.actors[e.target])) {
              defeated.add(e.target)
              scorers.add(e.source)
            }
            if (e.type === 'hit' || e.type === 'break') {
              if (hostile(m.actors[e.source])) engaged.add(e.target)
              if (e.target === 0) {
                assert.ok(ready, `second damaging hit during stagger at ${m.time}`)
                ready = false
              }
            }
          }
          assert.equal(m.kills, defeated.size)
        }
        assert.equal(m.status, active ? 'victory' : 'defeat', `${skill}, seed ${seed}, ${m.time}s`)
        assert.equal(m.player.hp > 0, active)
        assert.equal(m.actors.filter(a => hostile(a) && a.hp > 0).length, 5 - m.kills)
        if (active) assert.equal(m.kills, 5)
        assert.equal(results, 1)
        const time = m.time
        m.step(0.25, { ...idle, cut: true })
        assert.equal(m.time, time)
        assert.equal(m.events.length, 0)
      }
    }
  }
  assert.deepEqual(engaged, new Set([0, 1, 2]))
  assert.deepEqual(scorers, new Set([0, 1, 2]))
  assert.ok(simultaneous)
})

test('losing a wing leaves the fight live and its attacker can turn on another rider', () => {
  const m = createMatch('rush', 'master', 1)
  // Shorten only the wings' health bars. Actual contacts still decide the falls.
  for (const a of m.actors) if (companion(a)) a.hp = 1
  const attackers = new Map<number, number>()
  let changed = false
  for (let tick = 0; tick < 36 * 120 && m.status === 'playing'; tick++) {
    m.step(STEP, counter(m))
    for (const e of m.events) {
      if (e.target === undefined || !hostile(m.actors[e.source])) continue
      if (e.type === 'death' && companion(m.actors[e.target])) {
        assert.equal(m.status, 'playing')
        attackers.set(e.source, e.target)
      } else if (attackers.has(e.source) && attackers.get(e.source) !== e.target) {
        changed = true
      }
    }
    assert.equal(m.kills, m.actors.filter(a => hostile(a) && !a.hp).length)
  }
  assert.ok(changed)
  assert.equal(m.status, 'victory')
  assert.equal(m.kills, 5)
})

test('Breakthrough preserves spacing, state and contact order across 120 and 30 Hz input samples', () => {
  function run(stride: number) {
    const m = createMatch('rush', 'veteran', 43)
    const events: CombatEvent[] = []
    for (let tick = 0; tick < 120 * 12; tick += stride) {
      m.step(stride * STEP, { ...idle, burrow: tick === 0, cut: tick === 156, evade: tick === 324 })
      events.push(...m.events)
      const solid = m.actors.filter(a => a.hp > 0 && a.action !== 'burrow')
      for (let i = 0; i < solid.length; i++) {
        for (let j = i + 1; j < solid.length; j++) {
          assert.ok(gap(solid[i], solid[j]) >= BODY_RADIUS * 2 - 0.002)
        }
      }
    }
    return { events, kills: m.kills, status: m.status, time: m.time,
      states: m.actors.map(a => [a.x, a.z, a.yaw, a.hp, a.stamina, a.action, a.elapsed]) }
  }
  assert.deepEqual(run(4), run(1))
})
