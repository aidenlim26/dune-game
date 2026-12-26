import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { browse } from './browse.mjs'

const rush = process.argv.includes('--rush')
const mode = rush ? 'rush' : process.argv.includes('--gauntlet') ? 'gauntlet' : 'battle'
const difficulty = process.argv.includes('--veteran') ? 'veteran' : 'recruit'
const metricsOnly = process.argv.includes('--profile')
const name = mode + '-' + difficulty + (metricsOnly ? '-performance' : '')
const distance = (actor, focus) => Math.hypot(actor.x - focus.x, actor.z - focus.z)

await browse(name, async ({ press, click, page, state, until, shot, output, journal }) => {
  if (difficulty === 'recruit') await click('easier')
  if (process.argv.includes('--balanced')) {
    await click('settings')
    await page.selectOption('#pref-quality', 'medium')
    await click('back')
  }
  await click(mode)
  await until(() => window.windscar().lockedPointer && window.windscar().time > .28)
  await press('Tab')
  await page.evaluate(() => {
    const samples = window.intervals = []
    let last = 0
    const observe = time => {
      const s = window.windscar()
      if (last) samples.push([s.wave, time - last, s.stats.calls, s.stats.triangles])
      last = time
      if (s.screen === 'playing') requestAnimationFrame(observe)
    }
    requestAnimationFrame(observe)
  })
  const ledger = []
  let wave = 0, guard = false, forward = false, sprint = false, combo = 0
  let previous = -1, shotParry = false, lastAttack = -1, once = -1
  const capture = async label => { if (!metricsOnly) await shot(label) }
  const walk = async (moving, running) => {
    if (forward !== moving) {
      forward = moving
      if (moving) await page.keyboard.down('w')
      else await page.keyboard.up('w')
    }
    if (sprint !== running) {
      sprint = running
      if (running) await page.keyboard.down('Shift')
      else await page.keyboard.up('Shift')
    }
  }
  const block = async on => {
    if (guard === on) return
    guard = on
    if (on) await page.mouse.down({ button: 'right' })
    else await page.mouse.up({ button: 'right' })
  }
  let current
  const stop = performance.now() + (mode === 'gauntlet' ? 190000 : 70000)
  while (performance.now() < stop) {
    await until(t => {
      const snapshot = window.windscar()
      return snapshot.time - t >= .018 || snapshot.screen !== 'playing'
    }, previous)
    const s = current = await state()
    const p = s.player
    const now = previous = s.time
    const events = s.events.filter(e => e.at > (ledger.at(-1)?.at ?? -1))
    ledger.push(...events)
    if (s.screen !== 'playing') break
    if (rush) {
      assert.equal(s.allies.length, 2)
      assert.equal(s.enemies.length, 5)
      if (s.target !== undefined) assert.ok(s.enemies.some(enemy => enemy.id === s.target))
      for (const event of events) {
        if (event.target === undefined) continue
        const enemy = id => s.enemies.some(other => other.id === id)
        assert.notEqual(enemy(event.source), enemy(event.target), 'No friendly contact')
      }
    }
    if (s.wave !== wave) {
      wave = s.wave
      console.log('wave', wave, 'hp', p.hp, 'kills', s.kills, now.toFixed(2))
      await capture('formation-' + wave)
      continue
    }
    const enemy = s.enemies.find(e => e.id === s.target && e.hp > 0)
    if (!enemy || s.waveTime < 0) {
      await block(false)
      await walk(false, false)
      if (s.waveTime >= 0 && s.enemies.some(e => e.hp > 0)) await press('Tab')
      continue
    }
    const gap = distance(p, enemy)
    const incoming = enemy.phase === 'windup' && gap < 2.7
    const waiting = (s.wave === 2 || rush) && !s.parries && s.waveTime < 3.4
    const risk = p.stamina < 16
    const ready = p.action === 'idle' || p.action === 'guard' || (p.phase === 'recover' && p.phaseT > .44)
    if (s.parries && !shotParry) {
      shotParry = true
      await capture('deflect')
    }
    const timedGuard = incoming && enemy.phaseT > .865 && !p.riposte
    await block(timedGuard || (guard && enemy.phase === 'active' && !p.riposte))
    if (guard || (incoming && !p.riposte && waiting) || risk || waiting) {
      await walk(false, false)
      continue
    }
    if (s.waveTime > 2 && once !== wave && gap < 2 && !incoming) {
      once = wave
      await capture('exchange-' + wave)
    }
    const dive = p.cooldown <= 0 && p.stamina >= 18 && gap <= 5.65 && !p.riposte
    await walk(!dive && gap > 1.17, !dive && gap > 3 && p.stamina >= 30)
    if (!ready || now - lastAttack < .31) continue
    if (dive) {
      await press('z')
    } else if (gap < 1.55 && enemy.action === 'guard' && p.stamina > 25) {
      await press('f')
    } else if (gap < 2.26 && (p.riposte || gap > 1.67)) {
      await press('q')
    } else if (gap < 1.9) {
      if (rush) {
        const attack = ['r', 'e', 'sweep'][combo++ % 3]
        if (attack === 'sweep') {
          await page.keyboard.down('Shift')
          await page.mouse.down()
          await page.mouse.up()
          await page.keyboard.up('Shift')
        } else await press(attack)
      } else if (combo++ % 3 === 2 && enemy.kind !== 'captain') await page.mouse.wheel(0, 50)
      else {
        await page.mouse.down()
        await page.mouse.up()
      }
    } else continue
    lastAttack = now
  }
  await block(false)
  await walk(false, false)
  const frames = await page.evaluate(() => window.intervals)
  const rows = []
  for (const n of new Set(frames.map(list => list[0]))) {
    const active = frames.filter(sample => sample[0] === n)
    const ms = active.map(f => f[1]).sort((a, b) => a - b)
    const total = ms.reduce((a, b) => a + b, 0)
    const summary = {
      wave: n, samples: active.length, fps: +(ms.length * 1000 / total).toFixed(1),
      median: +ms[Math.floor(ms.length * .5)].toFixed(1), p95: +ms[Math.floor(ms.length * .95)].toFixed(1),
      peakCalls: Math.max(...active.map(row => row[2])), peakTriangles: Math.max(...active.map(row => row[3])),
    }
    rows.push(summary)
  }
  console.table(rows)
  journal.performance = rows
  await writeFile(join(output, 'fight.json'), JSON.stringify({ current, ledger, rows, frames }, null, 2))
  assert.ok(current.screen !== 'playing', 'The battle must finish within the playtest budget')
  await until(() => ['victory', 'defeat'].includes(window.windscar().screen))
  const result = await state()
  console.log(result.screen, 'kills', result.kills, 'parries', result.parries, 'hp', result.player.hp)
  await shot('result', true)
  assert.equal(result.screen, 'victory')
  assert.equal(result.kills, mode === 'gauntlet' ? 18 : 5)
  assert.equal(result.wave, rush ? 1 : mode === 'gauntlet' ? 8 : 3)
  if (rush) {
    assert.equal(await page.innerText('#stat-kills-label').then(s => s.toLowerCase()), 'team kills')
    assert.equal(await page.textContent('#stat-kills'), '5')
    await click('replay')
    await until(() => window.windscar().replay?.time > .1)
    const replay = (await state()).replay
    assert.ok(result.enemies.some(e => e.id === replay.victim))
    assert.ok([0, 1, 2].includes(replay.attacker))
    await until(() => {
      const clip = window.windscar().replay
      return clip.time >= clip.impact - .09
    }, undefined, 16000)
    await press('Space')
    await shot('replay-contact')
    await press('Escape')
    await until(() => window.windscar().screen === 'victory')
    assert.equal((await state()).kills, 5)
  }
}, {
  width: 1920, height: 1080,
  args: process.argv.includes('--uncapped') ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [],
})
