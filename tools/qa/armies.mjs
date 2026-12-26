import assert from 'node:assert/strict'
import { browse } from './browse.mjs'

const inspect = !process.argv.includes('--profile')
const choices = ['guard', 'heavy', 'captain']
const locations = { guard: 'Arrakis', heavy: 'Giedi Prime', captain: 'Enfeil' }
const army = choices.find(a => process.argv.includes(a))
const modes = army ? [army] : choices
const label = 'armies' + (inspect ? '' : '-profile')

await browse(label, async ({ page, click, screen, press, state, until, shot, journal }) => {
  const capture = async (key, settle = false) => { if (inspect) await shot(key, settle) }
  assert.equal(await page.locator('#title button:focus').getAttribute('data-do'), 'armies')
  await capture('main', true)
  await press('Enter')
  await screen('armies')
  await press('Escape')
  await screen('title')
  journal.battles = []
  for (const kind of modes) {
    await click('armies')
    await screen('armies')
    for (let i = 0; i < choices.indexOf(kind); ++i) await press('ArrowDown')
    assert.equal(await page.locator('#armies button:focus').getAttribute('data-do'), kind)
    await until(world => window.windscar().stats.location === world, locations[kind])
    await capture(kind + '-army', true)
    const mark = await page.evaluate(() => performance.now())
    await press('Enter')
    await until(() => window.windscar().lockedPointer && window.windscar().time > .12)
    const ready = await page.evaluate(start => Math.round(performance.now() - start), mark)
    const lineup = await state()
    assert.equal(lineup.mode, 'war')
    assert.equal(lineup.stats.location, locations[kind])
    assert.equal(lineup.player.maxStamina, 300)
    assert.equal(lineup.stats.figures, 24)
    assert.equal(lineup.allies.length, 11)
    assert.equal(lineup.enemies.length, 12)
    assert.deepEqual(new Set(lineup.enemies.map(a => a.kind)), new Set([kind]))
    assert.deepEqual(new Set(lineup.enemies.map(a => a.rank)), new Set([0, 1, 2]))
    assert.match(await page.textContent('#mission'), /12 riders.*12 defenders/)
    await page.evaluate(() => {
      const frame = window.battleFrames = []
      let last = 0
      const read = now => {
        const s = window.windscar()
        if (last) frame.push([s.time, now - last, s.stats.calls, s.stats.triangles, s.kills])
        last = now
        if (s.screen === 'playing' && s.time < 6.1) requestAnimationFrame(read)
      }
      requestAnimationFrame(read)
    })
    await capture(kind + '-line')
    await until(() => window.windscar().time > 1.1)
    await capture(kind + '-advance')
    await press('Tab')
    const first = await state()
    assert.ok(first.enemies.some(a => a.id === first.target))
    await press('x')
    const cycled = await state()
    assert.ok(cycled.enemies.some(a => a.id === cycled.target && a.id !== first.target))
    await press('Tab')
    await until(() => window.windscar().time > 2.36)
    await capture(kind + '-contact')
    await until(() => window.windscar().time > 4.2 || window.windscar().screen !== 'playing')
    await capture(kind + '-clash')
    await until(() => window.windscar().time > 6.1 || window.windscar().screen !== 'playing')
    const after = await state()
    const data = await page.evaluate(() => window.battleFrames)
    const ms = data.map(d => d[1]).sort((a, b) => a - b)
    const row = { kind, ready, samples: ms.length,
      fps: +(ms.length * 1000 / ms.reduce((s, x) => s + x, 0)).toFixed(1),
      p95: +ms[Math.floor(ms.length * .95)].toFixed(1), peak: +ms.at(-1).toFixed(1),
      calls: Math.max(...data.map(d => d[2])), triangles: Math.max(...data.map(d => d[3])),
      lost: after.allies.filter(a => a.hp === 0).length, defeated: after.kills }
    journal.battles.push(row)
    console.log(JSON.stringify(row))
    assert.equal(after.kills, after.enemies.filter(a => a.hp <= 0).length)
    assert.equal(after.personal, 0)
    if (after.screen === 'playing') {
      await press('p')
      await screen('paused')
      await click('restart')
      await until(() => window.windscar().time > .14 && window.windscar().time < 1)
      const retry = await state()
      assert.equal(retry.kills, 0)
      assert.equal(retry.enemies[0].kind, kind)
      assert.equal(retry.stats.location, locations[kind])
      await press('p')
      await screen('paused')
    } else await until(() => ['victory', 'defeat'].includes(window.windscar().screen))
    await click('title')
    await screen('title')
    await until(() => window.windscar().stats.location === 'Arrakis')
  }
}, { width: 1920, height: 1080 })
