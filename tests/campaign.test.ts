import assert from 'node:assert/strict'
import test from 'node:test'
import { DataUtils, EquirectangularReflectionMapping } from 'three'
import { destinations, opposition } from '../src/campaign.ts'
import { reflectedWorld } from '../src/world/reflections.ts'

test('each army and duel select the same world, and changing back to a mixed mode clears the choice', () => {
  for (const [kind, name] of [['guard','Arrakis'], ['heavy','Giedi Prime'], ['captain','Enfeil']] as const) {
    assert.equal(destinations[kind].world, name)
    assert.equal(opposition('war', kind), kind)
    assert.equal(opposition('duel', kind), kind)
    assert.equal(opposition('trial', kind), 'guard')
    for (const mode of ['gauntlet', 'rush', 'battle'] as const) assert.equal(opposition(mode, kind), undefined)
  }
})

test('the foundry reflects neutral white strips and the coast reflects a cool broken sky', () => {
  for (const kind of ['heavy', 'captain'] as const) {
    const map = reflectedWorld(kind)
    assert.equal(map.mapping, EquirectangularReflectionMapping)
    const { data, width, height } = map.image
    assert.ok(data instanceof Uint16Array)
    const mean = [0, 0, 0]
    let peak = 0, sky = 0, earth = 0
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const value = DataUtils.fromHalfFloat(data[i + c])
        assert.ok(Number.isFinite(value) && value >= 0)
        mean[c] += value
        peak = Math.max(value, peak)
        if (i / 4 >= width * height / 2) sky += value
        else earth += value
      }
    }
    assert.ok(peak > 3 && peak < 20, 'bright reflections need highlight room')
    assert.ok(sky > earth * 1.5)
    if (kind === 'heavy') assert.equal(mean[2], mean[0])
    else assert.ok(mean[2] > mean[0] * 1.1)
    map.dispose()
  }
})
