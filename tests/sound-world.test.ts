import assert from 'node:assert/strict'
import test from 'node:test'
import { createSound } from '../src/sound/index.ts'
import { Mixer } from '../src/sound/mixer.ts'
import { takes } from '../src/sound/takes.ts'

class Param {
  value = 0
  setValueAtTime(x: number) { this.value = x }
  setTargetAtTime(x: number) { this.value = x }
  linearRampToValueAtTime(x: number) { this.value = x }
  cancelScheduledValues() {}
}

class Tap {
  gain = new Param()
  frequency = new Param()
  Q = new Param()
  pan = new Param()
  playbackRate = new Param()
  threshold = new Param()
  knee = new Param()
  ratio = new Param()
  attack = new Param()
  release = new Param()
  next!: Tap
  connect(dest: Tap) { return this.next = dest }
}

class Source extends Tap {
  buffer!: AudioBuffer
  loop = false
  offset = 0
  stopped = false
  start(_time: number, offset = 0) { this.offset = offset }
  stop() { this.stopped = true }
}

class Context {
  state = 'running'
  currentTime = 1
  destination = new Tap()
  sources: Source[] = []
  createBuffer(n: number, length: number, sampleRate: number) {
    const data = Array.from({ length: n }, () => new Float32Array(length))
    return { sampleRate, numberOfChannels: n, length, duration: length / sampleRate,
      getChannelData: (i: number) => data[i],
      copyToChannel: (samples: Float32Array, i: number) => data[i].set(samples),
    } as AudioBuffer
  }
  createBufferSource() {
    const source = new Source()
    this.sources.push(source)
    return source
  }
  createGain() { return new Tap() }
  createStereoPanner() { return new Tap() }
  createBiquadFilter() { return new Tap() }
  createDynamicsCompressor() { return new Tap() }
  close() { this.state = 'closed'; return Promise.resolve() }
  get loops() { return this.sources.filter(s => s.loop && !s.stopped) }
}

test('selection before unlock survives pause and replay reset until the next battle', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext')
  const ctx = new Context()
  Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: function () { return ctx } })
  const sound = createSound()
  t.after(() => {
    sound.dispose()
    if (original) Object.defineProperty(globalThis, 'AudioContext', original)
    else Reflect.deleteProperty(globalThis, 'AudioContext')
  })
  sound.setArmy('captain')
  assert.equal(ctx.sources.length, 0)
  sound.unlock()
  sound.setActive(true)
  const coast = ctx.loops
  assert.equal(coast.length, 3)
  sound.setActive(false)
  sound.reset()
  sound.unlock()
  sound.setActive(true)
  sound.setArmy('captain')
  assert.equal(ctx.sources.length, 3)
  sound.setActive(false)
  sound.reset()
  sound.setArmy('heavy')
  assert.equal(ctx.loops.length, 3)
  assert.equal(coast.filter(s => !s.stopped).length, 1, 'only the common crosswind should remain')
  sound.setArmy('guard')
  assert.equal(ctx.loops.length, 1, 'desert fallback without the atlas')
  sound.setArmy(undefined)
  assert.deepEqual(ctx.loops, [coast[0]])
  sound.dispose()
  assert.equal(ctx.state, 'closed')
})

test('late decoding keeps the storm, wet steps use one slot, and desert playback recovers', () => {
  const ctx = new Context()
  const mix = new Mixer(ctx as unknown as AudioContext)
  mix.setArmy('captain')
  mix.volume(1)
  mix.play('foot', 0.2)
  const fallback = ctx.sources.at(-1)!
  assert.ok(fallback.buffer.getChannelData(0).some(x => x !== 0))
  const storm = ctx.loops
  const shore = storm.at(-1)!.next.pan
  mix.listen({ x: 0, z: 0 }, Math.PI / 3)
  mix.update(0, false, false)
  assert.ok(shore.value > 0.25, 'the sea should be on the right')
  mix.listen({ x: 0, z: 0 }, -2 * Math.PI / 3)
  mix.update(0, false, false)
  assert.ok(shore.value < -0.25, 'the sea should stay put as the camera turns')
  const dry = ctx.createBuffer(1, 46 * 32000, 32000)
  for (const [start] of takes.foot) dry.getChannelData(0)[Math.round(start * 32000) + 640] = 0.7
  const original = dry.getChannelData(0).slice()
  mix.load(dry)
  assert.deepEqual(ctx.loops, storm)
  ctx.currentTime++
  const count = ctx.sources.length
  mix.play('foot', 0.2)
  assert.equal(ctx.sources.length, count + 1)
  const wet = ctx.sources.at(-1)!
  assert.notEqual(wet.buffer, dry)
  assert.notEqual(wet.buffer, fallback.buffer)
  assert.deepEqual(dry.getChannelData(0), original)
  for (const [start, duration] of takes.foot) {
    const step = wet.buffer.getChannelData(0).subarray(Math.round(start * 32000), Math.round((start + duration) * 32000))
    assert.ok(step[640] > 0.3, 'preserve the heel contact')
    assert.ok(step.subarray(900, 5200).some(x => Math.abs(x) > 0.03), 'missing water displaced by the boot')
    assert.ok(step.subarray(-320).every(x => x === 0), 'bleed across takes')
  }
  mix.reset()
  mix.setArmy(undefined)
  assert.equal(ctx.loops.length, 3)
  assert.deepEqual(ctx.loops.slice(1).map(s => s.buffer === dry && s.playbackRate.value), [0.895, 0.813])
  const n = ctx.sources.length
  mix.setArmy('guard')
  mix.play('foot', 0.2)
  assert.equal(ctx.sources.length, n + 1)
  assert.equal(ctx.sources.at(-1)!.buffer, dry)
})

test('the foundry stays low, the surf rises in sets and the stereo gusts stay below contact level', () => {
  const ctx = new Context()
  const mix = new Mixer(ctx as unknown as AudioContext)
  function measure(data: Float32Array) {
    let power = 0, high = 0, peak = 0
    for (let i = 0; i < data.length; ++i) {
      const x = data[i]
      peak = Math.max(peak, Math.abs(x))
      power += x * x
      high += (x - (data[i - 1] ?? data.at(-1)!)) ** 2
    }
    return { rms: Math.sqrt(power / data.length), brightness: high / power, peak }
  }
  function sky(army: 'heavy' | 'captain') {
    mix.setArmy(army)
    const [, air, horizon] = ctx.loops
    const left = air.buffer.getChannelData(0)
    const right = air.buffer.getChannelData(1)
    const far = horizon.buffer.getChannelData(0)
    assert.notDeepEqual(left, right, 'the diffuse gusts collapsed to mono')
    for (const data of [left, right, far]) {
      const { rms, peak } = measure(data)
      assert.ok(rms > 0.045 && rms < 0.13 && peak < 0.8, army + ' at the weather fader')
    }
    return { far, haze: measure(left), horizon: measure(far), rate: horizon.buffer.sampleRate }
  }
  const factory = sky('heavy')
  const storm = sky('captain')
  assert.ok(factory.horizon.brightness < storm.horizon.brightness / 10)
  assert.ok(storm.haze.brightness > factory.haze.brightness * 1.3)
  const quiet = measure(storm.far.subarray(4 * storm.rate, 4.7 * storm.rate))
  const breaking = measure(storm.far.subarray(5 * storm.rate, 5.7 * storm.rate))
  assert.ok(breaking.rms > quiet.rms * 1.8)
})
