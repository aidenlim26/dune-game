import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Footfalls, locate } from '../src/sound/scene.ts'
import { takes } from '../src/sound/takes.ts'

test('a left turn moves a source straight ahead to the right ear', () => {
  const front = locate(0, -2, 0)
  const back = locate(0, 2, 0)
  const left = locate(-2, 0, 0)
  const right = locate(2, 0, 0)
  assert.equal(front.pan, 0)
  assert.ok(Math.abs(back.pan) < 1e-6)
  assert.ok(back.cutoff < front.cutoff * 0.6)
  assert.ok(back.gain > front.gain * 0.8, 'warnings behind you should stay audible')
  assert.ok(right.pan > 0.7)
  assert.equal(left.pan, -right.pan)
  assert.equal(locate(0, -2, Math.PI / 2).pan, right.pan)
  assert.equal(locate(0, -2, -Math.PI / 2).pan, left.pan)
  assert.ok(locate(9, 0, 0).gain < right.gain * 0.45)
  assert.deepEqual(locate(0, 0, 1.1), { pan: 0, gain: 1, cutoff: 16000 })
})

test('boot contacts alternate at animation cadence, independent of frame rate', () => {
  for (const fps of [30, 60, 120]) {
    const gait = new Footfalls()
    const actor = { vx: 0, vz: -4.25, action: 'idle', phase: 'none', sprinting: false } as const
    const landings: number[] = []
    for (let i = 0; i < fps * 4; ++i) {
      const side = gait.advance(actor, 1 / fps)
      if (side) landings.push(side)
    }
    assert.equal(landings.length, 14)
    assert.ok(landings.every((side, i) => side === (i % 2 ? 1 : -1)))
    for (const action of ['idle', 'burrow', 'dead', 'roll', 'stagger', 'attack'] as const) {
      const next = { ...actor, action, phase: 'active' as const, vz: action === 'idle' ? 0 : -12 }
      for (let i = 0; i < fps; i++) assert.equal(gait.advance(next, 1 / fps), 0)
    }
  }
})

test('all takes fit in the FLAC stream, with space to resample each boundary', () => {
  const bank = readFileSync(new URL('../public/sound/windscar.flac', import.meta.url))
  assert.equal(bank.toString('ascii', 0, 4), 'fLaC')
  assert.equal(bank[4] & 127, 0, 'expected STREAMINFO')
  const rate = bank.readUIntBE(18, 3) >>> 4
  const samples = bank.readUIntBE(21, 5) % (2 ** 36)
  assert.equal(rate, 32000)
  let end = -1
  for (const [cue, group] of Object.entries(takes)) {
    for (const [start, duration] of group) {
      assert.ok(start > end + 0.01 && duration > 0.05, cue)
      end = start + duration
    }
  }
  assert.ok(Math.abs(samples / rate - end - 0.016) < 1 / rate)
})
