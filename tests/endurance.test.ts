import assert from 'node:assert/strict'
import test from 'node:test'
import { Controller } from '../src/combat/controller.ts'
import { Fighter } from '../src/combat/fighter.ts'
import { createMatch } from '../src/combat/index.ts'
import { STEP, type Input, type Mode } from '../src/shared.ts'

const run: Input = { forward: 1, right: 0, sprint: true, guard: false, yaw: 0,
  cut: false, holdCut: false, thrust: false, overhead: false, kick: false, evade: false, burrow: false }

test('the local rider can sprint for 25 s, then recover and sprint again', () => {
  const p = new Fighter(0, 'rider', 0, 0, 0, 'master', () => {})
  const controller = new Controller(() => {})
  const tick = (input: Input) => {
    p.begin(STEP, false, true)
    controller.tick(STEP, input, p, [p])
    p.integrate(STEP)
    p.measure(STEP)
  }
  for (let i = 0; i < 3000; ++i) {
    tick({ ...run, yaw: i * STEP })
    assert.ok(p.sprinting, 'sprint ended at ' + (i * STEP).toFixed(2) + ' seconds')
  }
  assert.ok(p.stamina < 1e-6)
  tick(run)
  tick(run)
  assert.ok(!p.sprinting)
  for (let i = 0; i < 540; ++i) tick({ ...run, sprint: false, forward: 0 })
  assert.equal(p.stamina, 300)
  tick(run)
  assert.ok(p.sprinting)
})

test('only the local rider gets the larger reserve, in every mode and difficulty', () => {
  for (const mode of ['duel', 'battle', 'gauntlet', 'rush', 'war'] as Mode[]) {
    for (const difficulty of ['recruit', 'veteran', 'master'] as const) {
      const m = createMatch(mode, difficulty)
      assert.equal(m.player.maxStamina, 300)
      for (const a of m.actors) {
        assert.equal(a.stamina, a === m.player ? 300 : 100)
        assert.equal(a.stamina, a.maxStamina)
      }
    }
  }
})
