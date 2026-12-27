import assert from 'node:assert/strict'
import { browse } from './browse.mjs'
import { aim, enterFight } from './aim.mjs'

await browse('v11', async ({ page, click, until, press, state, shot, screen, journal }) => {
  const trigger = async () => { await page.mouse.down(); await page.mouse.up() }
  const phase = key => until(k => window.windscar().harvest.phase === k, key, 20000)
  const next = frame => until(i => window.windscar().frames > i, frame)
  const enter = async () => {
    await enterFight(page, 'harvest')
    await until(() => window.windscar().lockedPointer && window.windscar().time > .22)
    assert.equal(await page.textContent('#mission'), 'Break the shield')
    assert.equal(await page.textContent('#ability-name'), 'Shield breaker')
    assert.equal((await state()).harvest.disabled, null)
  }
  const fire = async side => {
    for (let i = 0; i < 3; i++) {
      const s = await state()
      const [x, y, z] = s.camera.position
      const dx = x - (side === 'barracks' ? -13 : 13), dz = z + 12.5
      await aim(page, s, Math.atan2(dx, dz), Math.atan2(8.5 - y, Math.hypot(dx, dz)))
      await next(s.frames)
    }
    await trigger()
    await until(() => !!window.windscar().harvest.rocket)
    assert.equal((await state()).harvest.rocket.hit, side)
    await shot('shot-' + side)
    await until(() => !!window.windscar().harvest.disabled)
    assert.equal((await state()).harvest.disabled, side)
    await shot('impact-' + side)
    await aim(page, await state(), 0, .031)
  }

  await click('easier')
  await enter()
  await shot('ride')
  await trigger()
  await page.keyboard.down('d')
  await until(() => window.windscar().player.x > 1.5)
  await page.keyboard.up('d')
  await until(() => window.windscar().events.some(e => e.type === 'miss'))
  await press('x')
  await until(() => window.windscar().view === 'eyes' && !window.windscar().harvest.reload)
  await shot('eyes')
  await fire('guns')
  await phase('breach')
  await until(() => window.windscar().waveTime > .7)
  assert.equal((await state()).enemies.length, 5)
  assert.equal(await page.textContent('#charge b'), 'Z')
  await shot('guards')
  await press('x')
  await press('p')
  await screen('paused')
  await click('title')
  await screen('title')
  await enter()
  await fire('barracks')
  await phase('breach')
  assert.equal((await state()).enemies.length, 3)
  await page.keyboard.down('w')
  await page.keyboard.down('Shift')
  const phases = journal.phases = ['ride']
  let diving = false, walking = true, swing = -1, warning = false
  for (;;) {
    const s = await state()
    if (s.screen !== 'playing') break
    assert.ok(s.time < 60)
    const h = s.harvest, p = s.player
    if (h.phase !== phases.at(-1)) {
      phases.push(h.phase)
      await shot(h.phase)
    }
    const escape = h.phase === 'escape'
    const feed = h.phase === 'engine' && !h.openedBy
    const tx = feed ? h.feeds.includes(0) ? 6.82 : -6.82 : 0
    const tz = escape ? 2 : feed ? -24.5 : h.phase === 'engine' ? -30 : -19
    const near = h.phase === 'engine' && Math.hypot(p.x - tx, p.z - tz) < (feed ? 1.64 : 2.2)
    await aim(page, s, Math.atan2(p.x - tx, p.z - tz))
    if (h.feeds.length && !journal.firstCut) {
      journal.firstCut = s.time
      await shot('feed')
    }
    if (h.openedBy && !journal.openedBy) {
      journal.openedBy = h.openedBy
      await shot('reactor')
    }
    if (near === walking) {
      walking = !near
      if (walking) await page.keyboard.down('w')
      else await page.keyboard.up('w')
    }
    const dive = escape || (h.phase === 'breach' && p.z < 3 && p.z > 0 && p.cooldown === 0) ||
      (h.phase === 'engine' && p.z < -18 && p.z > -22 && p.cooldown === 0) ||
      (diving && p.cooldown > 6.68)
    if (dive !== diving) {
      if (dive) await page.keyboard.down('z')
      else await page.keyboard.up('z')
      diving = dive
    }
    if (near && s.time > swing + .26) {
      await trigger()
      swing = s.time
    }
    if (!warning && h.strike) { warning = true; await shot('artillery') }
    await next(s.frames)
  }
  assert.deepEqual(phases, ['ride', 'breach', 'engine', 'escape'])
  assert.equal(journal.openedBy, 'feeds')
  await page.keyboard.up('w')
  await page.keyboard.up('Shift')
  await page.keyboard.up('z')
  const clock = (await state()).frames
  await until(frame => window.windscar().frames > frame + 14 || window.windscar().screen === 'victory', clock)
  await shot('destruction')
  await screen('victory')
  assert.match(await page.textContent('#result-cause'), /Harvester destroyed/)
  assert.equal(await page.isVisible('[data-do="replay"]'), false)
  await shot('result', true)
  await click('restart')
  await until(() => window.windscar().lockedPointer && window.windscar().time > .1)
  assert.equal((await state()).harvest.disabled, null)
  await press('p')
  await click('title')
  await screen('title')
  await enterFight(page, 'battle')
  await until(() => window.windscar().lockedPointer && window.windscar().time > .2)
  assert.equal(await page.textContent('#mission'), 'Ambush the sentry')
  assert.equal((await state()).harvest, undefined)
  await shot('salt-pass')
})
