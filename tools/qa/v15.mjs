import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { join } from 'node:path'
import { browse } from './browse.mjs'

const site = process.env.WINDSCAR_SITE
const viewport = { width: 1280, height: 800 }
const label = site ? 'v15-site' : 'v15'
const ready = async p => {
  await p.waitForFunction(() => !document.querySelector('#duel-ready').disabled, undefined, { timeout: 20000 })
  await p.locator('#duel-ready').click()
  await p.locator('body[data-screen=playing]').waitFor({ state: 'attached' })
}
const live = p => p.waitForFunction(() => document.body.dataset.screen === 'playing' &&
  document.querySelector('#duel-banner').hidden && document.querySelector('#stage').textContent.startsWith('Online duel'))
const hp = async p => Number(await p.textContent('#hp'))
const readyLabel = p => p.textContent('#room-state')

await browse(label, async ({ page, click, screen, shot, state, output, journal }) => {
  page.setDefaultTimeout(20000)
  const origin = new URL(page.url()).origin
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
  const friendBrowser = await chromium.launch({ channel: process.env.WINDSCAR_BROWSER ?? 'chrome', headless: true,
    args: ['--enable-gpu', '--ignore-gpu-blocklist'] })
  const guest = await friendBrowser.newPage({ viewport })
  guest.setDefaultTimeout(20000)
  guest.on('pageerror', e => journal.errors.push(e.stack ?? e.message))
  // Cut the real transport once. Do not stub either the game or the server.
  let dropGuest
  if (!site) await guest.routeWebSocket('**/api/duel', socket => {
    const backend = socket.connectToServer()
    dropGuest = () => Promise.all([backend.close(), socket.close()])
  })
  const observe = p => p.evaluate(() => window.windscar?.())
  try {
    const duplicates = await page.evaluate(() => {
      const ids = Array.from(document.querySelectorAll('[id]'), el => el.id)
      return ids.filter((id, i) => ids.indexOf(id) !== i)
    })
    assert.deepEqual(duplicates, [], 'lobby controls must not shadow the combat HUD')
    await shot('menu', true)
    await click('online')
    await screen('online')
    await shot('lobby', true)
    await page.fill('#code', 'oops')
    await page.press('#code', 'Enter')
    assert.match(await readyLabel(page), /eight-character/)
    await page.click('#host')
    await page.locator('#room-code').waitFor({ state: 'visible' })
    const code = await page.textContent('#room-code')
    assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/)
    assert.ok(await page.isDisabled('#duel-ready'))
    await page.click('#copy-invite')
    await page.waitForFunction(() => document.querySelector('#copy-invite').textContent.includes('Copied'))
    const invite = await page.evaluate(() => navigator.clipboard.readText())
    assert.equal(invite, origin + '/#duel=' + code)
    await shot('invitation')
    const url = new URL(invite)
    if (!site) url.search = 'inspect'
    await guest.goto(url.href)
    await guest.locator('#private-room').waitFor({ state: 'visible' })
    assert.equal(await guest.textContent('#room-code'), code)
    assert.equal(new URL(guest.url()).hash, '')
    await ready(page)
    await page.waitForFunction(() => document.querySelector('#duel-banner').textContent.includes('Waiting'))
    await ready(guest)
    await page.waitForFunction(() => document.querySelector('#duel-banner').textContent.includes('Blades'))
    await shot('countdown')
    await Promise.all([live(page), live(guest)])
    assert.equal(await hp(page), 240)
    assert.equal(await hp(guest), 240)
    if (!site) {
      const a = await state(), b = await observe(guest)
      assert.ok(a.lockedPointer && b.lockedPointer)
      assert.equal(a.enemies[0].z, b.player.z)
      assert.equal(b.enemies[0].z, a.player.z)
      assert.ok(Math.abs(a.player.yaw - b.player.yaw) > 3)
    }
    if (!site) {
      assert.ok(dropGuest)
      await dropGuest()
      await page.waitForFunction(() => window.windscar().online.message.includes('Blades ready'))
      const restored = await state()
      assert.ok(restored.time < 2 && restored.online.round === 1)
      await shot('reconnected')
      await Promise.all([live(page), live(guest)])
      assert.equal(await hp(guest), 240)
      assert.equal((await observe(guest)).online.round, 1)
      journal.reconnected = true
    }
    await shot('duel')
    await guest.screenshot({ path: join(output, 'guest.jpg'), quality: 92 })
    await guest.mouse.down({ button: 'right' })
    if (!site) await page.waitForFunction(() => window.windscar().enemies[0].action === 'guard')
    await guest.mouse.up({ button: 'right' })
    await page.keyboard.down('w')
    for (let i = 0; i < 26; i++) {
      await page.keyboard.press('e')
      try {
        await guest.waitForFunction(() => Number(document.querySelector('#hp').textContent) < 240, undefined, { timeout: 450 })
        break
      } catch { /* Continue the approach until the first blade connects. */ }
    }
    const injured = await hp(guest)
    assert.ok(injured > 0 && injured < 240, 'the other browser must take damage')
    await page.waitForFunction(n => document.querySelector('#task-cue').textContent.includes(n + ' HP'), injured)
    journal.hit = { defender: injured, attacker: await hp(page) }
    await shot('contact')
    await guest.screenshot({ path: join(output, 'impact.jpg'), quality: 92 })
    for (let i = 0; i < 40; i++) {
      if (await page.getAttribute('body','data-screen') !== 'playing') break
      await page.keyboard.press('e')
      try {
        await page.locator('body[data-screen=closing]').waitFor({ state:'attached', timeout: 360 })
        break
      } catch { /* Attack again on the next exchange. */ }
    }
    await page.keyboard.up('w')
    await screen('victory')
    await guest.locator('body[data-screen=defeat]').waitFor({ state: 'attached' })
    assert.match(await page.textContent('#result-detail'), /You 1 – 0 Friend/)
    assert.match(await guest.textContent('#result-detail'), /You 0 – 1 Friend/)
    await shot('win', true)
    await page.click('#retry')
    await page.waitForFunction(() => document.querySelector('#duel-banner').textContent.includes('Waiting'))
    await guest.click('#retry')
    await page.waitForFunction(() => document.querySelector('#stage').textContent.includes('Round 2'))
    await Promise.all([live(page), live(guest)])
    assert.equal(await hp(guest), 240)
    await guest.keyboard.down('w')
    await guest.keyboard.press('z')
    // A tap triggers the automatic surfacing cut. Sustained travel requires a hold.
    await page.waitForFunction(() => Number(document.querySelector('#hp').textContent) < 240)
    if (!site) assert.ok((await state()).events.some(e => e.source === 1 && e.type === 'emerge'))
    await guest.keyboard.up('w')
    await shot('rematch')
    await guest.keyboard.press('p')
    await guest.click('#paused [data-do=title]')
    await screen('title')
    await page.waitForFunction(() => document.querySelector('#notice').textContent.includes('left'))
    await shot('left')
    if (!site) {
      await click('online')
      await page.click('#host')
      await page.locator('#room-code').waitFor({ state: 'visible' })
      await guest.click('#invite')
      await guest.fill('#code', (await page.textContent('#room-code')).toLowerCase())
      await guest.press('#code', 'Enter')
      await guest.waitForFunction(() => !document.querySelector('#duel-ready').disabled)
      await guest.keyboard.press('Escape')
      await page.waitForFunction(() => document.querySelector('#room-state').textContent.includes('left'))
      await page.keyboard.press('Escape')
      await screen('title')
    }
    await click('duel')
    await click('guard')
    await screen('playing')
    await page.waitForFunction(() => document.querySelector('#stage').textContent.includes('Practice duel'))
    await shot('solo')
    console.log('Two clients completed a duel and started a rematch. Solo play restored.')
  } catch (e) {
    for (const p of [page, guest]) {
      console.log(await p.evaluate(() => [document.body?.dataset.screen,
        ...['room-state','stage','task-cue','hp','duel-banner','notice'].map(id => document.getElementById(id)?.textContent)]).catch(() => 'closed'))
    }
    await guest.screenshot({ path: join(output, 'guest-failure.jpg'), quality: 92 }).catch(() => {})
    throw e
  } finally { await friendBrowser.close() }
}, { ...viewport, url: site })
