import assert from 'node:assert/strict'
import { browse } from './browse.mjs'

await browse('recovery', async ({ press, click, page, shot, state, until, screen, journal }) => {
  const glErrors = []
  const status = () => page.evaluate(() => document.getElementById('view').getContext('webgl2').getError())
  const lost = async () => {
    await page.evaluate(async () => {
      const canvas = document.getElementById('view')
      const gl = canvas.getContext('webgl2')
      const ext = gl.getExtension('WEBGL_lose_context')
      if (!ext) throw new Error('WebGL context loss cannot be tested here')
      window.restore = () => ext.restoreContext()
      const promise = new Promise(resolve => canvas.addEventListener('webglcontextlost', () => resolve(), { once: true }))
      ext.loseContext()
      await promise
    })
  }
  const restore = async () => {
    await page.evaluate(async () => {
      const canvas = document.getElementById('view')
      const promise = new Promise(resolve => canvas.addEventListener('webglcontextrestored', () => resolve(), { once: true }))
      window.restore()
      await promise
    })
    await until(() => document.getElementById('notice').textContent === 'Graphics restored')
  }
  await click('battle')
  await until(() => window.windscar().time > .2)
  await press('z')
  await until(() => window.windscar().wave === 2)
  await press('v')
  await until(() => window.windscar().view === 'eyes')
  await lost()
  await screen('paused')
  const paused = await state()
  assert.ok(!paused.lockedPointer)
  await click('resume')
  assert.equal((await state()).screen, 'paused')
  await restore()
  assert.equal((await state()).time, paused.time)
  await click('resume')
  await until(t => window.windscar().time > t + .33, paused.time, 25000)
  await shot('restored')
  glErrors.push(await status())
  await press('p')
  await screen('paused')
  await click('restart')
  await until(() => window.windscar().time > .3)
  await shot('restarted')
  glErrors.push(await status())
  await lost()
  await screen('paused')
  await restore()
  await click('title')
  await screen('title')
  await shot('title', true)
  glErrors.push(await status())
  await click('battle')
  await until(() => window.windscar().time > .5)
  await press('v')
  await shot('last')
  glErrors.push(await status())
  journal.glErrors = glErrors
  console.log('GL', glErrors, journal.warnings.slice(0, 4))
  assert.deepEqual(glErrors, [0, 0, 0, 0])
  assert.ok(journal.warnings.every(w => !/INVALID_|GL_ERROR|incomplete framebuffer/i.test(w)))
})
