// Drive mouse input in the playtest browser using the default sensitivity.
const positions = new WeakMap()

// Playwright sends absolute coordinates. Start at the button that captured
// the pointer so the first horizontal turn leaves the camera pitch alone.
export async function enterFight(page, key) {
  if (['battle', 'rush', 'gauntlet', 'raid', 'harvest'].includes(key)) await page.click('[data-do="custom"]')
  const button = page.locator('[data-do="' + key + '"]:visible')
  await button.hover()
  const { x, y, width, height } = await button.boundingBox()
  positions.set(page, { x: Math.floor(x + width / 2), y: Math.floor(y + height / 2) })
  await button.click()
}

export async function faceNearest(page, { player, enemies, yaw }) {
  const gap = a => Math.hypot(a.x - player.x, a.z - player.z)
  const enemy = enemies.filter(a => a.hp > 0).sort((a, b) => gap(a) - gap(b))[0]
  if (!enemy) return
  const turn = Math.atan2(player.x - enemy.x, player.z - enemy.z) - yaw
  const dx = Math.round(-Math.atan2(Math.sin(turn), Math.cos(turn)) / .002125)
  if (dx) {
    const cursor = positions.get(page)
    cursor.x += dx
    await page.mouse.move(cursor.x, cursor.y)
  }
  return enemy
}

// Use lens pitch for the shoulder launcher and horizontal actor bearing for footwork.
export async function aim(page, state, yaw, pitch = state.camera.pitch) {
  const cursor = positions.get(page)
  const turn = yaw - state.yaw
  const dx = Math.round(-Math.atan2(Math.sin(turn), Math.cos(turn)) / .002125)
  const dy = Math.round((state.camera.pitch - pitch) / .002125)
  if (!dx && !dy) return
  cursor.x += dx
  cursor.y += dy
  await page.mouse.move(cursor.x, cursor.y)
}
