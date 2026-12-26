import { strict as assert } from 'node:assert'
import { launch } from '../launch.mjs'
import { browse } from './browse.mjs'

const { url, server } = await launch({ port: 0 })
try {
  await browse('release', async ({ page, press, click, shot, screen, until, state, journal }) => {
    assert.equal(await state(), undefined, 'the production build must omit observation hooks')
    assert.equal(await page.title(), 'Windscar · The Salt Pass')
    await shot('title', true)
    await click('settings')
    await page.selectOption('#pref-quality', 'low')
    assert.ok(await page.locator('#pref-sharpness').isDisabled())
    await page.selectOption('#pref-quality', 'high')
    assert.ok(await page.locator('#pref-sharpness').isEnabled())
    await page.locator('#pref-sharpness').fill('83')
    assert.equal(await page.locator('#value-sharpness').textContent(), '83%')
    await click('back')
    await click('battle')
    await screen('playing')
    await until(() => document.pointerLockElement && document.querySelector('#mission').textContent)
    await shot('approach')
    await press('z')
    await page.getByText('Reinforcements approaching').waitFor({ state: 'visible' })
    await shot('ambush')
    await page.getByText('3 enemies remain').waitFor({ state: 'visible' })
    await press('Tab')
    await press('v')
    await shot('first-person')
    await press('p')
    await screen('paused')
    await shot('pause', true)
    await click('controls')
    await shot('controls', true)
    const link = page.getByRole('link', { name: /Move viewer/i })
    assert.ok(await link.isVisible(), 'a packaged, paused fight must offer the movement viewer')
    const [viewer] = await Promise.all([page.waitForEvent('popup'), link.click()])
    viewer.on('pageerror', error => journal.errors.push(error.stack ?? error.message))
    try {
      assert.ok(viewer.url().startsWith(url + 'tools/poses/index.html'))
      await viewer.locator('body[data-ready="true"]').waitFor({ timeout: 15000 })
      assert.equal(await viewer.locator('#play').getAttribute('data-playing'), 'true')
      await viewer.locator('#jump').click()
      const moves = []
      for (let i = 0; i < 3; i++) {
        moves.push(await viewer.locator('#name').textContent())
        await viewer.locator('#jump').click()
      }
      assert.deepEqual(moves.sort(), ['Collar', 'Reverse', 'Sweep'])
      assert.equal(await viewer.locator('#guides').getAttribute('aria-pressed'), 'true')
      await viewer.screenshot({ path: '.playtest/release/viewer.jpg', quality: 94 })
      await viewer.keyboard.press('v')
      assert.equal(await viewer.locator('#first').getAttribute('aria-pressed'), 'true')
    } finally {
      await viewer.close()
    }
    await screen('controls')
    await click('back')
    await screen('paused')
    await click('title')
    await screen('title')
    await page.reload()
    await screen('title')
    await click('settings')
    assert.equal(await page.locator('#pref-sharpness').inputValue(), '83')
    assert.equal(await page.locator('#pref-view').inputValue(), 'eyes')
    const requests = await page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name))
    assert.ok(requests.every(r => r.startsWith(url) || r.startsWith('data:') || r.startsWith('blob:')))
    assert.ok(requests.some(r => r.endsWith('windscar.flac')))
  }, { url: url + '?inspect', width: 1512, height: 945, dpr: 2 })
} finally {
  server.close()
}
