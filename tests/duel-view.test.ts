import test from 'node:test'
import assert from 'node:assert/strict'
import { Duel } from '../server/duel.ts'
import { RemoteMatch } from '../src/online/match.ts'
import { type Frame, neutral } from '../src/online/protocol.ts'
import { companion, hostile, STEP } from '../src/shared.ts'
import { readCode } from '../src/ui/lobby.ts'

const frame = (): Frame => ({
  type: 'frame', round: 1, score: [0,0], countdown: 0, ...new Duel().snapshot(),
})

test('links or typed codes work, without treating a URL as a socket address', () => {
  assert.equal(readCode('  abcd-9x8v '), 'ABCD9X8V')
  assert.equal(readCode('https://windscar.vercel.app/#duel=ABCD9X8V'), 'ABCD9X8V')
  for (const invalid of ['#duel=01234567', 'abc', 'wss://example.org', 'ABC#duel=ABCD9X8V?x']) {
    assert.equal(readCode(invalid), '')
  }
})

test('the guest sees their own fighter, hit, and score from seat one exactly once', () => {
  const seed = frame()
  const writes: unknown[] = []
  const guest = new RemoteMatch(1, seed, 1, data => writes.push(data))
  const move = { ...neutral(Math.PI), forward: 1 }
  guest.step(STEP, move)
  assert.equal(writes.length, 0, 'no controls before ready')
  assert.equal(guest.player.id, 0)
  assert.equal(guest.player.z, seed.actors[1].z)
  assert.ok(!hostile(guest.player) && hostile(guest.actors[1]) && !companion(guest.actors[1]))
  guest.receive({ ...seed, tick: 11, events: [{ type: 'hit', source: 1, target: 0, yaw: Math.PI, x: 0, z: 0 }] })
  guest.receive({ ...seed, tick: 15 })
  guest.step(STEP, move)
  assert.equal(writes.length, 1)
  assert.deepEqual(guest.events.map(e => [e.source, e.target]), [[0, 1]])
  guest.receive({ ...seed, tick: 1, result: 0 })
  guest.step(STEP, move)
  assert.equal(guest.events.length, 0)
  assert.equal(guest.status, 'playing')
  guest.receive({ ...seed, tick: 16, result: 1, score: [0, 1] })
  guest.step(STEP, move)
  assert.equal(guest.status, 'victory')
  assert.equal(guest.online.score, '1 – 0')
  assert.equal(seed.actors[1].id, 1)
})

test('stale results cannot end a rematch and a draw awards neither side a kill', () => {
  for (const side of [0,1] as const) {
    const seed = frame()
    const view = new RemoteMatch(side, seed, 2, () => assert.fail('no input outside combat'))
    view.receive({ ...seed, result: 0 })
    view.step(STEP, neutral(0))
    assert.equal(view.status, 'playing')
    view.receive({ ...seed, round: 2, result: 'draw', time: 90 })
    view.step(STEP, neutral(0))
    assert.equal(view.status, 'draw')
    assert.equal(view.kills, 0)
  }
})
