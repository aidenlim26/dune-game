import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const kind = process.argv[2] ?? 'rider'
const clip = process.argv[3]
if (!['rider', 'guard', 'heavy', 'captain'].includes(kind) || (clip && !/^[a-z]+$/.test(clip))) {
  throw new Error('Usage: node tools/poses/sheet.mjs [rider|guard|heavy|captain] [strikes|strike|sequence]')
}
const root = fileURLToPath(new URL('../../', import.meta.url))
const output = join(root, 'tools/poses/.playtest', clip ? 'studies' : '')
await mkdir(output, { recursive: true })
const server = await createServer({
  root, configFile: false, envDir: false, appType: 'mpa',
  cacheDir: join(output, 'vite-sheet'),
  optimizeDeps: { entries: ['tools/poses/index.html'] },
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
})
let browser
try {
  await server.listen()
  const url = new URL('tools/poses/index.html', server.resolvedUrls.local[0])
  url.search = '?sheet=1&kind=' + kind
  if (clip) url.searchParams.set('clip', clip)
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage({ viewport: { width: 1240, height: 1100 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.on('response', response => { if (response.status() >= 400) errors.push(response.url()) })
  await page.goto(url.href)
  if (errors.length) throw new Error(errors.join('\n'))
  const png = await page.locator('#sheet').evaluate(canvas => canvas.toDataURL('image/png'))
  if (errors.length) throw new Error(errors.join('\n'))
  const path = join(output, (clip ? kind + '-' + clip : kind) + '-contact-sheet.png')
  await writeFile(path, Buffer.from(png.split(',')[1], 'base64'))
  console.log(path)
} finally {
  await browser?.close()
  await server.close()
}
