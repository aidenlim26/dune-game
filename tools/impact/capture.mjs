// Run node tools/impact/capture.mjs [--film] from the repo. No dev server needed.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { chromium } from 'playwright'

const folder = fileURLToPath(new URL('.', import.meta.url))
const film = process.argv.includes('--film')
const captures = fileURLToPath(new URL('../../.playtest/', import.meta.url))
await mkdir(captures, { recursive: true })
const output = await mkdtemp(captures + (film ? 'impact-film-' : 'impact-direct-'))
const bundle = await build({
  configFile: false, publicDir: false, logLevel: 'error',
  build: {
    write: false, minify: false,
    lib: { entry: folder + 'stage.ts', formats: ['iife'], name: 'ImpactTest' },
  },
})
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: ['--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, offline: true })
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text())
    if (msg.type() === 'warning') console.warn(msg.text())
  })
  await page.setContent(`<body ${film ? 'data-film' : ''} style="margin:0;overflow:hidden"></body>`)
  await page.addScriptTag({ content: bundle[0].output[0].code })
  const sparks = 'Strike fragments', edge = 'Blade trails', sand = 'Ground stains'
  const both = edge + ',' + sparks
  const frames = [
    ['ready', { after: -1 }, ''],
    ['contact', {}, both],
    ['cut-first', { view: 'first', after: 3 }, both],
    ['fall', { after: 18 }, sparks],
    ['stains', { after: 105 }, sand],
    ['parry', { type: 'parry' }, both],
    ['reduced', { type: 'parry', reduced: true }, both],
    ['guard-first', { type: 'block', view: 'first' }, both],
    ['parry-first', { type: 'parry', view: 'first' }, both],
    ['break', { type: 'break', previous: true, after: 3 }, sand + ',' + both],
    ['defend-first', { type: 'parry', incoming: true, view: 'first' }, both],
    ['defend', { type: 'parry', incoming: true }, both],
    ['incoming-first', { incoming: true, view: 'first', after: 5 }, both],
    ['blood-off', { after: 3, blood: false }, edge],
    ...['sweep', 'reverse', 'collar'].flatMap(attack => [
      [attack + '-first', { attack, view: 'first', after: 3 }, both],
      [attack + '-chase', { attack, after: 4 }, both],
      [attack + '-replay', { attack, view: 'replay', after: 2 }, both],
      [attack + '-parry', { attack, view: 'replay', type: 'parry' }, both],
    ]),
    ['reset', { after: -1 }, ''],
  ]
  console.log(browser.version(), output)
  const report = []
  for (const [label, options, expected] of frames) {
    const state = await page.evaluate(detail => {
      document.body.removeAttribute('data-result')
      document.dispatchEvent(new CustomEvent('impact-shot', { detail }))
      return JSON.parse(document.body.dataset.result ?? 'null')
    }, options)
    assert.deepEqual(errors, [])
    await page.screenshot({ path: output + '/' + label + '.png' })
    console.log(label, state.draws, state.triangles, state.batch)
    report.push({ label, ...state })
    assert.equal(state.batch, expected, label)
    assert.equal(state.draws, expected ? expected.split(',').length : 0, label)
    assert.ok(state.triangles <= 3 * 384 * 2, label)
  }
  await writeFile(output + '/report.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser.close()
}
