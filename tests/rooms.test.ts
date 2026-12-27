import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { Rooms, type Peer } from '../server/rooms.ts'
import { serveDuels } from '../server/socket.ts'
import { CODE, neutral, pack, type Notice, type Frame } from '../src/online/protocol.ts'

class Tab implements Peer {
  messages: Notice[] = []
  send(message: Notice) { this.messages.push(message) }
  end(reason: Extract<Notice, { type: 'error' }>['reason']) { this.messages.push({ type: 'error', reason }) }
  last<T extends Notice['type']>(type: T) {
    return this.messages.findLast(m => m.type === type) as Extract<Notice, { type: T }>
  }
}
function create() {
  const r = new Rooms(), a = new Tab(), b = new Tab()
  r.receive(a, { type: 'host' }, 0)
  const { code } = a.last('seat')
  assert.match(code, CODE)
  r.receive(b, { type: 'join', code }, 0)
  const ready = (peer: Tab, round = 0, now = 0) => r.receive(peer, { type: 'ready', round }, now)
  const input = { type: 'input', round: 1, controls: [0, 1, 0, pack({ ...neutral(0), cut: true })] }
  return { r, a, b, code, ready, input }
}
function pump(r: Rooms, from: number, to: number) {
  for (let i = 1; i <= (to - from) * 10; i++) r.pump(from + i / 10)
}

test('a private room admits exactly two distinct sockets, never reassigns or leaks their credentials', () => {
  const { r, a, b, code } = create()
  const c = new Tab()
  r.receive(a, { type: 'host' }, 0)
  r.receive(c, { type: 'join', code }, 0)
  assert.equal(c.last('error').reason, 'full')
  assert.equal(r.size, 1)
  assert.equal(a.last('seat').seat, 0)
  assert.equal(b.last('seat').seat, 1)
  assert.ok(!JSON.stringify(b.messages).includes(a.last('seat').token))
  r.receive(c, { type: 'join', code: code === 'AAAAAAAA' ? 'BAAAAAAA' : 'AAAAAAAA' }, 0)
  assert.equal(c.last('error').reason, 'missing')
  r.receive(a, { type: 'leave' }, 1)
  assert.equal(r.size, 0)
  assert.equal(b.last('error').reason, 'left')
})

test('one vote, old round inputs and forged results cannot start or change a match', () => {
  const { r, a, b, ready, input } = create()
  ready(a); ready(a)
  pump(r, 0, 1)
  assert.equal(a.last('room').round, 0)
  ready(b, 0, 1)
  r.receive(a, input, 1)
  pump(r, 1, 4)
  r.receive(a, { type: 'frame', result: 0, round: 1 }, 4)
  r.receive(b, { ...input, round: 0 }, 4)
  pump(r, 4, 5)
  const frame = a.last('frame')
  assert.equal(frame.result, null)
  assert.ok(frame.time > 0)
  assert.deepEqual(frame.actors.map(f => f.z), [2.7,-2.7])
  assert.deepEqual(frame, b.last('frame'))
})

test('loss freezes damage, rejects intruders, recovers the same seat, then expires gracefully', () => {
  const { r, a, b, ready, code, input } = create()
  ready(a); ready(b)
  pump(r, 0, 4)
  r.receive(a, input, 4)
  r.disconnect(b, 4)
  const tick = a.last('frame').tick
  pump(r, 4, 10)
  assert.equal(a.last('frame').tick, tick)
  assert.ok(a.last('room').interrupted)
  const guest = new Tab()
  for (const token of [undefined, 'fake', a.last('seat').token]) {
    const intruder = new Tab()
    r.receive(intruder, { type: 'join', code, token }, 10)
    assert.equal(intruder.last('error').reason, 'full')
  }
  r.receive(guest, { type: 'join', code, token: b.last('seat').token }, 10)
  assert.equal(guest.last('seat').seat, 1)
  assert.equal(guest.last('frame').tick, tick)
  assert.equal(guest.last('frame').countdown, 3)
  pump(r, 10, 14)
  assert.ok(guest.last('frame').tick > tick)
  r.disconnect(a, 14)
  r.pump(24)
  assert.equal(guest.last('error').reason, 'timeout')
  assert.equal(r.size, 0)
})

test('score commits once, then both must opt into a new round with fresh health', () => {
  const { r, a, b, ready, input } = create()
  ready(a); ready(b)
  pump(r, 0, 4)
  for (let t = 40; t <= 250; t++) {
    r.receive(a, input, t / 10)
    r.pump(t / 10)
  }
  const last: Frame = a.last('frame')
  assert.deepEqual(last.score, [1, 0])
  assert.equal(last.result, 0)
  assert.ok(last.actors[1].hp === 0)
  ready(a, 1, 26); ready(b, 0, 26)
  assert.equal(a.last('room').round, 1)
  ready(b, 1, 26)
  const next = b.last('frame')
  assert.equal(next.round, 2)
  assert.equal(next.actors[1].hp, 240)
  assert.deepEqual(next.score, [1, 0])
  assert.equal(next.result, null)
  r.pump(276)
  assert.equal(r.size, 0)
})

test('upgrade rejects a different web origin, accepts same origin, and drops invalid payloads', async t => {
  const http = createServer()
  serveDuels(http, true)
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  t.after(() => { http.close() })
  const address = http.address()
  assert.ok(address && typeof address !== 'string')
  const host = '127.0.0.1:' + address.port
  const connect = (origin: string) => new WebSocket('ws://' + host + '/api/duel', { origin })
  const denied = connect('https://example.org')
  await assert.rejects(once(denied, 'open'), /403/)
  const ws = connect('http://' + host)
  await once(ws, 'open')
  ws.send(JSON.stringify({ type: 'host' }))
  const [hello] = await once(ws, 'message')
  assert.equal(JSON.parse(hello.toString()).type, 'seat')
  ws.send('{bad')
  const [code] = await once(ws, 'close')
  assert.equal(code, 1007)
})

test('an unstarted invitation expires before it could promise a truncated round', () => {
  const { r, a, b } = create()
  const lifetime = a.last('room').startsLeft
  assert.ok(lifetime > 120 && lifetime < 180)
  r.pump(lifetime)
  assert.equal(a.last('error').reason, 'expired')
  assert.equal(b.last('error').reason, 'expired')
  assert.equal(r.size, 0)
})
