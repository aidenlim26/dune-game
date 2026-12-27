import assert from 'node:assert/strict'
import test from 'node:test'
import { dune, FRONT, guardDetail, THRONE } from '../src/command.ts'
import { heading } from '../src/combat/geometry.ts'
import { createMatch } from '../src/combat/index.ts'
import { InputBuffer } from '../src/play/input.ts'
import type { Input, Match } from '../src/shared.ts'

type Point = {x:number,z:number}
const neutral=new InputBuffer().consume(0)

// Observe the match at 20 Hz, while the game still integrates at 120 Hz.
// Drive every action through the same input path as the human commander.
function command(m:Match,shotAt:number) {
  const p=m.player,c=m.citadel!, t=m.time, b=c.burst
  const u:Input={...neutral}
  const gap=(a:Point)=>Math.hypot(a.x-p.x,a.z-p.z)
  const live=m.actors.slice(50,100).filter(a=>a.hp).sort((a,b)=>gap(a)-gap(b))
  const enemies=live.filter(a=>(p.z<FRONT)===(a.z<FRONT))
  const gunner=enemies.find(a=>c.guns[a.id]?.kind==='machine' && gap(a)<70)
  const goal=(gunner && gap(enemies[0])>9 ? gunner : enemies[0]) ?? THRONE
  const gun=c.guns[0]
  function aim(target:Point,height:number) {
    const dx=target.x-p.x,dz=target.z-p.z,y=1.5+dune(p.x,p.z)
    u.yaw=heading(dx,dz)
    u.sight={x:p.x,z:p.z,y,yaw:u.yaw,pitch:Math.atan2(height-y,Math.hypot(dx,dz))}
  }
  if(c.brokenAt<0) {
    if(b && b.fires-t<1.1 && b.ends>t && Math.hypot(p.x-(b.start.x+b.end.x)*.5,p.z-(b.start.z+b.end.z)*.5)<7.5) {
      u.sprint=true
      u.forward=(b.start.z+b.end.z)*.5>54 ? 1 : -1
    }
    if(c.weak && t>=shotAt && !c.rocket) {
      if(!c.launcher) u.collar=true
      else { aim(c.weak,c.weak.y); u.cut=true }
    } else if(!c.weak && c.pulse>3 && enemies.length && gap(goal)<70) {
      if(!gun) u.equip='machine'
      aim(goal,1.2+dune(goal.x,goal.z))
      u.holdCut=true
    }
    return u
  }
  if(t-c.brokenAt<.08) u.order='flank'
  const interior=live.find(a=>a.id>=80 && a.id<96 && c.guns[a.id] && Math.abs(a.x)<10)
  if(interior && p.z<3 && gap(interior)>8 && gap(goal)>4 && Math.abs(p.x)<10) {
    if(gun?.kind!=='machine') u.equip='machine'
    u.holdCut=true
    aim(interior,1.2)
    u.forward=Number(p.z>-8)
    if(p.hp<95) { u.right=1; u.forward=-1 }
  } else if(p.z>FRONT && gunner && gap(gunner)>9) {
    if(gun?.kind!=='machine') u.equip='machine'
    aim(gunner,1.16+dune(gunner.x,gunner.z))
    u.holdCut=true
    if(p.hp<95) { u.right=p.x<0?1:-1; u.forward=-1 }
  } else if(c.phase!=='hall' && (gap(goal)>9||!enemies.length)) {
    u.yaw=heading(-p.x,-36-p.z)
    u.sprint=true
    u.forward=1
    if(gun) u.collar=true
  } else if(enemies.length && guardDetail(m.actors).length) {
    const d=gap(goal)
    aim(goal,1.1)
    if((d<2 && gun?.reload) || (d<2.2 && !gun)) {
      if(gun) u.collar=true
      u.cut=p.action==='idle'
      u.holdCut=u.cut || !!p.attack
      u.forward=Number(d>1.38)
    } else {
      if(gun?.kind!=='flame') u.equip='flame'
      u.holdCut=d<11
      u.forward=d<5.5 || p.hp<95 ? -1 : Number(d>6)
      if(gun?.reload) u.right=1
    }
  } else {
    if(gun) u.collar=true
    u.yaw=heading(-p.x,THRONE.z-p.z)
    u.forward=Number(gap(THRONE)>1.8)
    u.kick=!u.forward
  }
  return u
}

test('a Legend commander can win in 3–5 minutes with five hits, support fire and a flank',t=>{
  const m=createMatch('citadel','legend',17,'guard','ridge'), c=m.citadel!
  let shotAt=1, impacts=0, ruptures=0, dives=0
  for(let i=0;i<300*20 && m.status==='playing';i++) {
    const input=command(m,shotAt)
    if(i===4) input.order='burner'
    if(c.launcher && input.cut) shotAt=m.time+2
    const shield=c.shield
    m.step(.05,input)
    for(const event of m.events) {
      if(event.type==='plate') impacts++
      if(event.type==='rupture') ruptures++
      if(event.type==='burrow' && event.source>0) dives++
    }
    assert.equal(c.shield,5-impacts-ruptures)
    assert.ok(c.shield<=shield && c.shield>=shield-1)
    assert.equal(c.brokenAt<0,c.shield>0)
    if(c.shield>0) assert.ok(m.player.z>=FRONT)
  }
  t.diagnostic(JSON.stringify({breach:c.brokenAt,end:m.time,status:m.status,dives}))
  assert.equal(impacts,4)
  assert.equal(ruptures,1)
  assert.ok(dives>0)
  assert.equal(m.status,'victory')
  assert.equal(c.resolution,'captured')
  assert.ok(m.time>=180 && m.time<=300)
  assert.ok(m.actors.slice(1,50).filter(a=>a.hp).length<25,'a Legend attack should cost the stronger part of the army')
})
