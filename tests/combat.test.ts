import test from 'node:test'
import assert from 'node:assert/strict'
import type { Actor, CombatEvent, Difficulty, Input, Match } from '../src/shared.ts'
import { RADIUS, SAND_COOLDOWN, STEP } from '../src/shared.ts'
import { createMatch } from '../src/combat/index.ts'
import { MOVES } from '../src/combat/moves.ts'

const rest: Input = {
  right: 0, forward: 0, yaw: 0, sprint: false, guard: false, cut: false, holdCut: false,
  thrust: false, overhead: false, kick: false, evade: false, burrow: false,
}

const yawTo = (a: Actor, b: Actor) => Math.atan2(a.x - b.x, a.z - b.z)
const range = (a: Actor, b: Actor) => Math.hypot(b.x - a.x, b.z - a.z)
const difficulties: Difficulty[] = ['recruit', 'veteran', 'master']

function run(match: Match, frames: number, input: (i: number) => Partial<Input> = () => rest) {
  const events: CombatEvent[] = []
  for (let i = 0; i < frames; ++i) {
    match.step(STEP, { ...rest, ...input(i) })
    events.push(...match.events)
  }
  return events
}

test('one-frame cut, continuous hold and released hold each produce a single distinct attack', () => {
  for (const hold of [0, 10, 120]) {
    const match = createMatch('duel', 'veteran')
    const events = run(match, 146, i => ({ cut: i === 0, holdCut: i < hold }))
    const swings = events.filter(e => e.type === 'swing' && e.source === 0)
    assert.deepEqual(swings.map(e => e.attack), [hold > 10 ? 'heavy' : 'cut'])
    assert.equal(events.filter(e => e.type === 'windup' && e.source === 0).length, 1)
  }
})

test('each quick technique responds to one edge and remains distinct when the mouse stays held', () => {
  for (const key of ['cut', 'reverse', 'sweep', 'collar'] as const) {
    const match = createMatch('duel', 'veteran')
    const movement = { forward: 1, right: 1, yaw: Math.PI }
    let releaseAt = 0
    let count = 0
    for (let frame = 0; frame < 94; ++frame) {
      match.step(STEP, { ...rest, ...movement, [key]: frame === 0, holdCut: key !== 'cut' })
      if (frame === 0) {
        assert.equal(match.player.attack, key)
        assert.equal(match.player.stamina, match.player.maxStamina - MOVES[key].cost)
      }
      if (frame === 10) {
        assert.ok(match.player.x < -0.08 && match.player.z > 5.08, 'attack erased diagonal movement')
      }
      for (const e of match.events) {
        if (e.source === 0 && e.type === 'swing') {
          assert.equal(e.attack, key)
          releaseAt = frame * STEP
          count++
        }
      }
    }
    assert.equal(count, 1)
    assert.ok(Math.abs(releaseAt - MOVES[key].windup) <= STEP, 'unexpected input delay')
    assert.ok(releaseAt <= 0.25)
  }
})

test('a single sand dive defeats the opening practice guard, even on master', () => {
  for (const difficulty of difficulties) {
    for (const seed of [0, 1, 28, 442, 17419]) {
      const match = createMatch('duel', difficulty, seed, 'guard')
      const events = run(match, 140, tick => ({ burrow: tick === 0 }))
      assert.equal(match.status, 'victory')
      assert.equal(match.kills, 1)
      assert.deepEqual(events.filter(e => e.type === 'death').map(e => e.attack), ['rise'])
    }
  }
})

test('a low-frame-rate input sample cannot buffer the same technique twice', () => {
  for (const technique of ['sweep', 'reverse', 'collar'] as const) {
    const match = createMatch('duel', 'veteran')
    match.step(0.25, { ...rest, [technique]: true, yaw: Math.PI })
    const events = [...match.events, ...run(match, 108, () => ({ yaw: Math.PI }))]
    const swings = events.filter(e => e.source === 0 && e.type === 'swing')
    assert.deepEqual(swings.map(e => e.attack), [technique], technique + ' repeated across substeps')
  }
})

