import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { Fighter } from '../src/combat/fighter.ts'
import { STEP, type Attack, type CombatEvent, type Kind, type Match } from '../src/shared.ts'
import { createSound } from '../src/sound/index.ts'

// Exercise the real mixer without a device. No source finishes during
// this render frame, so every earlier layer counts against the budget.
function param() {
  return {
    value: 0,
    cancelScheduledValues() {},
    setValueAtTime(x: number) { this.value = x },
    linearRampToValueAtTime(x: number) { this.value = x },
    setTargetAtTime(x: number) { this.value = x },
  }
}
class Tap {
  gain = param()
  frequency = param()
  Q = param()
  pan = param()
  playbackRate = param()
  threshold = param()
  ratio = param()
  knee = param()
  attack = param()
  release = param()
  loop = false
  stopped = false
  next!: Tap
  connect(dest: Tap) { return this.next = dest }
  stop() { this.stopped = true }
  // The one-shot signal path is source → filter → gain → panner.
  get level() { return this.next.next.gain.value }
  get balance() { return this.next.next.next.pan.value }
}

function scene(t: TestContext) {
  const started: Tap[] = []
  const output = new Tap()
  let master!: Tap
  class Context {
    currentTime = 0
    state = 'running'
    destination = output
    createBuffer(_: number, n: number, rate: number) {
      return { duration: n / rate, getChannelData: () => new Float32Array(n), copyToChannel() {} }
    }
    createBufferSource() {
      const node = new Tap()
      return Object.assign(node, { start() { if (!node.loop) started.push(node) } })
    }
    createGain() {
      const gain = new Tap()
      gain.connect = dest => {
        if (dest === output) master = gain
        return gain.next = dest
      }
      return gain
    }
    createBiquadFilter() { return new Tap() }
    createStereoPanner() { return new Tap() }
    createDynamicsCompressor() { return new Tap() }
    close() { return Promise.resolve() }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext')
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: Context })
  const audio = createSound()
  t.after(() => {
    audio.dispose()
    if (original) Object.defineProperty(globalThis, 'AudioContext', original)
    else Reflect.deleteProperty(globalThis, 'AudioContext')
  })
  const kinds: Kind[] = ['rider', 'rider', 'rider', 'guard', 'captain', 'heavy', 'guard', 'guard']
  const actors = kinds.map((kind, id) => new Fighter(id, kind,
    [0, -1.45, 1.45, -1.45, 1.45, 0, -2.25, 2.25][id], id > 2 ? -1.2 : 0, 0, 'veteran', () => {}))
  const match: Match = { actors, player: actors[0], wave: 1, waves: 1, kills: 0, time: 0,
    waveTime: 0, status: 'playing', events: [], step() {} }
  audio.unlock()
  audio.setActive(true)
  audio.update(STEP, match, 0)
  function fire(type: CombatEvent['type'], source: number, target?: number, attack: Attack = 'cut') {
    const before = started.length
    const { x, z, yaw } = actors[target ?? source]
    audio.event({ type, source, target, attack, x, z, yaw, damage: 51 }, match)
    return started.slice(before)
  }
  return { audio, match, fire, started, master }
}

test('two close blades and their contacts leave room for the warning, local parry and counter', t => {
  const { fire, started } = scene(t)
  for (const id of [1, 2]) {
    const [cloth] = fire('windup', id)
    assert.ok(cloth?.level < 0.15, 'an allied grip must not sound like a threat')
    fire('swing', id, undefined, 'sweep')
  }
  const left = fire('hit', 1, 3, 'sweep')
  fire('hit', 1, 6, 'sweep')
  const right = fire('hit', 2, 4, 'sweep')
  fire('hit', 2, 7, 'sweep')
  assert.ok(left.length && left.every(s => s.balance < -0.5))
  assert.ok(right.length && right.every(s => s.balance > 0.5))
  for (const [source, target] of [[3, 1], [4, 2]]) fire('parry', source, target)
  for (const id of [1, 2]) {
    fire('death', id, id + 2)
    fire('roll', id)
    fire('emerge', id)
  }
  fire('windup', 6, undefined, 'heavy')
  const [tell] = fire('windup', 5)
  assert.ok(tell?.level > 0.34, 'lost the close warning')
  assert.ok(fire('parry', 5, 0)[0]?.level > 0.56, 'lost the player parry')
  assert.equal(fire('swing', 0, undefined, 'sweep').length, 2)
  const counter = fire('hit', 0, 6, 'sweep')
  assert.ok(counter.length >= 2 && counter[0].level > 0.35)
  for (const attack of ['kick', 'thrust'] as const) fire('windup', 7, undefined, attack)
  assert.equal(started.length, 17)
})

test('allied sand and guard cues stay at their source, with independent local controls', t => {
  const { audio, match, fire, started, master } = scene(t)
  for (const type of ['burrow', 'emerge'] as const) {
    const left = fire(type, 1)
    const right = fire(type, 2)
    assert.ok(left.length && left.every(s => s.balance < -0.7 && s.level < 0.4))
    assert.ok(right.length && right.every(s => s.balance > 0.7 && s.level < 0.4))
  }
  match.actors[2].action = 'guard'
  const n = started.length
  audio.update(STEP, match, Math.PI)
  assert.equal(started.length, n + 1)
  assert.ok(started.at(-1)!.balance < -0.7)
  assert.equal(fire('emerge', 0).length, 3)
  audio.setVolume(0.5)
  assert.equal(master.gain.value, 0.19)
  audio.setVolume(0)
  assert.equal(master.gain.value, 0)
  assert.equal(fire('windup', 5).length, 0)
  audio.setVolume(1)
  audio.setActive(false)
  assert.equal(master.gain.value, 0)
  assert.ok(started.every(s => s.stopped))
  assert.equal(fire('parry', 5, 0).length, 0)
})

test('an off-axis fight cannot consume the next close warning of the same kind', t => {
  const { match, fire } = scene(t)
  match.actors[3].x = -4
  const [far] = fire('windup', 3)
  const [near] = fire('windup', 5)
  assert.ok(far?.balance < -0.7 && far.level > 0)
  assert.ok(near?.level > 0.34 && near.level > far.level * 3)
})

test('both allied eruptions remain audible after the player dives into the opening fight', t => {
  const { fire, started } = scene(t)
  fire('wave', 3)
  for (const id of [0, 1, 2]) fire('burrow', id)
  fire('emerge', 0)
  fire('swing', 0, undefined, 'rise')
  assert.ok(started.length >= 8)
  assert.ok(fire('emerge', 1)[0]?.balance < -0.7)
  assert.ok(fire('emerge', 2)[0]?.balance > 0.7)
  assert.ok(fire('break', 1, 3, 'rise')[0]?.balance < -0.5)
  assert.ok(fire('break', 2, 4, 'rise')[0]?.balance > 0.5)
})

test('long sand tails and secondary swings leave space for impacts on both flanks', t => {
  const { fire, match } = scene(t)
  for (const id of [1, 2]) {
    fire('emerge', id)
    fire('windup', id)
    fire('swing', id, undefined, 'sweep')
  }
  for (const id of [6, 7]) {
    match.actors[id].x *= 2
    fire('swing', id)
  }
  fire('windup', 5, undefined, 'heavy')
  assert.ok(fire('hit', 6, 1)[0]?.balance < -0.7)
  assert.ok(fire('hit', 7, 2)[0]?.balance > 0.7)
})
