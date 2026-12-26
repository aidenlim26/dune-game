import assert from 'node:assert/strict'
import { browse } from './browse.mjs'

// Observe the fixed-step game. Never inject actions into the simulation.
await browse('v6-flow', async ({ page, press, click, state, screen, shot, until, journal }) => {
  const playing = () => until(() => window.windscar().lockedPointer && window.windscar().time > .13)
  const quit = async () => {
    await press('p')
    await screen('paused')
    await click('title')
    await screen('title')
  }
  await click('duel')
  await press('ArrowRight')
  assert.equal(await page.locator('[data-do="training"]').getAttribute('aria-pressed'), 'true')
  await shot('drills-menu', true)
  await press('Enter')
  await playing()
  assert.equal((await state()).mode, 'training')
  await page.mouse.down({ button: 'right' })
  await until(() => window.windscar().lesson.feedback.includes('early'))
  await page.mouse.up({ button: 'right' })
  await shot('early')
  await until(() => {
    const a = window.windscar().enemies[0]
    return !window.windscar().lesson.feedback && a.phase === 'windup' && a.phaseT > .9
  })
  await page.mouse.down({ button: 'right' })
  await page.mouse.up({ button: 'right' })
  await until(() => {
    const { enemies, lesson } = window.windscar()
    return lesson.stage === 2 && enemies[0].phase === 'windup' && enemies[0].phaseT > .9
  })
  await page.mouse.down({ button: 'right' })
  await until(() => window.windscar().player.riposte > 0)
  await page.mouse.up({ button: 'right' })
  await page.mouse.down()
  await page.mouse.up()
  await until(() => window.windscar().lesson.stage === 3)
  await page.mouse.down({ button: 'middle' })
  await page.mouse.up({ button: 'middle' })
  await until(() => window.windscar().enemies[0].highGuard)
  await shot('high-guard')
  await until(() => window.windscar().lesson.feedback.includes('Too late'))
  await until(() => !window.windscar().lesson.feedback)
  await page.mouse.down({ button: 'middle' })
  await page.mouse.up({ button: 'middle' })
  await until(() => window.windscar().enemies[0].highGuard)
  await press('q')
  await until(() => window.windscar().lesson.passed === 3)
  await screen('victory')
  assert.equal(await page.textContent('#stat-kills'), '3 / 3')
  assert.ok((await state()).events.some(e => e.opening))
  await shot('completed', true)
  await click('restart')
  await playing()
  assert.equal((await state()).lesson.stage, 1)
  await quit()

  await click('easier')
  journal.goals = []
  for (const kind of ['captain', 'heavy', 'guard']) {
    await click('armies')
    await click('objective')
    if (kind === 'guard') await shot('objective-menu', true)
    await click(kind)
    await playing()
    const initial = await state()
    assert.equal(initial.mode, 'objective')
    assert.equal(initial.objective.army, kind)
    assert.equal(initial.stats.figures, 24)
    assert.equal(initial.objective.phase, 1)
    await shot(kind + '-advance')
    journal.goals.push(initial.objective.zone.name)
    if (kind !== 'guard') {
      await press('Tab')
      await press('x')
      await quit()
      continue
    }
    await press('p')
    await screen('paused')
    const paused = (await state()).objective.remaining
    await shot('orders', true)
    assert.equal((await state()).objective.remaining, paused)
    await click('resume')
    await playing()
    const keys = new Set()
    const walk = async next => {
      for (const key of keys) if (!next.includes(key)) {
        await page.keyboard.up(key)
        keys.delete(key)
      }
      for (const key of next) if (!keys.has(key)) {
        await page.keyboard.down(key)
        keys.add(key)
      }
    }
    let captured = false
    for (let i = 0; i < 550; i++) {
      const { screen: current, player: p, objective: goal } = await state()
      if (current !== 'playing') break
      const dx = goal.zone.x - p.x, dz = goal.zone.z - p.z
      const keys = []
      if (Math.hypot(dx, dz) > 3.7) keys.push('Shift')
      if (Math.abs(dx) > .8) keys.push(dx > 0 ? 'd' : 'a')
      if (Math.abs(dz) > .8) keys.push(dz > 0 ? 's' : 'w')
      await walk(keys)
      if (goal.phase === 2 && !captured) {
        captured = true
        await shot('ridge-taken')
      }
      if (goal.phase === 2 && goal.progress > .5) break
      if (goal.phase === 2 && goal.instruction.includes('Contested') && p.action === 'idle') {
        await page.mouse.down()
        await page.mouse.up()
      }
      await page.waitForTimeout(60)
    }
    await walk([])
    assert.ok(captured)
    await shot('securing')
    // Battle seeds vary. A contested capture can still be lost while waiting.
    await until(() => ['victory', 'defeat'].includes(window.windscar().screen), undefined, 30000)
    const result = (await state()).screen
    const reason = await page.textContent('#result-cause')
    if (result === 'victory') assert.match(reason, /^(Standard taken|All defenders defeated)$/)
    else assert.match(reason, /^(You fell in battle|Time ran out)$/)
    await shot(result, true)
    await click('restart')
    await playing()
    assert.equal((await state()).objective.phase, 1)
    await quit()
  }
  await click('armies')
  await press('ArrowLeft')
  await press('Enter')
  await playing()
  assert.equal((await state()).mode, 'war')
  assert.equal((await state()).objective, undefined)
  assert.ok(await page.locator('#task').isHidden())
  await quit()
})
