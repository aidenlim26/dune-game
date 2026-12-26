import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const output = resolve('tools/battlefield/.playtest')
await mkdir(output, { recursive: true })
const server = await createServer({
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, cacheDir: output + '/vite',
  configFile: false, optimizeDeps: { entries: ['tools/battlefield/index.html'] },
})
await server.listen()
const base = server.resolvedUrls.local[0] + 'tools/battlefield/?paused'
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
const events = [], samples = []
page.on('pageerror', e => events.push(e.message))
page.on('response', r => { if (!r.ok() && r.status() !== 304) events.push(r.url() + ' ' + r.status()) })
page.on('console', e => {
  if (['error', 'warning'].includes(e.type())) {
    console.log(e.text())
    if (e.type() === 'error') events.push(e.text())
  }
})
const press = key => page.keyboard.press(key)
const stats = () => page.evaluate(() => window.study.stats())
async function snap(name) {
  const s = await stats()
  samples.push({ name, ...s })
  console.log(name, s.actors, 'actors', s.calls, 'calls', s.triangles, 'triangles')
  await page.screenshot({ path: output + '/' + name + '.png' })
  return s
}
async function load(world) {
  await page.goto(base + (world ? '&world' : ''))
  await page.waitForFunction(() => Boolean(window.study), null, { timeout: 15000 })
}
async function skirmishes() {
  await load(false)
  const high = await snap('front')
  assert.ok(high.visible && high.actors > 0)
  await press('v')
  const hidden = await snap('hidden')
  assert.ok(!hidden.visible)
  assert.equal(high.calls - hidden.calls, 2)
  await press('v')
  await press('q')
  const low = await snap('low')
  await press('q')
  const middle = await stats()
  assert.ok(low.actors < middle.actors && middle.actors < high.actors)
  await press('q')
  await press('5')
  await snap('duel')
  for (let i = 1; i <= 8; i++) {
    await page.evaluate(() => window.study.draw(0.24))
    await snap('duel-' + i)
  }
  await press('7')
  await snap('above')
  await load(true)
  for (const i of [0, 1, 2, 3, 4, 5, 6, 8, 9]) {
    await press(String(i))
    await snap('world-' + i)
  }
  await press('8')
  await press('Space')
  for (let i = 0; i < 12; i++) await press('ArrowRight')
  await press('Space')
  await snap('pan')
  await page.goto(base + '&world&film')
  await page.waitForFunction(() => Boolean(window.study))
  await snap('pass')
  await press('4')
  await snap('ring')
  if (process.argv.includes('--motion')) {
    const download = page.waitForEvent('download')
    const clip = await page.evaluate(async () => {
      const canvas = document.querySelector('canvas')
      const stream = canvas.captureStream(30)
      const recorder = new MediaRecorder(stream, {
        mimeType: 'video/mp4;codecs=avc1.42E028', videoBitsPerSecond: 9_000_000,
      })
      const parts = []
      recorder.ondataavailable = e => parts.push(e.data)
      const finished = new Promise((resolve, reject) => {
        recorder.onstop = resolve
        recorder.onerror = reject
      })
      recorder.start()
      let previous = performance.now()
      const start = previous
      while (previous - start < 6200) {
        const now = await new Promise(resolve => requestAnimationFrame(resolve))
        window.study.draw(Math.max(0, (now - previous) / 1000))
        previous = now
      }
      recorder.stop()
      await finished
      stream.getTracks().forEach(track => track.stop())
      const file = new Blob(parts, { type: 'video/mp4' })
      const url = URL.createObjectURL(file)
      const video = document.createElement('video')
      video.src = url
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve
        video.onerror = reject
      })
      const link = document.createElement('a')
      link.download = 'motion.mp4'
      link.href = url
      link.click()
      return { name: 'motion', width: video.videoWidth, height: video.videoHeight, bytes: file.size }
    })
    await (await download).saveAs(output + '/motion.mp4')
    console.log(clip)
    samples.push(clip)
    assert.equal(clip.width, 1920)
    assert.equal(clip.height, 1080)
  }
}
async function armies() {
  await load(true)
  const baseline = await stats()
  for (const army of ['guard', 'heavy', 'captain']) {
    await press('a')
    await press('0')
    await page.evaluate(() => window.study.draw(0.54))
    const front = await snap('army-' + army)
    assert.equal(front.army, army)
    assert.ok(front.actors > baseline.actors)
    await press('4')
    await snap('army-' + army + '-near')
    await press('6')
    await page.evaluate(() => window.study.draw(3.26))
    await snap('army-' + army + '-breach')
  }
  await press('7')
  const overview = await snap('army-above')
  assert.ok(overview.actors >= 190)
  await press('a')
  await press('0')
  assert.equal((await stats()).actors, baseline.actors)
}
try {
  const army = process.argv.includes('--army')
  if (army) await armies()
  else await skirmishes()
  if (process.argv.includes('--bench')) {
    await page.goto(base + '&benchmark' + (army ? '&army=guard' : ''))
    await page.waitForFunction(() => Boolean(window.study))
    const benchmark = await page.evaluate(() => window.study.benchmark())
    console.log(benchmark)
    samples.push({ name: 'benchmark', ...benchmark })
    assert.equal(benchmark.calls, 2)
  }
  assert.deepEqual(events, [])
} finally {
  await writeFile(output + '/report.json', JSON.stringify({ browser: browser.version(), samples, events }, null, 2))
  await browser.close()
  await server.close()
}