test('windup can feint into defense, but release is committed', () => {
  const feint = createMatch('duel', 'veteran')
  const canceled = run(feint, 64, i => ({ cut: i === 0, guard: i >= 10 }))
  assert.equal(feint.player.action, 'guard')
  assert.ok(!canceled.some(e => e.type === 'swing'))
  const late = createMatch('duel', 'veteran')
  const attacks = run(late, 47, i => ({ cut: i === 0, guard: i >= 32 }))
  assert.equal(late.player.action, 'attack')
  assert.equal(attacks.filter(e => e.type === 'swing').length, 1)
})

test('one buffered action wins, and repeated slashes alternate sides', () => {
  const cut = MOVES.cut
  const combo = Math.ceil((cut.windup + cut.active + cut.recover * 0.46) / STEP)
  for (const replace of [true, false]) {
    const match = createMatch('duel', 'veteran')
    const events = run(match, 100, i => ({
      cut: i === 0 || i === combo - 8,
      thrust: replace && i === combo - 3,
    }))
    assert.deepEqual(events.filter(e => e.type === 'windup' && !e.source).map(e => e.attack),
      ['cut', replace ? 'thrust' : 'backcut'])
  }
})

test('roll follows diagonal input while neutral evade retreats, with one stamina debit', () => {
  for (const [right, forward] of [[1, 1], [0, 0], [-1, -1]]) {
    const match = createMatch('duel', 'recruit')
    const p = match.player
    const startX = p.x
    const startZ = p.z
    const events = run(match, 70, i => ({ right: i ? 0 : right, forward: i ? 0 : forward, evade: i === 0 }))
    assert.equal(events.filter(e => e.type === 'roll').length, 1)
    assert.ok(Math.abs(Math.hypot(p.x - startX, p.z - startZ) - 2.66) < 0.001)
    assert.ok(right ? Math.sign(p.x - startX) === right : Math.abs(p.x - startX) < 0.001)
    assert.equal(Math.sign(p.z - startZ), forward ? -forward : 1)
    assert.equal(p.stamina, p.maxStamina - 18)
  }
})

test('an immediate sand dive lands in blade range and strikes once on every difficulty', () => {
  for (const difficulty of difficulties) {
    for (let seed = 0; seed < 12; ++seed) {
      const m = createMatch('battle', difficulty, seed)
      const events: CombatEvent[] = []
      for (let tick = 0; tick < 135; ++tick) {
        m.step(STEP, { ...rest, burrow: tick === 0 })
        for (const event of m.events) {
          if (event.type === 'emerge') {
            const spacing = range(m.player, m.actors[1])
            assert.ok(spacing > 0.92 && spacing < 1.68, `emerged at ${spacing} m`)
            assert.equal(m.player.attack, 'rise')
          }
          events.push(event)
        }
      }
      assert.deepEqual(events.filter(e => e.source === 0).map(e => e.type),
        ['burrow', 'emerge', 'windup', 'swing', 'hit', 'death'])
      assert.equal(m.kills, 1)
      assert.ok(m.waveTime < 0)
      assert.equal(m.actors[1].action, 'dead')
      assert.ok(m.player.sandCooldown > SAND_COOLDOWN - 1.2)
      const spam = run(m, 115, () => ({ burrow: true }))
      assert.ok(!spam.some(e => e.type === 'burrow'))
      assert.equal(m.kills, 1)
    }
  }
})

test('a tapped parry remains effective through its short window and grants a fast counter', () => {
  const match = createMatch('duel', 'veteran')
  const p = match.player
  const enemy = match.actors[1]
  let pressed = false
  let countered = false
  const events = run(match, 360, () => {
    const guard = !pressed && enemy.phase === 'windup' && enemy.phaseT >= 0.91
    if (guard) pressed = true
    const cut = !countered && p.riposte > 0
    if (cut) countered = true
    return { yaw: yawTo(p, enemy), guard, cut }
  })
  assert.ok(pressed)
  assert.equal(events.filter(e => e.type === 'parry' && e.target === 0).length, 1)
  assert.ok(events.some(e => e.type === 'swing' && e.source === 0 && e.riposte))
  assert.ok(events.some(e => e.type === 'hit' && e.source === 0 && e.riposte))
})

