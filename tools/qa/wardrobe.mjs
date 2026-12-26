import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const dir = '.playtest/fitting'
await mkdir(dir, { recursive: true })
const server = await createServer({ cacheDir: 'node_modules/.vite-fitting', logLevel: 'error',
  server: { host: '127.0.0.1', port: 5548, hmr: false } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: process.env.WINDSCAR_BROWSER ?? 'chrome', headless: true,
    args: ['--enable-gpu', '--ignore-gpu-blocklist'] })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
  page.on('console', msg => {
    if (msg.type() === 'error') { errors.push(msg.text()); console.error(msg.text()) }
  })
  await page.route('**/studio.html', route => route.fulfill({ contentType: 'text/html', body:
    '<!doctype html><link rel="icon" href="data:,"><script type="module" src="/tools/qa/studio.mjs"></script><body></body>' }))
  await page.goto(server.resolvedUrls.local[0] + 'studio.html')
  await page.waitForFunction(() => typeof window.capture === 'function', null, { timeout: 6000 })
  const views = process.argv.length > 2 ? process.argv.slice(2) : ['front', 'quarter', 'side', 'back', 'detail', 'masks', 'rear', 'weapons']
  for (const id of views) {
    const data = await page.evaluate(id => window.capture(id, ['detail', 'masks', 'rear'].includes(id) ? 1080 : 1800), id)
    assert.equal(errors.length, 0)
    assert.ok(data.length > 100000)
    await writeFile(dir + '/' + id + '.jpg', Buffer.from(data.split(',')[1], 'base64'))
    console.log(id)
  }
} finally {
  await browser?.close()
  await server.close()
}
