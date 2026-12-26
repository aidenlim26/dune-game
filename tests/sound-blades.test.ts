import assert from 'node:assert/strict'
import test from 'node:test'
import { bladeYaw, MOVES } from '../src/combat/moves.ts'
import { bladePass, stroke } from '../src/sound/blade.ts'

const sampleRate = 24000

test('the stereo cut starts on the blade side and crosses with the combat arc', () => {
  for (const attack of ['cut', 'backcut', 'sweep', 'reverse', 'collar'] as const) {
    const move = MOVES[attack]
    const { pan, rate } = stroke(attack)
    assert.equal(Math.sign(pan), -Math.sign(bladeYaw(move, 0)), attack)
    // All three Foley cuts peak near 75 ms, before pitch adjustment.
    const centre = 0.075 / rate
    assert.ok(Math.abs(bladeYaw(move, centre / move.active)) < 0.04, attack)
  }
  assert.ok(stroke('sweep').pan > stroke('cut').pan)
  assert.ok(stroke('collar').pan < stroke('cut').pan)
})

test('blade air peaks during release, with a low sweep, a dry reverse and a bright collar', () => {
  function analyse(attack: 'sweep' | 'reverse' | 'collar') {
    const samples = bladePass(attack, sampleRate)
    const release = MOVES[attack].active * sampleRate
    let energy = 0, high = 0, tail = 0, moment = 0
    for (let i = 0; i < samples.length; ++i) {
      const x = samples[i]
      assert.ok(Math.abs(x) < 0.95, attack)
      energy += x * x
      high += (x - (samples[i - 1] ?? 0)) ** 2
      moment += i * x * x
      if (i > release) tail += x * x
    }
    assert.equal(samples[0], 0)
    assert.equal(samples.at(-1), 0)
    assert.ok(energy / release > 0.004, attack)
    assert.ok(Math.abs(moment / energy / release - 0.42) < 0.14, attack)
    return { brightness: high / energy, tail: tail / energy }
  }
  const low = analyse('sweep'), draw = analyse('reverse'), high = analyse('collar')
  assert.ok(draw.brightness > low.brightness * 2)
  assert.ok(high.brightness > draw.brightness * 1.3)
  assert.ok(low.tail > draw.tail * 3)
})
