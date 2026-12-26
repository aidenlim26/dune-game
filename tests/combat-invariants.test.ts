import assert from 'node:assert/strict'
import test from 'node:test'
import type { Actor, CombatEvent, Input, Match } from '../src/shared.ts'
import { RADIUS, SAND_COOLDOWN, STEP } from '../src/shared.ts'
import { createMatch } from '../src/combat/index.ts'

const rest: Input = {
  right: 0, forward: 0, yaw: 0, sprint: false, guard: false,
  cut: false, holdCut: false, thrust: false, overhead: false,
  kick: false, evade: false, burrow: false,
}

const distance = (a: Actor, b: Actor) => Math.hypot(a.x - b.x, a.z - b.z)
const aim = (a: Actor, b: Actor) => Math.atan2(a.x - b.x, a.z - b.z)

function nearest(m: Match) {
  return m.actors.filter(a => a.kind !== 'rider' && a.hp > 0)
    .sort((a, b) => distance(m.player, a) - distance(m.player, b))[0]
}

/** One complete journey using public inputs only, including close-range
 * counters, crowd fighting, wave transitions and the final opponent. */
function duelAndAdvance(m: Match, tick: number): Input {
  const foe = nearest(m)
  if (!foe) return rest
  const p = m.player
  const d = distance(p, foe)
  const input = { ...rest, yaw: aim(p, foe) }
  const threat = m.actors.slice(1).find(a => a.hp > 0 && a.phase === 'windup' && distance(a, p) < 2.65)
  if (threat) {
    input.yaw = aim(p, threat)
    if (threat.attack === 'kick') input.evade = threat.phaseT > 0.6 && p.stamina >= 18
    else input.guard = threat.phaseT > 0.88
  } else if (p.riposte > 0) {
    input.thrust = true
  } else if (foe.kind === 'captain' && p.hitAge < 1.3) {
    // Give a returning cut space instead of repeating the same collar attack.
    input.forward = d < 1.5 ? -1 : 0
  } else if (p.sandCooldown <= 0 && d < 7 && p.stamina > 20 && p.phase !== 'windup' && foe.hp > 40) {
    // A dive during the windup would intentionally cancel our own riposte.
    input.burrow = true
  } else {
    input.forward = d > 1.5 ? 1 : 0
    if (tick % 20 === 0 && p.stamina >= 16) {
      if (foe.action === 'guard' && d < 1.68) input.kick = true
      else if (d < 1.75 && foe.kind !== 'guard' && p.stamina > 40) input.collar = true
      else if (d < 1.9) input.cut = true
      else if (d < 2.6) input.thrust = true
    }
  }
  return input
}

test('a clean battle crosses both intermissions and records five distinct deaths', () => {
  const match = createMatch('battle', 'veteran')
  const waves: number[] = []
  const entries: string[][] = []
  const events: CombatEvent[] = []
  let countered = false
  for (let i = 0; i < 35 * 120 && match.status === 'playing'; ++i) {
    // Stand our ground for one parry. Fast attacks can otherwise clear
    // every wave before a single opponent releases a blade.
    const guard = match.actors[1]
    const input = !countered && match.wave === 1
      ? { ...rest, yaw: aim(match.player, guard),
          guard: guard.phase === 'windup' && guard.phaseT > 0.88,
          thrust: match.player.riposte > 0 }
      : duelAndAdvance(match, i)
    match.step(STEP, input)
    if (match.events.some(e => e.type === 'hit' && e.riposte && e.source === 0)) countered = true
    events.push(...match.events)
    if (match.events.some(e => e.type === 'wave')) {
      waves.push(match.wave)
      entries.push(match.actors.slice(1).map(a => a.kind))
      if (match.wave > 1) {
        for (const a of match.actors.slice(1)) assert.ok(distance(match.player, a) > 8)
      }
    }
    if (match.waveTime < 0) assert.ok(match.actors.slice(1).every(a => a.hp === 0))
  }
  assert.ok(events.some(e => e.type === 'parry' && e.target === 0), 'the opening parry missed')
  assert.ok(countered, 'the riposte after the opening parry never connected')
  assert.deepEqual(waves, [1, 2, 3], 'the battle stalled before the captain')
  assert.deepEqual(entries, [['guard'], ['guard', 'heavy', 'guard'], ['captain']])
  assert.equal(match.status, 'victory', `battle ended on wave ${match.wave} with ${match.player.hp} HP`)
  assert.equal(match.kills, 5, 'a combatant was skipped or scored twice')
  const deaths = events.filter(e => e.type === 'death').map(e => e.target)
  assert.equal(deaths.length, match.kills)
  assert.equal(new Set(deaths).size, match.kills)
  assert.equal(events.filter(e => e.type === 'victory').length, 1)
})

test('the same seed and input edges give the same state at 120, 60 and 30 Hz', () => {
  function replay(stride: number) {
    const m = createMatch('battle', 'veteran', 119)
    const events: CombatEvent[] = []
    for (let tick = 0; tick < 120 * 18; tick += stride) {
      const input = { ...rest, burrow: tick % 1152 === 0, cut: tick % 72 === 0,
        guard: tick % 600 >= 528, evade: tick % 420 === 216,
        right: tick % 360 < 180 ? 1 : -1, forward: tick % 240 < 120 ? 1 : 0,
        yaw: Math.floor(tick / 120) * 0.26 }
      m.step(STEP * stride, input)
      events.push(...m.events)
    }
    return { time: m.time, wave: m.wave, kills: m.kills, outcome: m.status, events,
      states: m.actors.map(a => [a.x, a.z, a.yaw, a.stamina, a.hp, a.action, a.elapsed]) }
  }
  const reference = replay(1)
  assert.ok(reference.wave >= 2)
  assert.deepEqual(replay(2), reference)
  assert.deepEqual(replay(4), reference)
})

