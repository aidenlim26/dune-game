import test from 'node:test'
import assert from 'node:assert/strict'
import { createMatch } from '../src/combat/index.ts'
import type { CombatEvent } from '../src/shared.ts'
import { Assists } from '../src/ui/assists.ts'

test('assists require a recent shared defender and reverse the usual roles on a parry', () => {
  const assists = new Assists()
  const m = createMatch('war', 'veteran')
  const act = (type: CombatEvent['type'], source: number, target: number) =>
    assists.record({ type, source, target, x: 0, z: 0, yaw: 0 }, m)
  act('hit', 1, 12)
  assert.equal(act('death', 0, 13), '')
  assert.match(act('death', 0, 12), /Rider/)
  assert.equal(act('death', 0, 12), '')
  act('parry', 15, 0)
  assert.match(act('death', 3, 15), /Assist/)
  act('parry', 4, 16)
  assert.equal(act('death', 0, 16), '')
  act('hit', 0, 17)
  m.time = 1.6
  assert.equal(act('death', 1, 17), '')
  act('hit', 0, 18)
  assists.clear()
  assert.equal(act('death', 2, 18), '')
})
