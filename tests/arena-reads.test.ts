import assert from 'node:assert/strict'
import test from 'node:test'
import { Fighter } from '../src/combat/fighter.ts'
import { BladeReads } from '../src/combat/reads.ts'
import { STEP, type Attack, type Difficulty } from '../src/shared.ts'

function exchange(difficulty: Difficulty, line: Attack, pause = 0) {
  const p = new Fighter(0, 'rider', 0, 0, 0, difficulty, () => {})
  const guard = new Fighter(1, 'guard', 0, -1.3, Math.PI, difficulty, () => {}, { rank: 1, hp: 124, force: 1 })
  const reads = new BladeReads(guard, () => .15)
  let time = 0
  function advance() {
    time += STEP
    p.begin(STEP, false, true)
    guard.begin(STEP, false, true)
    return reads.respond(p, time, 1.3)
  }
  for (let n = 0; n < 2; n++) {
    p.strike('cut')
    for (let i = 0; i < 70; i++) assert.equal(advance(), 0)
  }
  for (let i = 0; i < pause; i++) assert.equal(advance(), 0)
  p.strike(line)
  for (let i = 0; i < 65; i++) {
    if (advance()) return guard.action
  }
  return 'open'
}

test('formation soldiers anticipate a repeated cut only after seeing the same line three times', () => {
  assert.equal(exchange('veteran', 'cut'), 'guard')
  assert.equal(exchange('veteran', 'thrust'), 'open')
  assert.equal(exchange('veteran', 'cut', 180), 'open')
  assert.equal(exchange('recruit', 'cut'), 'open')
})
