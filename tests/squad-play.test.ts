import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMatch } from '../src/combat/index.ts'
import { BattleClock } from '../src/play/clock.ts'
import { ReplayBuffer } from '../src/play/replay.ts'
import { STEP } from '../src/shared.ts'
import type { CombatEvent } from '../src/shared.ts'

const strike: CombatEvent = { type: 'death', source: 5, target: 2, x: 0, z: 0, yaw: 0 }

test('the player keeps moving in real time while other fighters exchange hits', () => {
  const clock = new BattleClock()
  for (const type of ['hit', 'parry', 'block', 'break', 'death'] as const) {
    clock.impact({ ...strike, type })
    assert.equal(clock.frozen, false, type)
    let ticks = 0
    clock.advance(STEP * 8, () => ticks++)
    assert.equal(ticks, 8, type)
  }
  clock.impact({ ...strike, target: 0 })
  assert.equal(clock.frozen, true)
  clock.reset()
  clock.impact({ ...strike, source: 0, target: 3 })
  assert.equal(clock.frozen, true)
})

for (const result of ['victory', 'defeat'] as const) {
  test('the ' + result + ' replay follows the deciding blow during simultaneous deaths', () => {
    const m = createMatch('rush', 'veteran')
    const buffer = new ReplayBuffer()
    buffer.reset(m)
    const finishing = result === 'victory' ? { ...strike, source: 1, target: 4 } : { ...strike, source: 6, target: 0 }
    m.events.push(finishing, strike)
    m.status = result
    buffer.record(m)
    const clip = buffer.clip()
    assert.ok(clip)
    assert.equal(clip.attackerId, finishing.source)
    assert.equal(clip.victimId, finishing.target)
    assert.ok(clip.advance())
    assert.deepEqual(clip.match.events, [finishing, strike])
  })
}
