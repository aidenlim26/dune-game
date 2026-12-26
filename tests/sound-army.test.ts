import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { Fighter } from '../src/combat/fighter.ts'
import { type Attack, type CombatEvent, type Match, STEP } from '../src/shared.ts'
import { createSound } from '../src/sound/index.ts'

// A block of combat events can arrive before the next audio render quantum.
// Hold all one-shots until explicitly released, including deflected blades.
function parameter() {
  return {
    value: 0,
    setValueAtTime(x: number) { this.value = x },
    setTargetAtTime(x: number) { this.value = x },
    linearRampToValueAtTime(x: number) { this.value = x },
    cancelScheduledValues() {},
  }
}
class NodeTap {
  gain = parameter()
  frequency = parameter()
  pan = parameter()
  Q = parameter()
  playbackRate = parameter()
  threshold = parameter()
  knee = parameter()
  ratio = parameter()
  attack = parameter()
  release = parameter()
  loop = false
  end = Infinity
  next!: NodeTap
  connect(node: NodeTap) { return this.next = node }
  stop(t: number) { this.end = t }
  disconnect() {}
  onended?(): void
  get level() { return this.next.next.gain.value }
  get balance() { return this.next.next.next.pan.value }
}

function line(t: TestContext) {
  const started: NodeTap[] = []
  class Context {
    state = 'running'
    currentTime = 0
    destination = new NodeTap()
    createBuffer(_: number, length: number, rate: number) {
      return { duration: length / rate, getChannelData: () => new Float32Array(length), copyToChannel() {} }
    }
    createBufferSource() {
      const node = new NodeTap()
      return Object.assign(node, { start() { if (!node.loop) started.push(node) } })
    }
    createGain() { return new NodeTap() }
    createStereoPanner() { return new NodeTap() }
    createBiquadFilter() { return new NodeTap() }
    createDynamicsCompressor() { return new NodeTap() }
    close() { return Promise.resolve() }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext')
  const ctx = new Context()
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: function () { return ctx } })
  const sound = createSound()
  t.after(() => {
    sound.dispose()
    if (original) Object.defineProperty(globalThis, 'AudioContext', original)
    else Reflect.deleteProperty(globalThis, 'AudioContext')
  })
  const actors = Array.from({ length: 24 }, (_, id) => new Fighter(id, id < 12 ? 'rider' : 'guard',
    id ? 4 + id / 3 : 0, id < 12 ? 0 : -1.4, id < 12 ? 0 : Math.PI, 'veteran', () => {},
    { rank: 0, hp: 100, force: 1 }))
  actors[12].x = 0
  actors[1].x = -1.5
  actors[13].x = -1.5
  const match: Match = { actors, player: actors[0], wave: 1, waves: 1, kills: 0, time: 0,
    waveTime: 0, status: 'playing', events: [], step() {} }
  sound.unlock()
  sound.setActive(true)
  function fire(type: CombatEvent['type'], source: number, target?: number, attack: Attack = 'cut', riposte = false) {
    const before = started.length
    const { x, z } = actors[target ?? source]
    sound.event({ type, source, target, attack, x, z, yaw: actors[source].yaw, damage: 50, riposte }, match)
    return started.slice(before)
  }
  return { actors, ctx, fire, sound, match, started }
}

test('a simultaneous line of allied sand leaves room for near and distant steel', t => {
  const { fire, started } = line(t)
  for (let i = 11; i > 0; i--) fire('emerge', i)
  assert.ok(started.length > 0 && started.length <= 2, 'too many overlapping sand tails: ' + started.length)
  assert.ok(started.some(s => s.balance < -0.7), 'nearest rider lost to far rank')
  assert.ok(fire('parry', 11, 23)[0]?.balance > 0.5, 'lost distant metal')
  assert.ok(fire('parry', 1, 13)[0]?.balance < -0.5, 'lost nearer metal')
  const sand = fire('emerge', 0)
  assert.equal(sand.length, 3)
  assert.ok(sand[0].level > 0.58)
  assert.ok(started.every(s => s.end === Infinity))
})

