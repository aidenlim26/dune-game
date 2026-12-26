// Run from the game root with node_modules/.bin/tsx --test tools/sound/verify.test.ts
import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium, type Browser } from 'playwright'
import { createServer } from 'vite'
import type {} from './probe.ts'

test('Chrome unlock, camera rotation, menu silence, voice cap and restart', { timeout: 30000 }, async t => {
  const server = await createServer({
    configFile: false, cacheDir: '.playtest/audio-v2/vite', appType: 'mpa',
    optimizeDeps: { entries: ['tools/sound/probe.ts'] },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  })
  let browser: Browser | undefined
  t.after(async () => {
    await browser?.close()
    await server.close()
  })
  await server.listen()
  const url = server.resolvedUrls?.local[0]
  assert.ok(url)
  browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--autoplay-policy=user-gesture-required'] })
  const page = await browser.newPage()
  const errors: string[] = []
  page.on('pageerror', err => errors.push(err.message))
  page.on('response', r => { if (!r.ok()) errors.push(r.url()) })
  await page.route(url, route => route.fulfill({
    contentType: 'text/html',
    body: '<button>Unlock</button><script type="module" src="/tools/sound/probe.ts"></script>',
  }))
  await page.goto(url)
  assert.equal(await page.evaluate(() => window.audioProbe.counts.outputs), 0)
  await page.getByRole('button').click()
  await page.waitForFunction(() => window.audioProbe.counts.loops === 3, undefined, { timeout: 5000 })
  const r = await page.evaluate(() => window.audioProbe.run())
  t.diagnostic(JSON.stringify(r))
  assert.deepEqual(errors, [])
  assert.equal(r.menu.peak + r.mute.peak + r.paused.peak, 0)
  for (const part of [r.wind, r.unmute, r.restart]) assert.ok(part.peak > 0.004)
  assert.ok(r.right.right > 1.9 * r.right.left && r.left.left > 1.9 * r.left.right)
  assert.ok(r.parry.peak > r.wind.peak * 2.5)
  assert.deepEqual(r.passes.map(p => p.attack), ['sweep', 'reverse', 'collar'])
  for (const p of r.passes) {
    assert.equal(p.layers, 2, p.attack + ' should layer the blade air and the Foley cut')
    assert.equal(p.interrupted, p.attack === 'sweep' ? 0 : p.layers, p.attack)
    assert.equal(p.otherPlaying, p.layers, p.attack + ' should leave both layers of the opposing swing alone')
    assert.ok(p.peak > 0.1 && p.peak < 0.89, p.attack + ' contact peak ' + p.peak)
  }
  assert.ok(r.burstPeak > 0.2 && r.burstPeak < 0.89)
  assert.equal(r.counts.outputs, 1)
  assert.equal(r.counts.loops, 3)
  assert.ok(r.counts.highest >= 15 && r.counts.highest <= 20)
  assert.equal(r.afterPause, 3)
  assert.equal(r.state, 'closed')

  await t.test('a lost asset still leaves wind and directional combat feedback', async () => {
    await page.route('**/sound/windscar.flac', route => route.abort())
    await page.reload()
    await page.getByRole('button').click()
    const fallback = await page.evaluate(() => window.audioProbe.run())
    assert.equal(fallback.counts.loops, 1)
    assert.deepEqual(fallback.passes.map(p => p.interrupted), [0, 2, 2])
    assert.ok(fallback.passes.every(p => p.otherPlaying === 2))
    assert.ok(fallback.passes.every(p => p.peak > 0.1 && p.peak < 0.89))
    assert.ok(fallback.wind.peak > 0.002)
    assert.ok(fallback.right.right > 1.8 * fallback.right.left)
    assert.ok(fallback.left.left > 1.8 * fallback.left.right)
    assert.equal(fallback.mute.peak + fallback.paused.peak, 0)
    assert.equal(fallback.state, 'closed')
    assert.deepEqual(errors, [])
  })
})
