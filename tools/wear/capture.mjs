// Run from the project root with node tools/wear/capture.mjs.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { build } from 'vite'
import { chromium } from 'playwright'

const output = '.playtest/wear-v2-contacts/studio'
await mkdir(output, { recursive: true })
const result = await build({
  configFile: false, logLevel: 'error', publicDir: false,
  build: { write: false, lib: { entry: 'tools/wear/studio.ts', name: 'studio', formats: ['iife'] } },
})
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, offline: true })
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  await page.setContent('<body style="margin:0;overflow:hidden"></body>')
  await page.addScriptTag({ content: result[0].output[0].code })
  console.log(browser.version(), output)
  const states = {}, frames = {}
  for (const name of ['untouched', 'pristine', 'fresh', 'clean-gear', 'helmet', 'collar', 'reverse', 'sweep',
    'released', 'turned', 'dry-gear', 'restore-gear', 'clear-gear', 'cut', 'one-edge', 'two', 'neighbour', 'edge', 'edge-only', 'dry-edge',
    'dry', 'restored', 'again', 'fallen', 'reset']) {
    states[name] = await page.evaluate(n => window.studio.shot(n), name)
    assert.deepEqual(errors, [])
    console.log(name, states[name])
    if (name === 'pristine' || name === 'fresh') {
      // A different shader program can round a channel by one display level.
      const difference = await page.evaluate(() => {
        const canvas = document.querySelector('canvas')
        const gl = canvas.getContext('webgl2')
        const rgba = new Uint8Array(canvas.width * canvas.height * 4)
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, rgba)
        window.reference ??= rgba
        return rgba.reduce((max, v, i) => Math.max(max, Math.abs(v - window.reference[i])), 0)
      })
      assert.ok(difference <= 1, 'clean material changed')
    }
    frames[name] = await page.screenshot({ path: output + '/' + name + '.png' })
    if (name === 'fallen') states.stress = await page.evaluate(() => window.studio.benchmark())
  }
  console.log(states.stress)
  assert.equal(states.stress.textures, states.fallen.textures)
  assert.equal(states.stress.calls, states.fallen.calls)
  assert.equal(states.pristine.calls, states.two.calls)
  assert.equal(states.pristine.triangles, states.two.triangles)
  assert.equal(states.reset.textures, states.fallen.textures - 2)
  assert.equal(states.pristine.textures, states.fresh.textures)
  let previous = 'clean-gear'
  for (const attack of ['helmet', 'collar', 'reverse', 'sweep']) {
    assert.ok(!frames[previous].equals(frames[attack]), attack + ' did not leave a visible mark')
    assert.equal(states[attack].calls, states[previous].calls)
    assert.equal(states[attack].triangles, states[previous].triangles)
    assert.equal(states[attack].textures, states['clean-gear'].textures + 1)
    previous = attack
  }
  assert.ok(frames.released.equals(frames.sweep), 'releasing and redrawing the mask changed the image')
  assert.ok(!frames['dry-gear'].equals(frames.sweep))
  assert.ok(frames['dry-gear'].equals(frames['restore-gear']))
  assert.ok(frames['clear-gear'].equals(frames.fresh))
  assert.equal(states['clear-gear'].textures, states.fresh.textures)
  assert.ok(!frames.cut.equals(frames.two))
  assert.ok(!frames['edge-only'].equals(frames['dry-edge']))
  assert.ok(frames.dry.equals(frames.restored), 'stains reappeared after toggle')
  assert.ok(frames.reset.equals(frames.untouched), 'other guard inherited stains')
  await writeFile(output + '/studio-stats.json', JSON.stringify(states, null, 2))
} finally {
  await browser.close()
}
