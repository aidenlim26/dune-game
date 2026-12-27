import test from 'node:test'
import assert from 'node:assert/strict'
import { Duel } from '../server/duel.ts'
import { neutral, pack, presses, unpack, ROUND } from '../src/online/protocol.ts'
import { companion, opposed, STEP } from '../src/shared.ts'

test('only bounded controls can reach a duel', () => {
  for (const raw of [null, {}, 'cut', [], [1,0,0], [0,0,Infinity,1], [0,2,0,1], [0,0,'0',0],
    [0,0,0,-1], [0,0,0,.4], [0,0,0,2 ** 17], [0,0,0,1,'winner']]) assert.equal(unpack(raw), null)
  for (const key of presses) {
    const bits = pack({ ...neutral(0), [key]: true, guard: true, holdEvade: true })
    const input = unpack([-1,1,Math.PI,bits])!
    assert.equal(input[key], true)
    assert.equal(input.guard && input.holdEvade, true)
    assert.equal(pack(input), bits)
  }
})

test('equal riders are enemies and either side can win with the normal melee controller', () => {
  for (const seat of [0, 1] as const) {
    const duel = new Duel()
    const [a,b] = duel.actors
    assert.ok(opposed(a,b) && !companion(b))
    assert.deepEqual([a.hp, b.hp, a.stamina, b.stamina], [240,240,300,300])
    const first = duel.snapshot()
    const self = duel.actors[seat], other = duel.actors[1-seat]
    for (let t = 0; t < 2400 && duel.result === null; t++) {
      const input = neutral(Math.atan2(self.x - other.x, self.z - other.z))
      input.forward = 1
      if (t % 72 === 0) duel.input(seat, { ...input, cut: true })
      duel.input(seat, input)
      duel.step()
    }
    assert.equal(duel.result, seat)
    assert.equal(first.actors[1-seat].hp, 240)
    assert.equal(JSON.stringify(first).includes('contacted'), false)
    const end = duel.snapshot()
    assert.equal(end.events.filter(e => e.type === 'death').length, 1)
    for (let t = 0; t < 240; t++) {
      duel.input(seat, { ...neutral(0), burrow: true })
      duel.step()
    }
    assert.equal(duel.time, end.time)
    assert.deepEqual(duel.snapshot().events, [])
    assert.ok(duel.settled)
  }
})

test('a lost key-up expires, repeated inputs cannot fast-forward and health breaks timeout ties', () => {
  for (const tied of [true,false]) {
    const duel = new Duel()
    for (let i = 0; i < 500; i++) duel.input(0, { ...neutral(0), right: 1 })
    assert.equal(duel.time, 0)
    for (let i = 0; i < 180; i++) duel.step()
    assert.ok(Math.abs(duel.actors[0].vx) < .01)
    if (!tied) duel.actors[0].hp--
    for (let i = 180; i < ROUND / STEP; i++) duel.step()
    assert.equal(duel.result, tied ? 'draw' : 1)
  }
})
