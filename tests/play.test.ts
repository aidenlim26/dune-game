import { test } from 'node:test'
import assert from 'node:assert/strict'
import { InputBuffer } from '../src/play/input.ts'
import { BattleClock } from '../src/play/clock.ts'
import { Flow } from '../src/play/flow.ts'
import { defaultSettings, validateSettings } from '../src/play/preferences.ts'
import { STEP } from '../src/shared.ts'

test('a short attack survives a hit stop, then fires only once on the next fixed tick', () => {
  const controls = new InputBuffer()
  const clock = new BattleClock()
  clock.impact({ type: 'parry', source: 0, x: 0, z: 0, yaw: 0 })
  const clicks: boolean[] = []
  function step() { clicks.push(controls.consume(0).cut) }
  controls.down('Mouse0')
  controls.up('Mouse0')
  clock.advance(.05, step)
  assert.deepEqual(clicks, [])
  clock.advance(.022, step)
  assert.deepEqual(clicks, [true, false])
  assert.ok(clock.blend >= 0 && clock.blend < 1)
})

test('chorded movement survives a short guard tap, wheel, repeats and release', () => {
  const input = new InputBuffer()
  for (const code of ['KeyD', 'KeyA', 'ShiftRight', 'KeyW', 'Mouse2']) input.down(code)
  input.up('Mouse2')
  const a = input.consume(-2)
  assert.equal(a.guard, true)
  assert.equal(a.right, 0)
  assert.equal(a.forward, 1)
  assert.equal(a.yaw, -2)
  assert.equal(a.sprint, true)
  input.up('KeyA')
  input.wheel(90)
  const b = input.consume(-2)
  assert.equal(b.right, 1)
  assert.equal(b.guard, false)
  assert.equal(b.overhead, true)
  input.wheel(-30)
  assert.ok(input.consume(1).thrust)
  assert.equal(input.down('toString'), false)
  input.down('Space')
  assert.equal(input.consume(0).evade, true)
  input.down('Space')
  assert.equal(input.consume(0).evade, false)
  input.down('KeyQ')
  input.down('Mouse0')
  input.down('Mouse2')
  input.clear()
  assert.deepEqual(input.consume(0), new InputBuffer().consume(0))
})

test('fixed tick budget stays bounded across refresh rates, hitches and restarts', () => {
  const run = (hz: number) => {
    const clock = new BattleClock()
    let ticks = 0
    const step = (dt: number) => {
      assert.equal(dt, STEP)
      if (++ticks === 18) clock.impact({ type: 'death', source: 0, x: 0, z: 0, yaw: 0 })
    }
    for (let i = 0; i < hz; i++) clock.advance(1 / hz, step)
    assert.ok(clock.blend >= 0 && clock.blend < 1)
    const before = ticks
    clock.reset()
    assert.equal(clock.blend, 0)
    assert.equal(clock.frozen, false)
    for (const invalid of [0, -3, NaN, Infinity]) assert.equal(clock.advance(invalid, step), 0)
    clock.advance(600, step)
    assert.equal(ticks - before, 12)
    return before
  }
  for (const hz of [30, 60, 72, 120, 144, 165, 240]) assert.equal(run(hz), 100)
})

test('paused panels cannot unpause or replace a match, final hits are irreversible', () => {
  for (const outcome of ['victory', 'defeat'] as const) {
    const flow = new Flow()
    assert.equal(flow.resume(), false)
    assert.equal(flow.start('battle'), true)
    assert.equal(flow.open('controls'), false)
    assert.equal(flow.start('duel'), false)
    assert.ok(flow.pause())
    assert.ok(flow.open('settings'))
    assert.equal(flow.resume(), false)
    assert.equal(flow.title(), false)
    assert.equal(flow.start('duel'), false)
    assert.equal(flow.finish(outcome), false)
    assert.ok(flow.back())
    assert.ok(flow.resume())
    assert.ok(flow.finish(outcome))
    assert.equal(flow.finish(outcome === 'victory' ? 'defeat' : 'victory'), false)
    assert.equal(flow.start('battle'), false)
    assert.equal(flow.pause(), false)
    assert.equal(flow.title(), false)
    assert.equal(flow.active, true)
    assert.equal(flow.playing, false)
    assert.equal(flow.settle(1), false)
    assert.equal(flow.settle(.33), true)
    assert.equal(flow.screen, outcome)
    assert.equal(flow.active, false)
    assert.ok(flow.start('duel'))
    assert.equal(flow.outroTime, 0)
    assert.equal(flow.outcome, null)
    assert.ok(flow.pause() && flow.title())
    assert.equal(flow.screen, 'title')
  }
})

test('stored preferences repair invalid entries and respect reduced motion on first launch', () => {
  assert.deepEqual(validateSettings(null), defaultSettings)
  assert.equal(validateSettings(33, true).shake, 0)
  assert.equal(validateSettings({}, true).reducedFlash, true)
  const prefs = validateSettings({ volume: -1, shake: NaN, sensitivity: 248, view: 'shoulder',
    quality: 'nonsense', blood: '0', invertY: true, hints: false, fps: null, difficulty: 'master' })
  assert.deepEqual(prefs, { ...defaultSettings, volume: 0, sensitivity: 100,
    invertY: true, hints: false, difficulty: 'master', view: 'chase' })
})

test('replay is only available after the result settles and returns to the same result', () => {
  const flow = new Flow()
  assert.ok(!flow.watch())
  flow.start('duel')
  assert.ok(!flow.watch())
  flow.finish('defeat')
  assert.ok(!flow.watch())
  assert.ok(flow.settle(1.33))
  assert.ok(flow.watch())
  assert.equal(flow.screen, 'replay')
  assert.ok(!flow.start('gauntlet') && !flow.open('settings') && !flow.resume() && !flow.pause())
  assert.ok(!flow.finish('victory') && !flow.title() && !flow.settle(4) && !flow.watch())
  assert.ok(flow.returnToResult())
  assert.equal(flow.screen, 'defeat')
  assert.ok(flow.watch() && flow.returnToResult() && flow.start('battle'))
  assert.ok(!flow.returnToResult() && !flow.watch())
})

test('a modified click selects only the sweep even if Shift comes up before the simulation tick', () => {
  const b = new InputBuffer()
  for (const shift of ['ShiftLeft', 'ShiftRight']) {
    b.down(shift)
    b.down('Mouse0')
    b.up(shift)
    b.up('Mouse0')
    const s = b.consume(0)
    assert.ok(s.sweep && !s.cut && !s.sprint, 'latch sweep at press time')
    assert.equal(b.consume(0).sweep, false)
  }
  for (const [code, action] of [['KeyE', 'reverse'], ['KeyR', 'collar'], ['KeyT', 'overhead'], ['KeyZ', 'burrow']] as const) {
    b.down(code)
    assert.equal(b.consume(0)[action], true)
    assert.equal(b.consume(0)[action], false)
    b.up(code)
  }
  b.down('Mouse0')
  b.down('ShiftLeft')
  assert.ok(b.consume(0).cut, 'sprinting after the press must preserve the ordinary cut')
  b.clear()
})

test('middle click cannot attack or replace a pending attack while strafing', () => {
  const b = new InputBuffer()
  b.down('KeyD')
  assert.equal(b.down('Mouse1'), false)
  assert.equal(b.consume(0).overhead, false)
  b.down('KeyE')
  b.down('Mouse1')
  const input = b.consume(0)
  assert.ok(input.reverse && !input.overhead)
  assert.equal(input.right, 1)
  b.wheel(1)
  assert.ok(b.consume(0).overhead)
})
