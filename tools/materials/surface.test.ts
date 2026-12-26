import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DataTexture, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping } from 'three'
import { costumeMaterial } from '../../src/fighters/surface.ts'

test('costumes share the two tiled data sources across independently disposable outfits', () => {
  const first = costumeMaterial(), second = costumeMaterial()
  for (const slot of ['map', 'normalMap'] as const) {
    const a = first[slot], b = second[slot]
    assert.ok(a instanceof DataTexture && b instanceof DataTexture)
    assert.notEqual(a, b)
    assert.ok(a.source === b.source, `${slot} rebaked for another silhouette`)
    assert.equal(a.colorSpace, NoColorSpace)
    assert.equal(a.wrapS, RepeatWrapping)
    assert.equal(a.wrapT, RepeatWrapping)
    assert.ok(a.generateMipmaps)
    assert.equal(a.minFilter, LinearMipmapLinearFilter)
    assert.equal(a.image.data?.byteLength, 512 * 512 * 4)
    a.dispose()
    assert.equal(b.image.data?.byteLength, 512 * 512 * 4)
    b.dispose()
  }
  first.dispose()
  second.dispose()
})

test('the woven normals average flat in the last mip and shell layers follow the blade', () => {
  const mat = costumeMaterial()
  const t = mat.normalMap as DataTexture
  const { data, width, height } = t.image
  assert.ok(data instanceof Uint8Array)
  let x = 0, y = 0, across = 0, along = 0
  for (let i = 0; i < data.length; i += 4) {
    x += data[i]
    y += data[i + 1]
    if ((i / 4 + 1) % width !== 0) across += Math.abs(data[i + 3] - data[i + 7])
    if (i >= width * 4) along += Math.abs(data[i + 3] - data[i - width * 4 + 3])
  }
  for (const sum of [x, y]) assert.ok(Math.abs(sum / (width * height) - 127.5) < 1)
  assert.ok(across > 1.5 * along && along > 0, 'nacre is flat or crosses the blade')
  mat.map?.dispose()
  t.dispose()
  mat.dispose()
})
