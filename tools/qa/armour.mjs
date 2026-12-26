import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { launch } from '../launch.mjs'

const output = '.playtest/armour'
await mkdir(output, { recursive: true })
const { url, server } = await launch({ port: 0 })
let browser
try {
  browser = await chromium.launch({ channel: process.env.WINDSCAR_BROWSER ?? 'chrome', headless: true })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  page.on('response', response => { if (!response.ok()) errors.push(response.url()) })
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  const snap = async name => {
    await page.locator('#current').evaluate(el => el.decode())
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name)
    await page.screenshot({ path: output + '/' + name + '.jpg', fullPage: true, quality: 94 })
  }
  await page.goto(url + 'armour/index.html')
  for (const [width, height] of [[1512, 945], [1024, 600], [390, 844], [320, 640]]) {
    await page.setViewportSize({ width, height })
    await snap(width + '-overview')
    await page.click('#compare')
    await page.locator('#before').evaluate(el => el.decode())
    assert.equal(await page.inputValue('#slider'), '38')
    await page.keyboard.press('ArrowLeft')
    assert.equal(await page.inputValue('#slider'), '37')
    await snap(width + '-comparison')
    await page.click('.choices button:nth-child(2)')
    assert.equal(await page.textContent('#troop'), 'Vermilion Court')
    assert.match(await page.textContent('#measurements'), /543 mm/)
    await page.click('[data-view="detail"]')
    await page.locator('#before').evaluate(el => el.decode())
    await snap(width + '-helm')
    await page.keyboard.press('Escape')
    assert.ok(await page.isHidden('#slider'))
    for (const view of ['side', 'back', 'masks', 'rear', 'quarter', 'weapons']) {
      await page.click('[data-view="' + view + '"]')
      await page.locator('#current').evaluate(el => el.decode())
      assert.equal(await page.getAttribute('#original', 'href'), view + '.jpg')
    }
    await snap(width + '-saber')
    await page.click('#all')
    await page.click('[data-view="front"]')
  }
  await page.goto(url + 'armour/index.html?compare')
  assert.ok(await page.isVisible('#slider'))
  await page.setViewportSize({ width: 1440, height: 900 })
  const box = await page.locator('#slider').boundingBox()
  assert.ok(box)
  await page.mouse.click(box.x + .8 * box.width, box.y + .5 * box.height)
  assert.ok(Number(await page.inputValue('#slider')) > 75)
  await page.keyboard.press('Escape')
  for (let i = 1; i <= 4; i++) {
    await page.click('.choices button:nth-child(' + i + ')')
    await page.click('[data-view="quarter"]')
    await snap('model-' + i)
    await page.click('[data-view="weapons"]')
    const lengths = [482, 949, 837, 789]
    assert.equal(await page.locator('#measurements dd').first().textContent(), lengths[i - 1] + ' mm')
    await snap('blade-' + i)
    await page.click('#compare')
    await page.locator('#before').evaluate(el => el.decode())
    assert.equal(await page.getAttribute('#before', 'src'), 'old-weapons.jpg')
    if (i === 1) assert.match(await page.textContent('#delta'), /771 → 482 mm/)
    for (const view of ['quarter', 'side', 'back', 'detail', 'masks', 'rear', 'front']) {
      await page.click('[data-view="' + view + '"]')
      await page.locator('#before').evaluate(el => el.decode())
      assert.equal(await page.getAttribute('#before', 'src'), 'old-' + view + '.jpg')
    }
    if (i === 3) assert.match(await page.textContent('#delta'), /762 → 546 mm/)
    await snap('difference-' + i)
    await page.keyboard.press('Escape')
  }
  assert.deepEqual(errors, [])
  console.log('All eight views and all four uniforms passed at desktop and mobile widths.')
} finally {
  await browser?.close()
  server.close()
}