test('a guard approaches an idle opponent and uses more than one visible attack', () => {
  const match = createMatch('duel', 'veteran')
  const events = run(match, 25 * 120)
  assert.equal(match.status, 'defeat')
  const swings = events.filter(e => e.type === 'swing' && e.source !== 0)
  assert.ok(new Set(swings.map(e => e.attack)).size >= 2)
  assert.equal(events.filter(e => e.type === 'defeat').length, 1)
  assert.equal(events.filter(e => e.type === 'death').length, 1)
  assert.ok(match.player.elapsed > 2)
  assert.equal(match.player.progress, 1)
  assert.ok(match.time < 25)
  const finalTime = match.time
  assert.equal(run(match, 120, () => ({ cut: true, burrow: true })).length, 0)
  assert.equal(match.time, finalTime)
})

test('a victory is latched once, then a new match starts cleanly', () => {
  const m = createMatch('duel', 'veteran')
  const events = run(m, 4 * 120, i => ({ burrow: i === 0, cut: i > 110 }))
  assert.equal(m.status, 'victory')
  assert.equal(events.filter(e => e.type === 'victory').length, 1)
  assert.equal(events.filter(e => e.type === 'death').length, 1)
  assert.equal(m.kills, 1)
  assert.ok(m.actors[1].elapsed > 2)
  const next = createMatch('duel', 'veteran')
  assert.equal(next.kills, 0)
  assert.equal(next.player.sandCooldown, 0)
  assert.equal(next.player.stamina, 300)
  assert.equal(next.status, 'playing')
  assert.equal(next.time, 0)
  assert.equal(next.actors[1].hp, next.actors[1].maxHp)
})

test('high-speed movement into the boundary keeps every root inside the arena', () => {
  const match = createMatch('battle', 'veteran')
  run(match, 320, i => ({
    yaw: Math.PI, sprint: true, forward: 1, evade: i === 135, burrow: i === 233,
  }))
  assert.ok(Math.hypot(match.player.x, match.player.z) > RADIUS - 0.6)
  for (const actor of match.actors) assert.ok(Math.hypot(actor.x, actor.z) <= RADIUS)
})

test('a heavy visibly braces before attacking, leaving time for a deliberate guard break', () => {
  const match = createMatch('duel', 'veteran', 7, 'heavy')
  const enemy = match.actors[1]
  const p = match.player
  let wait = 0
  let kicked = false
  let brokeAt = -1
  for (let i = 0; i < 240; ++i) {
    if (enemy.action === 'guard') wait++
    const d = range(p, enemy)
    const kick = !kicked && wait >= 29 && d < 1.68
    if (kick) kicked = true
    match.step(STEP, { ...rest, yaw: yawTo(p, enemy), forward: d > 1.32 ? 1 : 0, kick })
    if (match.events.some(e => e.type === 'break' && e.source === 0 && e.attack === 'kick')) {
      brokeAt = i
      break
    }
  }
  assert.ok(wait >= 29, 'the opponent never showed a readable guard')
  assert.ok(kicked && brokeAt > 0)
  assert.equal(enemy.stamina, 0)
  assert.equal(enemy.action, 'stagger')
  const follow = run(match, 72, i => ({ cut: i === 26, forward: 1, yaw: yawTo(p, enemy) }))
  assert.ok(follow.some(e => e.type === 'hit' && e.attack === 'cut' && e.source === 0))
})

test('a strike starting outside the player view has a longer warning', () => {
  function warning(yaw: number) {
    const match = createMatch('duel', 'veteran', 11)
    let windup = 0
    for (let i = 0; i < 480; ++i) {
      match.step(STEP, { ...rest, yaw })
      for (const event of match.events) {
        if (event.type === 'windup') windup = match.time
        if (event.type === 'swing') return match.time - windup
      }
    }
    assert.fail('opponent never attacked')
  }
  assert.ok(warning(Math.PI) - warning(0) >= 0.15)
})

