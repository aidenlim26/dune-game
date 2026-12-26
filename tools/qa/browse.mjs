import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

export async function browse(label, run, options = {}) {
  const output = join('.playtest', label)
  await mkdir(output, { recursive: true })
  const server = options.url ? null : await createServer({
    cacheDir: 'node_modules/.vite-' + label, logLevel: 'error',
    server: { host: '127.0.0.1', port: 5523, hmr: false },
  })
  let browser
  const journal = { label, screens: [], errors: [], warnings: [] }
  try {
    await server?.listen()
    const url = options.url ?? server.resolvedUrls.local[0] + '?inspect'
    const { width = 1600, height = 900, dpr = 1 } = options
    journal.viewport = { width, height, dpr }
    journal.url = url
    browser = await chromium.launch({
      channel: process.env.WINDSCAR_BROWSER ?? 'chrome', headless: true,
      args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(options.args ?? [])],
    })
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr })
    page.setDefaultTimeout(9000)
    page.on('pageerror', e => journal.errors.push(e.stack ?? e.message))
    page.on('console', msg => {
      if (msg.type() === 'error') journal.errors.push(msg.text())
      if (msg.type() === 'warning') journal.warnings.push(msg.text())
    })
    page.on('requestfailed', req => journal.errors.push([req.url(), req.failure()?.errorText]))
    page.on('response', res => { if (res.status() >= 400) journal.errors.push([res.status(), res.url()]) })
    const click = action => page.locator('[data-do="' + action + '"]:visible').click()
    const press = key => page.keyboard.press(key)
    const state = () => page.evaluate(() => window.windscar?.())
    const until = async (fn, arg, timeout) => { await page.waitForFunction(fn, arg, { timeout }) }
    const screen = name => page.locator('body[data-screen="' + name + '"]').waitFor({ state: 'attached' })
    const shot = async (name, settle = false) => {
      if (settle) await page.evaluate(async () => {
        const anims = document.getAnimations().filter(a => a.effect.getTiming().iterations === 1)
        await Promise.allSettled(anims.map(a => a.finished))
      })
      const before = await state()
      const file = name + '.jpg'
      await page.screenshot({ path: join(output, file), quality: 95, timeout: 8000 })
      journal.screens.push({ file, before })
      console.log(name, before?.screen ?? '', before?.time.toFixed(2) ?? '', before?.view ?? '')
    }
    try {
      if (options.prepare) await options.prepare(page)
      await page.goto(url, { waitUntil: 'domcontentloaded' })
      await screen('title')
      await run({ page, click, press, state, screen, shot, until, journal, output })
      if (journal.errors.length) throw new Error('See ' + output + '/report.json for browser errors.')
    } catch (error) {
      journal.failure = error.stack
      await shot('failure').catch(() => {})
      if (journal.errors.length) console.error(journal.errors.slice(0, 3))
      throw error
    }
    return journal
  } finally {
    await writeFile(join(output, 'report.json'), JSON.stringify(journal, null, 2))
    await browser?.close()
    await server?.close()
  }
}