test('crowd movement cannot mask a player guard, counter grip or incoming thrust', t => {
  const { actors, fire, match, sound, started } = line(t)
  for (const actor of actors.slice(1)) actor.action = 'guard'
  sound.update(STEP, match, 0)
  actors[0].action = 'guard'
  sound.update(STEP, match, 0)
  assert.ok(started.at(-1)!.level > 0.12 && started.at(-1)!.balance === 0, 'lost local guard')
  for (let i = 23; i > 12; i--) fire('roll', i)
  const [tell] = fire('windup', 12, undefined, 'thrust')
  assert.ok(tell?.level > 0.34, 'lost thrust')
  assert.ok(fire('parry', 12, 0, 'thrust')[0]?.level > 0.56, 'lost parry')
  assert.equal(fire('windup', 0, undefined, 'reverse', true).length, 2, 'lost counter grip')
})

test('protect near warnings and the riposte through a full 12v12 exchange', t => {
  const { actors, fire, started, ctx } = line(t)
  for (let id = 2; id <= 11; id++) {
    fire('windup', id)
    fire('swing', id)
    fire('hit', id, id + 12)
  }
  for (let id = 14; id < 24; ++id) {
    fire('windup', id, undefined, 'heavy')
    fire('roll', id)
    ctx.currentTime += 0.027
  }
  // A neighbouring swordsman aims away. A thrust from the rear aims at us.
  actors[13].yaw = 0
  actors[12].z = 1.4
  actors[12].yaw = 0
  const [away] = fire('windup', 13, undefined, 'thrust')
  assert.ok(!away || away.level < 0.15, 'a turn away should not sound like a warning')
  assert.ok(fire('windup', 12, undefined, 'thrust')[0]?.level > 0.31, 'lost rear warning')
  const [blade] = fire('swing', 12, undefined, 'thrust')
  assert.ok(blade?.level > 0.28, 'lost incoming blade')
  assert.ok(fire('parry', 12, 0, 'thrust')[0]?.level > 0.56, 'lost parry')
  assert.equal(blade.end, ctx.currentTime + 0.01)
  assert.equal(fire('swing', 0, undefined, 'sweep', true).length, 2, 'lost counter blade')
  const counter = fire('hit', 0, 12, 'sweep', true)
  assert.ok(counter.length >= 2 && counter[0].level > 0.39, 'lost riposte contact')
  for (const actor of actors) fire('death', actor.id, actor.id < 12 ? 12 : 1)
  assert.ok(started.length <= 17, 'three wind layers require three remaining voices')
  assert.deepEqual(started.filter(s => s.end !== Infinity), [blade])
})

test('parallel thrusts down adjacent files cannot drown out the point aimed at the player', t => {
  const { actors, fire, started } = line(t)
  for (const id of [13, 14, 15, 16]) {
    actors[id].x = id % 2 ? -2.45 : 2.45
    actors[id].z = id < 15 ? -0.4 : -1.25
    fire('windup', id, undefined, 'thrust')
  }
  assert.ok(started.length && started.every(s => s.level < 0.13), 'other files should stay in the background')
  assert.ok(fire('windup', 12, undefined, 'thrust')[0]?.level > 0.34, 'lost point aimed at player')
})

test('keep all 17 one-shots until a deflected blade fades, then reuse its slot', t => {
  const { fire, started, ctx } = line(t)
  for (const id of [11, 1]) fire('emerge', id)
  fire('hit', 11, 23)
  fire('hit', 10, 22, 'heavy')
  fire('block', 1, 13)
  fire('windup', 12, undefined, 'heavy')
  const [blade] = fire('swing', 12, undefined, 'heavy')
  fire('parry', 12, 0, 'heavy')
  fire('windup', 0, undefined, 'reverse', true)
  fire('swing', 0, undefined, 'reverse', true)
  fire('hit', 0, 12, 'reverse', true)
  assert.ok(fire('emerge', 0)[0]?.level > 0.58, 'lost local sand under pressure')
  assert.equal(started.length, 17)
  assert.equal(fire('roll', 0).length, 0)
  assert.equal(blade.end, 0.01)
  ctx.currentTime = blade.end
  blade.onended!()
  assert.equal(fire('roll', 0).length, 1)
  assert.ok(started.every(s => s === blade || s.end === Infinity))
})
