import assert from 'node:assert/strict'
import { browse } from './browse.mjs'
import { aim, enterFight } from './aim.mjs'

// Observe the running game. Move the real commander with the same controls
// as a player, including a dive through the doorway and a rally in the hall.
await browse('foothold', async ({page,click,press,screen,state,shot,until,journal}) => {
  page.setDefaultTimeout(65000)
  await click('easier')
  await click('assault')
  const plan = await page.textContent('#field-plan')
  await page.locator('[data-do="ridge"]').focus()
  assert.equal(await page.textContent('#field-plan'),plan)
  await shot('briefing',true)
  await enterFight(page,'ridge')
  await until(()=>window.windscar().lockedPointer && window.windscar().time>.2)
  const first = (await state()).citadel.foothold
  assert.equal(first.state,'waiting')
  assert.equal(first.remaining,60)
  assert.ok(plan.startsWith(first.x<0 ? 'West' : first.x>0 ? 'East' : 'Centre'))
  await press('2')
  await until(()=>window.windscar().citadel.foothold.state==='open')
  await shot('breach')
  const opening = await state()
  assert.ok((await page.textContent('#task-cue')).includes(first.side))
  await press('p')
  await screen('paused')
  const paused = await state()
  await shot('orders-paused',true)
  assert.deepEqual((await state()).citadel.foothold,paused.citadel.foothold)
  await click('resume')
  await until(()=>window.windscar().lockedPointer)
  await page.keyboard.down('Shift')
  await page.keyboard.down('w')
  await until(()=>window.windscar().player.z<21)
  await page.keyboard.up('w')
  await page.keyboard.up('Shift')
  await shot('approach')
  // Let the first wave reach the doorway instead of running into the
  // whole garrison. Wait on simulation progress, never wall-clock time.
  await until(()=>window.windscar().allies.some(a=>a.hp>0 && a.z < -22))
  await page.keyboard.down('Shift')
  await page.keyboard.down('w')
  await until(()=>window.windscar().player.z<8)
  await press('1')
  await until(()=>window.windscar().player.z< -3)
  await page.keyboard.down('z')
  await until(()=>window.windscar().player.z< -21)
  await page.keyboard.up('z')
  await until(()=>window.windscar().player.z< -28)
  const entered = await state()
  await aim(page,entered,Math.atan2(entered.player.x-first.x,entered.player.z-first.z),-.14)
  await until(()=>{
    const {player:p,citadel:{foothold:f}}=window.windscar()
    return f.holding && Math.hypot(p.x-f.x,p.z-f.z)<3
  })
  await page.keyboard.up('w')
  await page.keyboard.up('Shift')
  await shot('inside')
  const position = await state()
  journal.assault = {plan, opening:opening.time, entered:entered.time, inside:position.time}
  assert.equal(position.citadel.order,'rally')
  assert.match(await page.textContent('#mission'),/Hold the line|Outnumbered/)
  await press('p')
  await screen('paused')
  await click('restart')
  await until(()=>window.windscar().lockedPointer && window.windscar().time>.1)
  const next = (await state()).citadel.foothold
  assert.notEqual(next.x,first.x)
  assert.equal(next.progress,0)
  assert.equal(next.state,'waiting')
  await shot('redeploy')
}, {width:1360,height:765})
