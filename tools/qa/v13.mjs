import assert from 'node:assert/strict'
import { browse } from './browse.mjs'
import { aim, enterFight } from './aim.mjs'

// A whole assault with mouse and keyboard. The development probe can only
// observe the running match. No clock overrides, teleports or HP writes.
await browse('v13', async ({page,click,press,state,screen,shot,until,journal})=>{
  await click('assault')
  await shot('deployment',true)
  await enterFight(page,'ridge')
  await until(()=>window.windscar().lockedPointer && window.windscar().time>.38)
  await shot('ridge')
  const start=await state()
  assert.equal(start.citadel.plates,4)
  assert.equal(start.citadel.shield,4)
  await press('3')
  let mouse=false, wave=0
  const keys=new Set(), saved=new Set()
  const photograph=async name=>{
    if(saved.has(name)) return
    saved.add(name)
    await shot(name)
  }
  const controls=async (held,fire)=>{
    for(const code of keys) if(!held.includes(code)){
      await page.keyboard.up(code)
      keys.delete(code)
    }
    for(const code of held) if(!keys.has(code)){
      await page.keyboard.down(code)
      keys.add(code)
    }
    if(fire!==mouse){
      if (fire) await page.mouse.down()
      else await page.mouse.up()
      mouse=fire
    }
  }
  let plates=4,lastShot=-1,last=0
  const phases=journal.phases=[]
  for(;;){
    const s=await state(), c=s.citadel, p=s.player, t=s.time
    if(s.screen!=='playing')break
    const held=[]
    let fire=false
    if(wave!==s.wave) {
      phases.push([c.phase,t,p.hp])
      wave=s.wave
      await photograph(c.phase)
    }
    if(t-last>20){
      console.log('Progress',Math.round(t),c.phase,c.shield,Math.round(p.x),Math.round(p.z),Math.round(p.hp),s.fps)
      last=t
    }
    assert.ok(t<350,'the raid did not resolve')
    const gap=a=>Math.hypot(a.x-p.x,a.z-p.z)
    const enemies=s.enemies.filter(a=>a.hp>0 && (a.z< -20)===(p.z< -20)).sort((a,b)=>gap(a)-gap(b))
    const enemy=enemies[0], b=c.burst, gun=c.guns[0]
    const [x,y,z]=s.camera.position
    async function look(a,h){
      const yaw=Math.atan2(x-a.x,z-a.z)
      const pitch=Math.atan2(h-y,Math.hypot(x-a.x,z-a.z))
      await aim(page,s,yaw,pitch)
      return Math.abs(Math.sin(yaw-s.yaw))<.005 && Math.abs(pitch-s.camera.pitch)<.005
    }
    if(c.shield<plates){
      assert.equal(c.shield,plates-1)
      plates=c.shield
      await photograph('impact-'+plates)
    }
    if(c.brokenAt<0){
      const center=b && (b.start.z+b.end.z)/2
      if(b && b.fires-t<1.15 && Math.abs(p.z-center)<7 && Math.abs(p.x-(b.start.x+b.end.x)*.5)<13){
        held.push('Shift',center>54?'w':'s')
        await aim(page,s,0,-.11)
      }else if(c.weak && !c.rocket){
        if(!c.launcher)await press('r')
        if(await look(c.weak,c.weak.y) && c.launcher && !c.reload && t-lastShot>.5){
          await controls([],false)
          await page.mouse.down()
          await page.mouse.up()
          lastShot=t
        }
      }else if(!c.weak && c.pulse>2 && enemy && gap(enemy)<72){
        if(!gun)await press('4')
        await look(enemy,1.2)
        fire=!!gun
        if(gun && gun.rounds<38)await photograph('machine')
      }else{
        if(gun)await press('r')
        await aim(page,s,0,.06)
      }
    }else if(wave<3 && (!enemy||gap(enemy)>8)){
      if(gun)await press('r')
      await aim(page,s,Math.atan2(p.x,p.z+36),-.16)
      held.push('Shift','w')
    }else if(enemy && s.enemies.some(a=>a.hp && [80,84,88,92,96,97,98,99].includes(a.id))){
      if(gun?.kind!=='flame')await press('5')
      const d=gap(enemy)
      if(d>6.6)held.push('w')
      if(d<4.5)held.push('s')
      if(gun?.reload)held.push(p.x>0?'a':'d')
      await look(enemy,1.15)
      fire=d<11 && !!gun
      if(gun?.kind==='flame' && t-gun.fired<.2)await photograph('flame')
    }else{
      if(gun)await press('r')
      const d=gap(s.sovereign)
      await aim(page,s,Math.atan2(p.x,p.z+75),-.16)
      if(d>1.7)held.push('w')
      if(d<2.24)await press('f')
    }
    await controls(held,fire)
    await until(frame=>window.windscar().screen!=='playing'||window.windscar().frames>frame+2,s.frames)
  }
  await controls([],false)
  const result=await state()
  console.log('Outcome',result.citadel.resolution,result.time,phases)
  assert.equal(result.citadel.resolution,'captured')
  assert.equal(plates,0)
  assert.ok(result.time>155 && result.time<330,'check pacing after a clean run')
  assert.deepEqual(phases.map(a=>a[0]),['tower','breach','hall'])
  await screen('victory')
  await shot('victory',true)
  await press('r')
  await screen('playing')
  await until(()=>window.windscar().time>.23)
  const fresh=(await state()).citadel
  assert.equal(fresh.spawn,'ridge')
  assert.equal(fresh.shield,4)
  assert.equal(fresh.guns[0],null)
  assert.equal(fresh.resolution,null)
  assert.equal(fresh.brokenAt,-1)
  await shot('retry')
},{width:1360,height:765})
