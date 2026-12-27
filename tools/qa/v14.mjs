import assert from 'node:assert/strict'
import { browse } from './browse.mjs'
import { aim, enterFight } from './aim.mjs'

// Drive the same mouse and keyboard controls as the player. The local
// observation hook reads the live formation without changing the clock.
await browse('v14', async ({page,click,press,state,screen,shot,until,journal})=>{
  page.setDefaultTimeout(35000)
  async function enter(spawn) {
    await click('assault')
    if(spawn==='ridge') await shot('deployment',true)
    await enterFight(page,spawn)
    await until(()=>window.windscar().lockedPointer && window.windscar().time>.1)
    const {citadel:c}=await state()
    assert.equal(c.spawn,spawn)
    assert.equal(c.guns[0],null)
    const count=(id,k)=>c.guns.slice(id,id+50).filter(g=>g?.kind===k).length
    assert.deepEqual([count(0,'machine'),count(0,'flame'),count(50,'machine')],[5,5,15])
    assert.equal(c.shield,4)
    assert.equal(await page.locator('#weapons').count(),0)
    assert.equal(await page.textContent('#ability-name'),'Call extra shot')
  }
  async function back() {
    await press('p')
    await screen('paused')
    await click('title')
    await screen('title')
  }
  async function mark() {
    for(let n=0; n<6; n++) {
      const s=await state(), w=s.citadel.weak
      assert.ok(w,'the four-second vent must be visible')
      const [x,y,z]=s.camera.position
      const yaw=Math.atan2(x-w.x,z-w.z), pitch=Math.atan2(w.y-y,Math.hypot(w.x-x,w.z-z))
      await aim(page,s,yaw,pitch)
      await until(f=>window.windscar().frames>f,s.frames)
      if(Math.abs(Math.sin(yaw-s.yaw))<.004 && Math.abs(pitch-s.camera.pitch)<.004)break
    }
    await press('4')
    await until(()=>window.windscar().citadel.called,undefined,3000)
    const {citadel:c}=await state()
    const breaker=c.rockets.find(r=>r.called)
    assert.ok(breaker?.hit && breaker.source>0)
    assert.equal(c.guns[0],null)
  }
  await enter('ridge')
  await press('5')
  await shot('blade')
  await until(()=>window.windscar().citadel.rockets.length===2)
  await mark()
  const salvo=(await state()).citadel.rockets
  assert.equal(salvo.length,3)
  assert.equal(new Set(salvo.map(r=>r.source)).size,3)
  await until(()=>window.windscar().time>=1.53)
  await shot('parallel')
  await until(()=>window.windscar().citadel.shield===1)
  await shot('one-left')
  await until(()=>window.windscar().time>4.04)
  await mark()
  await until(()=>window.windscar().citadel.phase==='breach')
  const assisted=(await state()).citadel
  assert.equal(assisted.shield,0)
  assert.equal(assisted.rockets.length,0)
  assert.equal(assisted.burst,null)
  await shot('breach')
  await press('x')
  await until(()=>window.windscar().view==='eyes')
  await press('5')
  await page.mouse.down()
  await page.mouse.up()
  await until(()=>window.windscar().player.attack==='cut')
  await shot('knife')
  assert.equal((await state()).citadel.guns[0],null)
  await press('x')
  await back()

  await enter('west')
  await shot('mounted')
  await until(()=>window.windscar().citadel.rockets.length===2)
  const pair=(await state()).citadel.rockets
  assert.ok(pair.every(r=>!r.called && r.source>0 && r.hit))
  assert.ok(pair.some(r=>r.source<5),'one shooter rides beside the player')
  await until(()=>window.windscar().time>=1.5)
  await shot('riders')
  await until(()=>window.windscar().citadel.shield===2)
  await press('Space')
  await until(()=>window.windscar().citadel.mounts[0].landedAt>0)
  await until(()=>window.windscar().citadel.phase==='breach',undefined,90000)
  const auto=(await state()).citadel
  assert.equal(auto.shield,0)
  assert.ok(assisted.brokenAt<auto.brokenAt)
  await shot('automatic-breach')
  console.log('Seconds to breach',journal.breach={assisted:assisted.brokenAt,automatic:auto.brokenAt})
  await back()
  await enter('east')
  assert.equal((await state()).citadel.rockets.length,0)
  await shot('fresh-start')
},{width:1360,height:765})
