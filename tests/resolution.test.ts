import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pixelRatio } from '../src/play/resolution.ts'

test('Ultra resolves more pixels while ordinary quality stays at screen scale on 1080p', () => {
  const ratio = (q: Parameters<typeof pixelRatio>[0]) => pixelRatio(q, 1920, 1080, 1, 8192)
  assert.equal(ratio('high'), 1)
  assert.ok(ratio('ultra') > 1.4)
  assert.ok(ratio('low') < ratio('medium') && ratio('medium') < 1)
})

test('very wide windows and high DPI never allocate beyond the pixel or texture limit', () => {
  for (const [w, h] of [[1512, 945], [3840, 2160], [8000, 48], [360, 7200], [1280, 720]]) {
    const r = pixelRatio('ultra', w, h, 3, 4096)
    assert.ok(r * r * w * h < 4200001 && r * Math.max(w, h) <= 4096 && r > 0)
  }
})
