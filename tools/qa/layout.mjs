import assert from 'node:assert/strict'
import { browse } from './browse.mjs'

// Panels can scroll on short displays. Horizontal scrolling, clipped keys or
// a fighting prompt obscuring the player's arms should never be necessary.
await browse('layout', async ({ page, click, press, until, shot, screen, journal }) => {
  const sizes = [[1512, 945], [1024, 600], [844, 390], [390, 844]]
  const trouble = []
  journal.layout = []
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    for (const panel of ['title', 'online', 'armies', 'duel', 'assault', 'custom', 'settings', 'controls']) {
      if (panel !== 'title') await click(panel)
      await shot(width + '-' + panel, true)
      const result = await page.locator('#' + panel).evaluate(el => {
        const problems = []
        for (const target of el.querySelectorAll('button, a, label, kbd, dd, select, p, .menu')) {
          const r = target.getBoundingClientRect()
          if (r.width && (r.left < -1 || r.right > innerWidth + 1 || target.scrollWidth > target.clientWidth + 3 && target.clientWidth > 0)) {
            problems.push(target.id || target.textContent.trim().slice(0, 28))
          }
        }
        return { horizontal: el.scrollWidth - el.clientWidth, scroll: el.scrollHeight - el.clientHeight, problems }
      })
      journal.layout.push({ width, panel, ...result })
      if (result.horizontal > 1 || result.problems.length) trouble.push([width, panel, result])
      if (panel !== 'title') await click('back')
      await screen('title')
    }
    await click('custom')
    await click('battle')
    await until(() => window.windscar().time > .18 && window.windscar().lockedPointer)
    await shot(width + '-hud')
    const rects = await page.evaluate(() => ['vitals','ability','hint'].map(id => {
      const { top, right, bottom, left } = document.getElementById(id).getBoundingClientRect()
      return { id, top, right, bottom, left }
    }))
    const [hp, ability, hint] = rects
    if (hp.right >= ability.left || hint.bottom > Math.min(hp.top, ability.top) || (width > 980 && hint.right > width * .4)) {
      trouble.push([width, 'HUD collision', rects])
    }
    await press('p')
    await screen('paused')
    await click('title')
    await screen('title')
  }
  assert.deepEqual(trouble, [])
})
