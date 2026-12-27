import assert from 'node:assert/strict'
import { browse } from './browse.mjs'
import { enterFight, faceNearest } from './aim.mjs'

// A physical-input run. No writes to actors, time, HP or the route flag.
for (const route of ['riders', 'relay']) {
  if (process.argv[2] && process.argv[2] !== route) continue
  await browse('raid-' + route, async ({ page, shot, until, press, screen, state, click, journal }) => {
    await click('easier')
    await enterFight(page, 'raid')
    await until(() => window.windscar().lockedPointer && window.windscar().time > .12)
    const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
    const phases = journal.phases = []
    let previous = 0, guard = false, walk = false, close = false, attack = -1
    const block = async on => {
      if (guard === on) return
      guard = on
      if (on) await page.mouse.down({button:'right'})
      else await page.mouse.up({button:'right'})
    }
    const move = async on => {
      if (walk === on) return
      walk = on
      if (on) await page.keyboard.down('w')
      else await page.keyboard.up('w')
    }
    while (previous < 105) {
      await until(t => {
        const s = window.windscar()
        return s.screen !== 'playing' || s.time >= t + .016
      }, previous)
      const s = await state()
      if (s.screen !== 'playing') break
      const p = s.player
      previous = s.time
      const phase = s.raid.phase
      if (phase !== phases.at(-1)) {
        phases.push(phase)
        console.log(route, phase, p.hp, s.kills)
        await move(false)
        await block(false)
        await shot(phase)
        continue
      }
      if (s.raid.choice) assert.equal(s.raid.choice, route)
      if (phase === 'choice') {
        const target = { ...s.raid[route], hp: 1 }
        await faceNearest(page, { ...s, enemies: [target] })
        const gap = distance(p, target)
        await move(gap > 1.43)
        if (gap <= 1.43 && p.action === 'idle') {
          if (!close) {
            close = true
            await shot('target')
          }
          await page.mouse.down()
          await page.mouse.up()
        }
        continue
      }
      const enemy = await faceNearest(page, s)
      if (!enemy) continue
      const gap = distance(p, enemy)
      const incoming = enemy.phase === 'windup' && gap < 2.7
      const ready = p.action === 'idle' || p.action === 'guard' || (p.phase === 'recover' && p.phaseT > .55)
      const riposte = p.riposte > 0
      await block(!riposte && ((incoming && enemy.phaseT > .79) || (guard && enemy.phase === 'active')))
      const dive = p.cooldown <= 0 && p.stamina >= 22 && gap <= 6 && !riposte
      await move(!guard && !dive && gap > 1.39)
      if (!ready || guard || s.time - attack < .22 || (incoming && !riposte)) continue
      if (dive) await press('z')
      else if (gap < 1.53 && enemy.action === 'guard' && !riposte) await press('f')
      else if (gap < 2.25 && (riposte || gap > 1.54)) await press('q')
      else if (gap < 1.64) { await page.mouse.down(); await page.mouse.up() }
      else continue
      attack = s.time
    }
    await block(false)
    await move(false)
    await until(() => ['victory','defeat'].includes(window.windscar().screen))
    await shot('result', true)
    assert.deepEqual(phases, ['ambush','choice','reinforcements','captain'])
    assert.equal((await state()).screen, 'victory')
    assert.equal((await state()).kills, route === 'riders' ? 9 : 7)
    await click('replay')
    await screen('replay')
    await shot('replay')
    await press('Escape')
    await screen('victory')
    await click('restart')
    await screen('playing')
    assert.equal((await state()).raid.choice, null)
    assert.equal((await state()).raid.phase, 'ambush')
  })
}
