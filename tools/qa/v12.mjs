import assert from 'node:assert/strict'
import { browse } from './browse.mjs'
import { aim, enterFight } from './aim.mjs'

await browse('v12', async ({page, click, press, state, screen, shot, until, journal}) => {
  const enter = async spawn => {
    await click('assault')
    if (spawn === 'west') await shot('approach',true)
    await enterFight(page,spawn)
    await until(() => window.windscar().lockedPointer && window.windscar().time > .25)
    const s = await state()
    assert.equal(await page.textContent('#mission'),'Destroy the sentry')
    assert.equal(await page.textContent('#ability-name'),'Shield breaker')
    assert.equal(s.citadel.spawn, spawn)
    assert.equal(s.allies.length,49)
    assert.equal(s.enemies.length,50)
    assert.equal(s.sovereign.hp,1)
    assert.ok(s.enemies.every(a=>a.kind==='guard'))
    assert.equal(s.enemies.filter(a=>a.z< -28).length,20)
    assert.equal(s.citadel.brokenAt,-1)
    assert.equal(s.citadel.burner,null)
  }
  const back = async () => {
    await press('p')
    await screen('paused')
    await click('title')
    await screen('title')
  }
  await click('easier')
  await enter('west')
  const next = f => until(v => window.windscar().frames>v,f)
  const shoot = async () => {
    await page.mouse.down()
    await page.mouse.up()
    await until(() => !!window.windscar().citadel.rocket)
  }
  await shot('ride')
  const initial = await state()
  await shoot()
  assert.equal((await state()).citadel.rocket.hit,null)
  await page.keyboard.down('s')
  await page.keyboard.down('a')
  await until(() => window.windscar().citadel.mounts[0].speed < -5)
  await page.keyboard.up('a')
  await page.keyboard.up('s')
  const later = await state()
  assert.ok(later.citadel.mounts[0].yaw-initial.citadel.mounts[0].yaw>.4)
  assert.equal(initial.yaw,later.yaw)
  await press('2')
  await until(() => window.windscar().citadel.order==='flank')
  await press('3')
  await until(() => window.windscar().citadel.burner?.ids.length===5)
  await press('x')
  await until(() => window.windscar().view==='eyes')
  await shot('eyes')
  await until(() => !!window.windscar().citadel.impact)
  await shot('shield')
  await press('x')
  await until(() => window.windscar().time>3.56)
  await shot('sweep')
  await press('Space')
  await until(() => window.windscar().citadel.mounts[0].landedAt>0)
  await press('1')
  await until(() => window.windscar().citadel.order==='rally')
  await until(() => window.windscar().citadel.brokenAt>0,undefined,45000)
  await shot('breach')
  assert.equal((await state()).citadel.burner?.state,'fired')
  await back()
  await enter('east')
  await shot('east')
  await back()
  await enter('ridge')
  await shot('ridge')
  await press('r')
  await until(() => !window.windscar().citadel.launcher)
  await press('r')
  await until(() => window.windscar().citadel.launcher)
  await until(() => window.windscar().time > 1.3)
  for (let i=0;i<4;i++) {
    const s = await state()
    const [x,y,z] = s.camera.position, weak = s.citadel.weak
    await aim(page,s,Math.atan2(x-weak.x,z-weak.z),Math.atan2(weak.y-y,Math.hypot(x-weak.x,z-weak.z)))
    await next(s.frames)
  }
  await shoot()
  assert.equal((await state()).citadel.rocket.hit,'guns')
  await shot('fired')
  await until(() => window.windscar().citadel.brokenAt>0)
  await shot('shattered')
  await page.keyboard.down('w')
  await page.keyboard.down('Shift')
  await until(() => window.windscar().waveTime>.76)
  const frames = journal.phases = ['tower','breach']
  let walking = true
  let diving = false
  for (;;) {
    const s = await state(), p = s.player
    if (s.screen!=='playing') break
    assert.ok(s.time<47,'timed out on approach to the ruler')
    if (s.citadel.phase!==frames.at(-1)) {
      frames.push(s.citadel.phase)
      await shot(s.citadel.phase)
    }
    if (p.z<25 && !journal.approach) { journal.approach = s.time; await shot('run') }
    if (p.z<-4 && !journal.melee) { journal.melee = s.time; await shot('gate') }
    if (p.z<-42 && !journal.guard) { journal.guard = s.time; await shot('guard') }
    if (p.z<-65 && !journal.court) { journal.court = s.time; await shot('throne') }
    const d = Math.hypot(p.x,p.z+75)
    const dive = ((p.z<11 && p.z>2) || (p.z<-27 && p.z>-42)) && p.cooldown===0
    if (!diving && dive) {
      await page.keyboard.down('z')
      diving = true
    } else if (diving && (!p.sand || p.cooldown<6.68) && !dive) {
      await page.keyboard.up('z')
      diving = false
    }
    if (walking && d < 2.1) {
      walking = false
      await page.keyboard.up('w')
      await page.keyboard.up('Shift')
    }
    if (d < 2.25) await press('f')
    else if (!walking) { walking = true; await page.keyboard.down('w') }
    await aim(page,s,Math.atan2(p.x,p.z+(p.z>-20 ? 25 : 75)), -.211)
    await next(s.frames)
  }
  await page.keyboard.up('w')
  await page.keyboard.up('z')
  await page.keyboard.up('Shift')
  const result = await state()
  assert.equal(result.citadel.resolution,'captured')
  await screen('victory')
  await shot('victory',true)
  assert.deepEqual(frames,['tower','breach','hall'])
  await press('r')
  await screen('playing')
  await until(() => window.windscar().time>.22)
  const again = await state()
  assert.equal(again.citadel.spawn,'ridge')
  assert.equal(again.citadel.phase,'tower')
  assert.equal(again.citadel.resolution,null)
  await back()
  await shot('returned',true)
})