test('seeded input sequences preserve action, resource, contact and defeat invariants', () => {
  let seed = 814
  const random = () => {
    seed = (Math.imul(48271, seed) + 1) >>> 0
    return seed / 4294967296
  }
  for (let run = 0; run < 24; ++run) {
    const m = createMatch('battle', (['recruit', 'veteran', 'master'] as const)[run % 3], run * 253)
    const contacts = new Map<number, Set<number>>()
    const dead = new Set<number>()
    let terminal = false
    let lastBurrow = -Infinity
    let input = rest
    for (let tick = 0; tick < 2200; ++tick) {
      if (tick % 16 === 0) {
        const target = nearest(m)
        input = {
          ...rest, right: Math.sign(random() - 0.5), forward: random() < 0.75 ? 1 : -1,
          yaw: target ? aim(m.player, target) + random() - 0.5 : random() * 6,
          guard: random() < 0.2, sprint: random() < 0.4, holdCut: random() < 0.5,
        }
      }
      const key = tick % 16 === 0 ? Math.floor(random() * 8) : -1
      m.step(STEP, { ...input, cut: key === 0, evade: key === 1, thrust: key === 2,
        burrow: tick === 0 || key === 3, overhead: key === 4, kick: key === 5 })
      if (terminal) assert.equal(m.events.length, 0)
      for (const a of m.actors) {
        assert.ok(Number.isFinite(a.yaw + a.vx + a.vz + a.hitYaw + a.moveYaw))
        assert.ok(Math.hypot(a.x, a.z) < RADIUS)
        assert.ok(a.hp >= 0 && a.hp <= a.maxHp)
        assert.ok(a.stamina >= 0 && a.stamina <= a.maxStamina)
        assert.ok(a.phaseT >= 0 && a.phaseT <= 1)
        assert.ok(a.progress >= 0 && a.progress <= 1)
        assert.ok(a.sandCooldown >= 0 && a.sandCooldown <= SAND_COOLDOWN)
        assert.equal(a.hp === 0, a.action === 'dead')
        assert.equal(a.attack !== null, a.action === 'attack')
        assert.equal(a.phase !== 'none', a.action === 'attack')
      }
      for (const e of m.events) {
        assert.ok(Number.isFinite(e.x + e.z + e.yaw))
        if (e.type === 'windup') contacts.set(e.source, new Set())
        if (['hit', 'parry', 'break', 'block'].includes(e.type)) {
          if (e.attack !== 'kick') {
            assert.ok(e.y !== undefined && Number.isFinite(e.y), 'blade impact missing a finite height')
          }
          const hit = contacts.get(e.source)
          assert.ok(hit && e.target !== undefined)
          assert.ok(!hit.has(e.target), 'same swing contacted a target twice')
          assert.ok(!dead.has(e.target) && !dead.has(e.source), 'posthumous contact')
          hit.add(e.target)
        }
        if (e.type === 'burrow') {
          assert.ok(m.time - lastBurrow >= SAND_COOLDOWN - 1e-6)
          lastBurrow = m.time
        }
        if (e.type === 'death') {
          assert.ok(e.target !== undefined && !dead.has(e.target))
          dead.add(e.target)
        }
        if (e.type === 'victory' || e.type === 'defeat') {
          assert.ok(!terminal)
          terminal = true
        }
      }
      assert.equal(m.kills, dead.size - Number(dead.has(0)))
      assert.equal(terminal, m.status !== 'playing')
    }
  }
})

test('the practice duel supports a single selectable guard, heavy or captain', () => {
  for (const kind of ['guard', 'heavy', 'captain'] as const) {
    const duel = createMatch('duel', 'recruit', 27, kind)
    assert.equal(duel.waves, 1)
    assert.equal(duel.actors.length, 2)
    assert.equal(duel.actors[1].kind, kind)
    for (let i = 0; i < 18 * 120 && duel.status === 'playing'; ++i) {
      duel.step(STEP, duelAndAdvance(duel, i))
    }
    assert.equal(duel.status, 'victory')
    assert.equal(duel.kills, 1)
  }
  assert.equal(createMatch('duel', 'recruit').actors[1].kind, 'guard')
})

test('the gauntlet advances through eight distinct waves with bounded actor counts', () => {
  const m = createMatch('gauntlet', 'recruit')
  assert.equal(m.waves, 8)
  const counts: number[] = []
  const captains: number[] = []
  const seen = new Set<number>()
  for (let i = 0; i < 120 * 120 && m.status === 'playing'; ++i) {
    m.step(STEP, duelAndAdvance(m, i))
    if (m.events.some(e => e.type === 'wave')) {
      const enemies = m.actors.slice(1)
      counts.push(enemies.length)
      captains.push(enemies.filter(a => a.kind === 'captain').length)
      for (const enemy of enemies) {
        assert.ok(!seen.has(enemy.id))
        assert.ok(Math.hypot(enemy.x, enemy.z) <= RADIUS)
        seen.add(enemy.id)
      }
    }
    assert.ok(m.actors.length <= 5)
  }
  assert.deepEqual(counts, [1, 2, 2, 1, 3, 3, 2, 4])
  assert.deepEqual(captains, [0, 0, 0, 1, 0, 1, 2, 2])
  assert.equal(m.kills, seen.size)
  assert.equal(m.status, 'victory')
})
