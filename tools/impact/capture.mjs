// Run with node tools/impact/capture.mjs [--film]. Build in memory, use a clean Chrome
// context and capture this isolated fixture only. No dev server or live match.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { chromium } from 'playwright'

const folder = fileURLToPath(new URL('.', import.meta.url))
const film = process.argv.includes('--film')
await mkdir(folder + '.playtest', { recursive: true })
const output = await mkdtemp(folder + (film ? '.playtest/film-' : '.playtest/run-'))
const bundle = await build({
  configFile: false, publicDir: false, logLevel: 'error',
  build: {
    write: false, minify: false,
    lib: { entry: folder + 'stage.ts', formats: ['iife'], name: 'ImpactTest' },
  },
})
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, offline: true })
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text())
    if (msg.type() === 'warning') console.warn(msg.text())
  })
  await page.setContent(`<body ${film ? 'data-film' : ''} style="margin:0;overflow:hidden"></body>`)
  await page.addScriptTag({ content: bundle[0].output[0].code })
  const none = '', sparks = 'Strike fragments', edge = 'Blade trails'
  const both = edge + ',' + sparks
  const frames = [
    ['1', 'ready', none], ['2', 'contact', both], ['3', 'sweep', both], ['4', 'fall', both],
    ['5', 'stains', 'Ground stains'], ['6', 'parry', both], ['7', 'reduced', both],
    ['8', 'guard-first', both], ['9', 'cut-first', both], ['f', 'parry-first', both],
    ['g', 'break', 'Ground stains,' + both], ['h', 'defend-first', both],
    ['j', 'defend', both], ['k', 'incoming-first', both],
    ['b', 'blood-off', edge], ['0', 'reset', none],
  ]
  console.log(browser.version(), output)
  let baseline
  for (const [key, label, expected] of frames) {
    await page.keyboard.press(key)
    const state = await page.evaluate(() => ({ ...document.body.dataset }))
    await page.screenshot({ path: output + '/' + label + '.png' })
    console.log(label, state.draws, state.batch)
    assert.deepEqual(errors, [])
    assert.equal(state.batch, expected)
    baseline ??= Number(state.draws)
    const count = expected ? expected.split(',').length : 0
    assert.equal(Number(state.draws), baseline - Number(label.endsWith('-first')) + count)
  }
} finally {
  await browser.close()
}
