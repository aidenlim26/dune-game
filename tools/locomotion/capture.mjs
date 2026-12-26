import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { browse } from '../qa/browse.mjs'

// Run against the existing local dev server. Playwright controls display
// time, while all movement, camera and attack input goes through the game.
const epoch = new Date('2025-01-01T12:00:00Z')
await browse('motion-v2/game', async ({ page, state, press, shot, output, journal }) => {
  await page.clock.pauseAt(new Date(epoch.getTime() + 60000))
  const advance = ms => page.clock.runFor(ms)
  const down = key => page.keyboard.down(key)
  const up = key => page.keyboard.up(key)
  const take = async (name, ms, view = 'wide') => {
    await advance(ms)
    const s = await state()
    assert.equal(s.screen, 'playing')
    assert.equal(s.view, view)
    await shot(name)
    return s
  }
  await page.mouse.move(640, 360)
  await page.locator('[data-do="battle"]:visible').click({ force: true })
  await take('01-centred', 96, 'chase')
  await press('c')
  await advance(224)
  await down('Shift')
  await down('w')
  await down('d')
  await take('02-drive', 96)
  const run = await take('03-run', 112)
  assert.ok(Math.hypot(run.player.vx, run.player.vz) > 6)
  await take('04-pass', 96)
  await up('Shift')
  await up('w')
  await take('05-right', 192)
  await up('d')
  await down('a')
  await take('06-brake', 48)
  const reverse = await take('07-left', 128)
  assert.ok(reverse.player.vx < -3)
  await up('a')
  await take('08-stop', 240)
  const before = await state()
  await page.mouse.move(1130, 360)
  const turn = await take('09-pivot', 64)
  assert.ok(Math.abs(turn.yaw - before.yaw) > 0.3)
  assert.ok(Math.abs(turn.player.yaw - turn.yaw) < 0.01)
  await take('10-plant', 144)
  // Let the sentry finish an attack. Its timing can change with difficulty.
  for (let n = 0; n < 28 && (await state()).player.action !== 'stagger'; n++) await advance(32)
  if ((await state()).player.action === 'stagger') {
    await take('11-stagger', 32)
    await take('12-catch', 64)
    await take('13-transfer', 64)
    await take('14-stand', 128)
  }
  // Start outside the sentry's attack. The live AI can interrupt a thrust
  // if the rider turns away at the end of the sidestep sequence.
  await press('p')
  await page.locator('[data-do="restart"]:visible').click({ force: true })
  await advance(224)
  await press('q')
  await take('15-load', 176)
  const lunge = await take('16-lunge', 112)
  assert.equal(lunge.player.attack, 'thrust')
  await take('17-recover', 176)
  await press('v')
  await down('s')
  await take('18-eyes', 256, 'eyes')
  await up('s')
  await press('v')
  await take('19-return', 192)
  await press('c')
  await take('20-centred', 288, 'chase')
  const height = Math.ceil(journal.screens.length / 4) * 248
  const sheet = await page.context().browser().newPage({ viewport: { width: 1440, height } })
  const tiles = await Promise.all(journal.screens.map(async ({ file, before }) => {
    const data = await readFile(join(output, file), 'base64')
    return '<section><img src="data:image/jpeg;base64,' + data + '"><span>' +
      file.slice(3, -4) + ' · ' + before.time.toFixed(2) + ' s</span></section>'
  }))
  await sheet.setContent('<style>body{margin:0;display:grid;grid-template-columns:repeat(4,1fr);' +
    'background:#191511;color:#f2ddbd;font:16px system-ui}img{width:360px;display:block}' +
    'span{display:block;padding:10px 12px;line-height:25px}</style>' + tiles.join(''))
  await sheet.screenshot({ path: join(output, 'sequence.jpg'), quality: 94 })
  await sheet.close()
}, {
  url: 'http://127.0.0.1:5173/?inspect', width: 1280, height: 720,
  args: ['--mute-audio', '--js-flags=--random-seed=81'],
  prepare: async page => {
    page.setDefaultTimeout(30000)
    await page.clock.install({ time: epoch })
  },
})