test('a close dive sidesteps into striking range in free look and under a target lock', () => {
  for (const locked of [false, true]) {
    const match = createMatch('battle', 'veteran', 0)
    const player = match.player
    const guard = match.actors[1]
    const yaw = () => locked ? yawTo(player, guard) : 0
    run(match, 105, () => ({ forward: 1, yaw: yaw() }))
    const x = player.x
    const z = player.z
    assert.ok(range(player, guard) < 1)
    const events = run(match, 122, i => ({ yaw: yaw(), burrow: i === 0 }))
    const emergence = events.find(e => e.type === 'emerge')
    assert.ok(emergence)
    const travel = Math.hypot(emergence.x - x, emergence.z - z)
    assert.ok(travel > 0.35 && travel < 1.6, `underground step traveled ${travel} m`)
    assert.ok(events.some(e => e.type === 'hit' && e.attack === 'rise'))
  }
})

test('emerging under a lunging guard avoids an old hit and does not teleport the attacker', () => {
  const match = createMatch('battle', 'veteran', 4358)
  let topSpeed = 0
  const guard = match.actors[1]
  const events = run(match, 222, i => {
    topSpeed = Math.max(topSpeed, Math.hypot(guard.vx, guard.vz))
    return { burrow: i === 90 }
  })
  assert.ok(events.some(e => e.source === guard.id && e.type === 'swing' && e.attack === 'thrust'))
  assert.ok(!events.some(e => e.target === 0 && e.type === 'hit'), 'the blade had already passed')
  assert.ok(topSpeed < 14, `the guard was displaced at ${topSpeed} m/s`)
  assert.equal(match.kills, 1)
})

test('a light windup can redirect once into a different blade attack', () => {
  const m = createMatch('duel', 'veteran')
  const events = run(m, 94, i => ({ cut: i === 0, thrust: i === 10, overhead: i === 17 }))
  const mine = events.filter(e => e.source === 0)
  assert.deepEqual(mine.filter(e => e.type === 'windup').map(e => e.attack), ['cut', 'thrust'])
  assert.deepEqual(mine.filter(e => e.type === 'swing').map(e => e.attack), ['thrust'])
})

test('guard taps near the end of recovery are retained, but early taps cannot cancel release', () => {
  const cut = MOVES.cut
  const guard = Math.ceil((cut.windup + cut.active + cut.recover * 0.64) / STEP)
  const midRelease = Math.floor((cut.windup + cut.active * 0.5) / STEP)
  const m = createMatch('duel', 'veteran')
  run(m, guard + 4, i => ({ cut: i === 0, guard: i === guard - 4 }))
  assert.equal(m.player.action, 'guard')
  const early = createMatch('duel', 'veteran')
  run(early, guard + 4, i => ({ cut: i === 0, guard: i === midRelease }))
  assert.equal(early.player.action, 'attack')
  assert.equal(early.player.phase, 'recover')
})

test('one followup pressed on heavy contact survives until the combo window', () => {
  // A veteran guard survives the first blow, leaving the combo window open.
  const m = createMatch('duel', 'veteran')
  const p = m.player
  const foe = m.actors[1]
  const events = run(m, 162, i => {
    const justHit = m.events.some(e => e.type === 'hit' && e.source === 0 && e.attack === 'heavy')
    if (justHit) assert.equal(m.status, 'playing')
    return { yaw: yawTo(p, foe), forward: range(p, foe) > 1.25 ? 1 : 0,
      cut: i === 0 || justHit, holdCut: i < 37 }
  })
  assert.ok(events.some(e => e.type === 'hit' && e.source === 0 && e.attack === 'heavy'))
  assert.deepEqual(events.filter(e => e.type === 'swing' && e.source === 0).map(e => e.attack),
    ['heavy', 'backcut'])
})

test('a sprinting thrust carries momentum with a stamina tradeoff and bounded acceleration', () => {
  function travel(sprint: boolean) {
    const m = createMatch('duel', 'veteran')
    run(m, 40, () => ({ yaw: Math.PI, forward: 1, sprint: true }))
    const start = m.player.z
    let speed = 0
    run(m, 47, i => {
      speed = Math.max(speed, Math.hypot(m.player.vx, m.player.vz))
      return { yaw: Math.PI, forward: i === 0 ? 1 : 0, thrust: i === 0, sprint: i === 0 && sprint }
    })
    return { distance: m.player.z - start, stamina: m.player.stamina, speed }
  }
  const stopped = travel(false)
  const running = travel(true)
  assert.ok(running.distance > stopped.distance + 0.35)
  assert.ok(running.stamina < stopped.stamina)
  assert.ok(running.speed <= 14)
})
