import assert from 'node:assert/strict'
import { browse } from './browse.mjs'

const names = { guard: 'Arrakis', heavy: 'Giedi Prime', captain: 'Enfeil' }
const quality = process.argv[2] ?? 'high'
const portraits = process.argv.includes('--portraits')

await browse('worlds-' + quality, async ({ page, click, press, until, state, screen, shot, journal }) => {
  await click('settings')
  await page.selectOption('#pref-quality', quality)
  await click('back')
  const expect = async name => {
    await until(world => window.windscar().stats.location === world, name)
    const frame = (await state()).frames
    await until(f => window.windscar().frames > f + 3, frame)
    assert.equal(await page.locator('canvas#view').getAttribute('data-world'), name)
  }
  const inspect = async (army, direction = 1) => {
    await page.mouse.move(1360, 452)
    await page.mouse.down()
    await page.mouse.move(1360 + direction * 93, 494, { steps: 6 })
    await page.mouse.up()
    await page.mouse.wheel(0, -700)
    await until(() => {
      const p = window.windscar().inspection
      return p.zoom > .995 && p.lift > .04 && Math.abs(p.turn) > .55
    })
    assert.equal((await state()).yaw, 0)
    await page.mouse.move(986, 440)
    await shot(army + '-detail')
    await page.mouse.dblclick(1435, 471)
    await until(() => {
      const p = window.windscar().inspection
      return Math.abs(p.turn) + Math.abs(p.zoom) + Math.abs(p.lift) < .005
    })
    await press(']')
    await press('-')
    await until(() => window.windscar().inspection.zoom < -.24 && window.windscar().inspection.turn > .51)
    await press('Home')
    await until(() => Math.abs(window.windscar().inspection.turn) < .002)
  }
  await expect(names.guard)
  await shot('rider', true)
  await inspect('rider')
  await click('armies')
  journal.changes = []
  for (let i = 0; i < 7; ++i) {
    if (i) await press('ArrowDown')
    const army = Object.keys(names)[i % 3]
    const planet = names[army]
    await expect(planet)
    const s = await state()
    journal.changes.push({ ...s.stats, planet })
    assert.equal(s.stats.figures, 0, 'a preview must not launch a battle')
    assert.equal(await page.textContent('#armies .chosen .planet'), planet)
    if (i < 3) {
      await shot(army, true)
      await inspect(army, i === 1 ? -1 : 1)
    }
  }
  assert.equal(journal.changes[3].geometries, journal.changes[6].geometries)
  assert.equal(journal.changes[3].textures, journal.changes[6].textures)
  await press('Escape')
  await expect(names.guard)
  if (portraits) return
  for (const army of ['captain', 'heavy', 'guard']) {
    const planet = names[army]
    await click('duel')
    await page.focus('#duel [data-do="' + army + '"]')
    await expect(planet)
    await shot(army + '-close', true)
    await press('=')
    await until(() => window.windscar().inspection.zoom > .2)
    await press('Enter')
    await screen('playing')
    await until(() => window.windscar().time >= .13)
    await expect(planet)
    assert.equal((await state()).stats.figures, 2)
    assert.deepEqual((await state()).inspection, { turn: 0, lift: 0, zoom: 0 })
    assert.equal(await page.isVisible('#turntable'), false)
    assert.ok((await page.textContent('#stage')).includes(planet))
    assert.equal(await page.textContent('#ability strong'), army === 'heavy' ? 'Ash ambush' : 'Sand ambush')
    await shot(army + '-approach')
    await press('z')
    await until(() => window.windscar().player.action === 'burrow' && window.windscar().player.progress > .36)
    await shot(army + '-dive')
    await until(() => window.windscar().player.attack === 'rise' || window.windscar().screen === 'closing')
    await shot(army + '-rise')
    if ((await state()).screen === 'playing') {
      await press('p')
      await screen('paused')
    } else await until(() => ['victory', 'defeat'].includes(window.windscar().screen))
    await click('restart')
    await until(() => window.windscar().time > .14 && window.windscar().time < 1)
    await expect(planet)
    await press('r')
    await until(() => window.windscar().player.attack === 'collar')
    assert.equal((await state()).player.cooldown, 0)
    await press('p')
    await screen('paused')
    await click('title')
    await expect(names.guard)
  }
  await click('custom')
  await click('rush')
  await screen('playing')
  await expect(names.guard)
  assert.equal((await state()).stats.figures, 8)
}, { width: 1920, height: 1080 })
