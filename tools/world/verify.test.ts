// Run from the game root with node_modules/.bin/tsx --test tools/world/verify.test.ts.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import test from 'node:test'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import type {} from './preview.ts'

const path = 'tools/world/.playtest'

test('the arena survives changing quality and a graphics reset', async t => {
  await mkdir(path, { recursive: true })
  const server = await createServer({
    configFile: false, cacheDir: path + '/vite', appType: 'mpa',
    optimizeDeps: { entries: ['tools/world/index.html'] },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  })
  t.after(() => server.close())
  await server.listen()
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu'] })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
  const errors: string[] = []
  const maps = new Set<string>()
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.on('response', response => {
    if (!response.ok()) errors.push(response.url())
    if (response.url().endsWith('.jpg')) maps.add(response.url())
  })
  const url = server.resolvedUrls?.local[0]
  assert.ok(url)
  await page.goto(url + 'tools/world/?paused')
  await page.waitForFunction(() => window.arenaStudy?.sampleTimes.length > 2)
  assert.equal(maps.size, 4)

  const paused = await page.evaluate(() => window.arenaStudy.testPause())
  assert.deepEqual(paused, [true, true], 'the cloth and dust should move only on a positive time step')

  for (const [quality, size] of [['high', 2048], ['low', 1024], ['medium', 1536], ['high', 2048]] as const) {
    const info = await page.evaluate(q => window.arenaStudy.measure(q), quality)
    assert.equal(info.error, 0)
    assert.equal(info.shadow, size)
    assert.ok(info.calls > 0 && info.triangles > 0)
    assert.equal(info.points === 0, quality === 'low')
    await page.screenshot({ path: path + '/' + quality + '.png' })
  }
  await page.keyboard.press('4')
  await page.screenshot({ path: path + '/west.png' })
  await page.keyboard.press('1')

  const restored = await page.evaluate(() => window.arenaStudy.restore())
  assert.equal(restored, true)
  await page.screenshot({ path: path + '/restored.png' })
  const removed = await page.evaluate(() => {
    const { world, scene, camera, renderer } = window.arenaStudy
    renderer.setAnimationLoop(null)
    world.dispose()
    world.dispose()
    renderer.render(scene, camera)
    // Three retains its own filtered-environment cache until renderer teardown.
    renderer.dispose()
    return {
      geometry: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
      scene: scene.children.length, sky: scene.environment, fog: scene.fog,
      error: renderer.getContext().getError(),
    }
  })
  assert.deepEqual(removed, { geometry: 0, textures: 0, scene: 0, sky: null, fog: null, error: 0 })
  assert.deepEqual(errors, [])
})
