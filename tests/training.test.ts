import assert from 'node:assert/strict'
import test from 'node:test'
import { createMatch } from '../src/combat/index.ts'
import { STEP, type Input, type Match } from '../src/shared.ts'

const idle: Input = { forward: 0, right: 0, yaw: 0, cut: false, holdCut: false, thrust: false,
  guard: false, overhead: false, kick: false, evade: false, burrow: false, sprint: false }

function until(m: Match, predicate: () => boolean, input: Partial<Input> = {}) {
  for (let t = 0; t < 650 && !predicate(); ++t) m.step(STEP, { ...idle, ...input })
  assert.ok(predicate(), JSON.stringify(m.lesson))
}

test('drills require contact, retry early guards at the same distance and latch completion once', () => {
  for (const kind of ['captain', 'guard', 'heavy'] as const) {
    const m = createMatch('training', 'veteran', 1, kind)
    const lesson = m.lesson!
    assert.ok(lesson)
    assert.equal(m.actors[1].kind, kind)
    const start = m.actors.map(a => a.z)
    until(m, () => !!lesson.feedback, { guard: true })
    assert.match(lesson.feedback, /early/i)
    assert.equal(lesson.passed, 0)
    until(m, () => lesson.attempt === 2)
    assert.deepEqual(m.actors.map(a => a.z), start)
    until(m, () => m.actors[1].phase === 'windup' && m.actors[1].phaseT > .93)
    until(m, () => lesson.passed === 1, { guard: true })
    until(m, () => lesson.stage === 2)
    until(m, () => !!lesson.feedback, { guard: true })
    assert.match(lesson.feedback, /early/i)
    assert.equal(m.player.riposte, 0)
    until(m, () => m.actors[1].phase === 'windup' && m.actors[1].phaseT > .93)
    until(m, () => m.player.riposte > 0, { guard: true })
    m.step(STEP, { ...idle, cut: true })
    until(m, () => lesson.passed === 2)
    until(m, () => lesson.stage === 3)
    m.step(.1, { ...idle, thrust: true })
    until(m, () => !!lesson.feedback)
    assert.equal(lesson.passed, 2)
    until(m, () => !lesson.feedback)
    m.step(.14, { ...idle, overhead: true })
    assert.ok(m.actors[1].highGuard)
    m.step(STEP, { ...idle, thrust: true })
    until(m, () => m.status === 'victory')
    assert.equal(lesson.passed, 3)
    assert.ok(m.events.some(e => e.opening))
    assert.equal(m.events.filter(e => e.type === 'victory').length, 1)
    const time = m.time
    m.step(.25, { ...idle, cut: true })
    assert.equal(m.time, time)
    assert.equal(m.events.length, 0)
    assert.equal(m.kills, 0)
  }
})

test('a missed defense never advances to the next drill', () => {
  const m = createMatch('training', 'master')
  assert.ok(m.lesson)
  until(m, () => !!m.lesson!.feedback)
  assert.match(m.lesson.feedback, /late/i)
  until(m, () => m.lesson!.attempt === 2)
  assert.equal(m.lesson.passed, 0)
  assert.equal(m.player.hp, m.player.maxHp)
})
