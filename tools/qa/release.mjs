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
    await click('custom')
    await click('battle')
    await screen('playing')
    await until(() => document.pointerLockElement && document.querySelector('#mission').textContent)
    await shot('approach')
    await press('z')
    await page.getByText('Reinforcements approaching').waitFor({ state: 'visible' })
    await shot('ambush')
    await page.getByText('3 enemies remain').waitFor({ state: 'visible' })
    await press('x')
    await shot('first-person')
    await press('p')
    await screen('paused')
    await shot('pause', true)
    await click('controls')
    await shot('controls', true)
    const armory = page.getByRole('link', { name: /Armory/i })
    const [models] = await Promise.all([page.waitForEvent('popup'), armory.click()])
    try {
      await models.waitForURL(url + 'armour/index.html', { waitUntil: 'domcontentloaded' })
      await models.click('.choices button:nth-child(3)')
      await models.click('[data-view="detail"]')
      await models.locator('#current').evaluate(image => image.decode())
      assert.equal(await models.textContent('#troop'), 'Ash Guard')
      assert.match(await models.textContent('#measurements'), /546 mm/)
    } finally {
      await models.close()
    }
    await screen('controls')
    const link = page.getByRole('link', { name: /Move viewer/i })
    assert.ok(await link.isVisible(), 'a packaged, paused fight must offer the movement viewer')
    const destination = new URL(await link.getAttribute('href'), url)
    assert.equal(destination.origin + destination.pathname, url + 'tools/poses/index.html')
    const [viewer] = await Promise.all([page.waitForEvent('popup'), link.click()])
    viewer.on('pageerror', error => journal.errors.push(error.stack ?? error.message))
    try {
      await viewer.waitForURL(destination.href, { waitUntil: 'domcontentloaded' })
      assert.equal(viewer.url(), destination.href)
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
    for (const [mode, kind, planet] of [
      ['armies', 'captain', 'Enfeil'], ['duel', 'heavy', 'Giedi Prime'], ['armies', 'guard', 'Arrakis'],
    ]) {
      await click(mode)
      await page.focus('#' + mode + ' [data-do="' + kind + '"]')
      await until(world => document.querySelector('#view').dataset.world === world, planet)
      await press('Enter')
      await screen('playing')
      await until(world => document.pointerLockElement && document.querySelector('#stage').textContent.includes(world), planet)
      assert.equal(await page.textContent('#charge b'), 'Z')
      assert.equal(await page.isVisible('#turntable'), false)
      await shot(kind + '-release')
      await press('p')
      await screen('paused')
      assert.ok((await page.textContent('#pause-wave')).includes(planet))
      await click('title')
      await screen('title')
      await until(() => document.querySelector('#view').dataset.world === 'Arrakis')
    }
    // Check the public build with no development state or automation hooks.
    for (const [panel, mode, rival, mission] of [
      ['armies', 'objective', 'guard', 'Rally two riders at the ridge'],
      ['duel', 'training', 'captain', 'Parry the overhead'],
    ]) {
      await click(panel)
      await click(mode)
      await click(rival)
      await screen('playing')
      await until(text => document.pointerLockElement && document.querySelector('#mission').textContent === text, mission)
      assert.ok(await page.isVisible('#task-cue'))
      assert.equal(await state(), undefined)
      await shot(mode + '-release')
      await press('p')
      await screen('paused')
      await click('title')
      await screen('title')
    }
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
