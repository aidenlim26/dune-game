// Run from the game root with node_modules/.bin/tsx --test tools/film/verify.test.ts
import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import type {} from './preview.ts'

const out = '.playtest/film-clarity/verify'

test('WebGL2 film preview', async t => {
  await mkdir(out, { recursive: true })
  const server = await createServer({
    configFile: false, cacheDir: out + '/vite', appType: 'mpa',
    optimizeDeps: { entries: ['tools/film/index.html'] },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  })
  t.after(() => server.close())
  await server.listen()
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  const errors: string[] = []
  page.on('pageerror', e => { console.error(e.message); errors.push(e.message) })
  page.on('console', m => {
    if (m.type() === 'error') { console.error(m.text()); errors.push(m.text()) }
    if (m.type() === 'warning') {
      console.warn(m.text())
      if (/WebGL: INVALID_/.test(m.text())) errors.push(m.text())
    }
  })
  await page.goto(server.resolvedUrls!.local[0] + 'tools/film/?test')
  await page.waitForFunction(() => !!window.filmPreview)
  const flags = await page.evaluate(() => {
    const { gl } = window.filmPreview
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      gpu: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'unknown',
      size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      float: !!gl.getExtension('EXT_color_buffer_float'),
      timer: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'),
      samples: [...gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)],
    }
  })
  console.log(flags)

  await t.test('depth falloff, state transitions and single display transform', async () => {
    const result = await page.evaluate(() => window.filmPreview.chart())
    const { direct, low, sharp, portrait, refocus, game, medium } = result
    console.log('focus chart', { foreground: sharp.contrast, portrait: portrait.contrast, leak: portrait.leak })
    for (const row of Object.values(result)) assert.equal(row.error, 0)
    assert.deepEqual(low, direct)
    assert.deepEqual(sharp, game)
    assert.deepEqual(portrait.contrast.slice(0, 3), sharp.contrast.slice(0, 3))
    assert.ok(portrait.contrast[3] < portrait.contrast[2])
    assert.ok(portrait.contrast[4] < portrait.contrast[3] * 0.4)
    assert.ok(medium.contrast[4] < medium.contrast[1] * 0.25)
    assert.deepEqual(refocus.contrast, game.contrast)
    assert.equal(portrait.calls - game.calls, 2)
    assert.ok(Math.abs(sharp.gray - direct.gray) < 5)
    assert.ok(sharp.halo[1] > sharp.halo[2] && sharp.halo[2] > sharp.halo[3])
    assert.ok(portrait.leak <= 2, `Blur changed brightness by ${portrait.leak} levels alongside a foreground glint`)
  })

  await t.test('sharpen texture without boosting step edges, one-pixel stripes or glints', async () => {
    const [off, mid, max] = await page.evaluate(() => [0, 0.6, 1].map(value => window.filmPreview.chart(value)))
    for (const mode of ['game', 'medium'] as const) {
      const base = off[mode]
      for (const sample of [base, mid[mode], max[mode]]) {
        assert.equal(sample.error, 0)
        assert.equal(sample.calls, base.calls)
        assert.deepEqual(sample.step, base.step)
        assert.deepEqual(sample.stripes, base.stripes)
        assert.deepEqual(sample.halo, base.halo)
        assert.deepEqual(sample.contrast, base.contrast)
        assert.ok(Math.max(...sample.wave) / Math.min(...sample.wave) < 1.04,
          `Contrast changed with subpixel position in ${mode}: ${sample.wave}`)
      }
      console.log('wave contrast by quarter-pixel phase', mode, base.wave, mid[mode].wave, max[mode].wave)
      assert.ok(Math.min(...mid[mode].wave) > Math.max(...base.wave) * 1.05)
      assert.ok(Math.min(...max[mode].wave) > Math.max(...mid[mode].wave))
    }
  })

  await t.test('repeated WebGL recovery', { timeout: 15_000 }, async () => {
    const recovered = await page.evaluate(async () => {
      const { renderer, film, gl, chart } = window.filmPreview
      const canvas = renderer.domElement
      const initial = chart().game
      const frames = []
      for (let i = 0; i < 2; ++i) {
        const lost = new Promise<Event>(resolve => canvas.addEventListener('webglcontextlost', resolve, { once: true }))
        renderer.forceContextLoss()
        await lost
        // Restoration is permitted after the cancelable loss event returns.
        await new Promise(requestAnimationFrame)
        const restored = new Promise<Event>(resolve => canvas.addEventListener('webglcontextrestored', resolve, { once: true }))
        renderer.forceContextRestore()
        await restored
        film.resize()
        frames.push(chart().game)
      }
      return { initial, frames, error: gl.getError() }
    })
    for (const frame of recovered.frames) assert.deepEqual(frame, recovered.initial)
    assert.equal(recovered.error, 0)
  })

  await page.evaluate(() => window.filmPreview.desert())
  const initial = await page.evaluate(() => window.filmPreview.settings())
  const modes = [
    ['direct', 'low', false], ['medium', 'medium', false],
    ['game', 'high', false], ['portrait', 'high', true],
  ] as const
  for (const [name, quality, portrait] of modes) {
    await t.test(name, async () => {
      const data = await page.evaluate(([q, p]) => window.filmPreview.measure(q, p), [quality, portrait] as const)
      console.log(name, data)
      assert.equal(data.error, 0)
      assert.deepEqual(await page.evaluate(() => window.filmPreview.settings()), initial)
      await page.screenshot({ path: out + '/' + name + '.png' })
    })
  }
  await page.evaluate(() => {
    const f = window.filmPreview
    f.view(true)
    f.draw('high', false)
  })
  await page.screenshot({ path: out + '/first.png' })
  const resized = await page.evaluate(() => {
    const { renderer, camera, film, draw, gl } = window.filmPreview
    renderer.setPixelRatio(1.25)
    renderer.setSize(643, 361)
    camera.aspect = 643 / 361
    camera.updateProjectionMatrix()
    film.resize()
    draw('medium', false)
    draw('high', true)
    draw('high', false)
    const before = renderer.info.memory.textures
    draw('low', true)
    const low = renderer.info.memory.textures
    draw('high', true)
    const restored = renderer.info.memory.textures
    film.dispose()
    film.dispose()
    return { before, low, restored, after: renderer.info.memory.textures, error: gl.getError() }
  })
  console.log('resize and dispose', resized)
  assert.equal(resized.error, 0)
  assert.equal(resized.before, resized.restored)
  assert.equal(resized.low, resized.after)
  assert.equal(resized.before - resized.after, 6)
  await page.evaluate(() => window.filmPreview.renderer.dispose())
  assert.deepEqual(errors, [])
})
