import assert from 'node:assert/strict'
import test from 'node:test'
import { DataUtils, Vector3 } from 'three'
import { RADIUS } from '../src/shared.ts'
import { elevation, standards, SUN_DIR } from '../src/world/field.ts'
import { createLighting } from '../src/world/keylight.ts'
import { skyProbe } from '../src/world/sky.ts'

test('the softened coastal shadows do not carry into a desert or foundry battle', () => {
  const { setQuality, sun, probe } = createLighting()
  for (const level of ['high', 'medium', 'low'] as const) {
    setQuality(level)
    const dry = sun.shadow.radius
    setQuality(level, true)
    assert.ok(sun.shadow.radius > dry * 2)
    setQuality(level, false)
    assert.equal(sun.shadow.radius, dry)
  }
  probe.dispose()
  sun.dispose()
})

test('the fixed shadow map covers every standard and the ring at all quality levels', () => {
  const lights = createLighting()
  const { sun } = lights
  sun.updateMatrixWorld()
  const { shadow } = sun
  const sample = new Vector3()
  for (const [quality, size] of [['high', 2048], ['low', 1024], ['medium', 1536], ['high', 2048]] as const) {
    lights.setQuality(quality)
    shadow.updateMatrices(sun)
    assert.deepEqual(shadow.mapSize.toArray(), [size, size])
    const margin = (shadow.radius + 1) / size
    function covered(x: number, y: number, z: number) {
      sample.set(x, y, z).applyMatrix4(shadow.matrix)
      assert.ok(sample.toArray().every(v => v > margin && v < 1 - margin),
        `${quality} shadow clips (${x}, ${y}, ${z}) including its filter footprint`)
    }
    for (const [x, z, height] of standards) {
      const floor = elevation(x, z)
      covered(x, floor, z)
      covered(x, floor + height + .3, z)
    }
    for (let i = 0; i < 64; i++) {
      const angle = i * Math.PI / 32
      const x = Math.sin(angle) * (RADIUS + 2)
      const z = Math.cos(angle) * (RADIUS + 2)
      covered(x, 0, z)
      covered(x, 3, z)
    }
  }
  lights.probe.dispose()
  sun.dispose()
})

test('the probe separates sky and sand on the shaded side and preserves the sun', () => {
  const original = skyProbe()
  const { probe, sun } = createLighting()
  const { data, width, height } = probe.image
  const base = original.image.data
  assert.ok(data && base)
  const change = (direction: Vector3) => {
    const { x, y, z } = direction.clone().normalize()
    const u = Math.floor((Math.atan2(z, x) / (2 * Math.PI) + .5) * width)
    const v = Math.floor((Math.asin(y) / Math.PI + .5) * height)
    const i = 4 * (v * width + u)
    return [i, i + 1, i + 2].map(k => DataUtils.fromHalfFloat(data[k]) - DataUtils.fromHalfFloat(base[k]))
  }
  const [skyRed, , skyBlue] = change(new Vector3(-1, .5, 0))
  const [sandRed, , sandBlue] = change(new Vector3(-.5, -.25, .8))
  assert.ok(skyBlue > skyRed && skyRed > 0, 'missing cool reflection on the shaded plate')
  assert.ok(sandRed > sandBlue && sandBlue > 0, 'missing warm light from the sand')
  assert.deepEqual(change(SUN_DIR), [0, 0, 0])
  original.dispose()
  probe.dispose()
  sun.dispose()
})
