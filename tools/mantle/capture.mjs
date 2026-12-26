// With the local Vite server running, view the mantle through the actual game cameras.
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const out = new URL('../../.playtest/mantle/', import.meta.url)
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto('http://127.0.0.1:5173/?inspect')
  const capture = async name => {
    const picture = await page.screenshot({ type: 'jpeg', quality: 97 })
    await writeFile(new URL(name + '.jpg', out), picture)
    const { screen, fps, stats, player, time } = await page.evaluate(() => window.windscar())
    console.log(name, screen, player.action, time, fps, stats)
  }
  await page.waitForSelector('#title:not([hidden])')
  await page.waitForFunction(() => window.windscar().frames >= 30)
  await capture('menu')
  await page.click('#begin')
  await page.waitForFunction(() => window.windscar().time > 0.28)
  await page.keyboard.press('h')
  await capture('chase')
  await page.keyboard.press('c')
  await page.mouse.down({ button: 'right' })
  await page.waitForFunction(() => window.windscar().player.action === 'guard')
  await page.waitForFunction(() => window.windscar().time > 0.84)
  await capture('guard')
  await page.mouse.up({ button: 'right' })
  await page.keyboard.down('Shift')
  await page.keyboard.down('a')
  await page.waitForFunction(() => Math.abs(window.windscar().player.vx) > 4.5)
  const start = await page.evaluate(() => window.windscar().time)
  await page.waitForFunction(t => window.windscar().time > t + 0.32, start)
  await capture('strafe')
  await page.keyboard.up('a')
  await page.keyboard.up('Shift')
  const stats = await page.evaluate(async () => {
    const samples = []
    let last = await new Promise(requestAnimationFrame)
    while (samples.length < 120) {
      const next = await new Promise(requestAnimationFrame)
      samples.push(next - last)
      last = next
    }
    const fps = samples.length * 1000 / samples.reduce((sum, ms) => sum + ms, 0)
    samples.sort((a, b) => a - b)
    const { stats, quality, screen } = window.windscar()
    return { screen, quality, ...stats, fps, medianMs: samples[60], p95Ms: samples[113] }
  })
  console.log(stats)
  await writeFile(new URL('runtime.json', out), JSON.stringify(stats, null, 2) + '\n')
  if (errors.length) throw new Error(errors.join('\n'))
} finally {
  await browser.close()
}
