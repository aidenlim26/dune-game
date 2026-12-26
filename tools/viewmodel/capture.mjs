import { strict as assert } from 'node:assert'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'

const label = process.argv[2] ?? 'review'
assert.match(label, /^[a-zA-Z0-9_-]+$/)
const output = join('.playtest', 'first-person', label)
await mkdir(output, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--js-flags=--random-seed=83'],
})
const log = [], errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 })
  page.on('pageerror', e => errors.push(e.message))
  const state = () => page.evaluate(() => window.windscar())
  const wait = ms => page.clock.runFor(ms)
  const key = name => page.keyboard.press(name)
  async function shot(name, ms = 0) {
    await wait(ms)
    const s = await state()
    const { action, attack, phase, phaseT } = s.player
    console.log(name, s.time.toFixed(3), action, attack ?? '', phase, phaseT.toFixed(3), s.view, s.screen)
    log.push({ name, ...s })
    assert.equal(s.view, 'eyes')
    await page.screenshot({ path: join(output, name + '.jpg'), quality: 93 })
  }

  async function phase(attack, phase, minimum, name) {
    for (let frame = 0; frame < 64; frame++) {
      await wait(16)
      const p = (await state()).player
      if (p.attack === attack && p.phase === phase && p.phaseT >= minimum) return shot(name)
    }
    throw Error('Could not capture ' + name)
  }
  async function stroke(attack) {
    await phase(attack, 'windup', 0.81, attack + '-draw')
    await phase(attack, 'active', 0.358, attack + '-contact')
    await phase(attack, 'recover', 0.009, attack + '-follow')
  }

  async function restart() {
    await key('p')
    await page.locator('[data-do="restart"]:visible').click({ force: true })
    await wait(96)
    await key('Tab')
    await wait(176)
  }

  const epoch = new Date('2025-01-01T12:00:00Z')
  await page.clock.install({ time: epoch })
  await page.goto('http://127.0.0.1:5173/?inspect', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#title:not([hidden])', { timeout: 20000 })
  await page.clock.pauseAt(new Date(epoch.getTime() + 60000))
  await page.mouse.move(720, 405)
  await page.locator('#begin').click({ force: true })
  await wait(96)
  await key('v')
  await key('Tab')
  await shot('ready', 176)
  await page.mouse.down({ button: 'right' })
  await shot('guard', 256)
  await page.mouse.up({ button: 'right' })
  await wait(112)
  await page.mouse.down()
  await page.mouse.up()
  await stroke('cut')
  await page.mouse.down()
  await page.mouse.up()
  await stroke('backcut')
  await restart()
  await page.mouse.down()
  await wait(368)
  await stroke('heavy')
  await page.mouse.up()
  await restart()
  await key('q')
  await stroke('thrust')
  await restart()
  await page.mouse.down({ button: 'middle' })
  await page.mouse.up({ button: 'middle' })
  await stroke('overhead')
  await restart()
  await key('e')
  await shot('submerged', 432)
  await stroke('rise')
  await restart()
  await page.keyboard.down('d')
  await shot('sidestep', 224)
  await page.keyboard.up('d')
  async function defend(timed) {
    await page.keyboard.down('w')
    for (let i = 0; i < 90; i++) {
      await wait(32)
      const { player, enemies: [foe] } = await state()
      if (Math.hypot(foe.x - player.x, foe.z - player.z) < 2.85) break
    }
    await page.keyboard.up('w')
    for (let i = 0; i < 120; i++) {
      await wait(16)
      const foe = (await state()).enemies[0]
      if (foe.phase === 'windup' && foe.phaseT >= (timed ? 0.888 : 0.32)) break
    }
    await page.mouse.down({ button: 'right' })
    const type = timed ? 'parry' : 'block'
    for (let i = 0; i < 64; i++) {
      await wait(16)
      if ((await state()).events.some(e => e.type === type && e.target === 0)) {
        await shot(timed ? 'parry' : 'defence')
        if (!timed) await shot('recoil', 96)
        await page.mouse.up({ button: 'right' })
        return
      }
    }
    throw Error('No confirmed ' + type)
  }
  await defend(false)
  await restart()
  await defend(true)
  await key('q')
  await shot('riposte', 240)
  assert.ok(log.at(-1).events.some(e => e.type === 'swing' && e.riposte))

  await restart()
  await page.keyboard.down('Shift')
  await page.mouse.down()
  await wait(16)
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await stroke('sweep')
  await restart()
  await key('r')
  await shot('reverse-turn', 80)
  await stroke('reverse')
  await restart()
  await key('z')
  await stroke('collar')
} finally {
  await writeFile(join(output, 'report.json'), JSON.stringify({ log, errors }, null, 2))
  await browser.close()
}
assert.deepEqual(errors, [])
