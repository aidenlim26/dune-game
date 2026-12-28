import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { canCall, dune, FRONT, guardDetail, mounted, spawns, THRONE, type Spawn } from '../src/command.ts'
import { heading } from '../src/combat/geometry.ts'
import { createMatch } from '../src/combat/index.ts'
import { InputBuffer } from '../src/play/input.ts'
import type { Difficulty, Input, Match } from '../src/shared.ts'

const neutral=new InputBuffer().consume(0)

function call(m: Match): Input {
  const p=m.player, c=m.citadel!, w=c.weak!
  const y=dune(p.x,p.z)+(mounted(c,0) ? 4.5 : 1.5)
  const dx=w.x-p.x, dz=w.z-p.z, yaw=heading(dx,dz)
  return {...neutral,yaw,signal:true,sight:{x:p.x,z:p.z,y,yaw,pitch:Math.atan2(w.y-y,Math.hypot(dx,dz))}}
}

// Observe at 20 Hz. A frame can contain two impacts, so account for
// every event, including the final plate which emits rupture instead.
function approach(level:Difficulty, spawn:Spawn, help:boolean) {
  const m=createMatch('citadel',level,17,'guard',spawn), c=m.citadel!
  let strikes=0, ruptures=0, parallel=0
  for(let n=0;n<20*24 && m.status==='playing';n++){
    const order=help && canCall(c) && m.time%4>=1.05
    const u=order ? call(m) : {...neutral}
    m.step(.05,u)
    for(const e of m.events) {
      if(e.type==='launch'){
        assert.ok(e.source>0 && e.source<50)
        assert.equal(c.guns[e.source]?.kind,'machine')
        assert.ok(m.actors[e.source].hp>0)
      }
      if(e.type==='plate') strikes++
      if(e.type==='rupture') ruptures++
    }
    assert.equal(c.guns[0],null)
    assert.equal(c.shield,c.plates-strikes-ruptures)
    assert.equal(c.brokenAt<0,c.shield>0)
    assert.ok(c.rockets.length<=3 && new Set(c.rockets.map(r=>r.source)).size===c.rockets.length)
    if(c.shield>0) assert.ok(m.player.z>=FRONT)
    if(n===20) {
      const crew=c.rockets.filter(r=>!r.called)
      assert.equal(crew.length,2)
      const mounts=crew.map(r=>mounted(c,r.source))
      assert.ok(mounts.every(Boolean))
      assert.notEqual(mounts[0],mounts[1])
    }
    parallel=Math.max(parallel,c.rockets.length)
    const f=c.foothold
    if(!ruptures) assert.equal(f.state,'waiting')
    else {
      assert.equal(f.state,'open')
      const window=({recruit:60,veteran:52,master:46,legend:42})[level]
      assert.ok(Math.abs(f.remaining-(window-(m.time-c.brokenAt)))<1e-8)
      if(m.time-c.brokenAt>.4) break
    }
  }
  assert.equal(ruptures,1,level+' '+spawn)
  assert.equal(c.rockets.length,0)
  assert.equal(c.weak,null)
  assert.equal(c.burst,null)
  assert.equal(c.shield,0)
  assert.equal(parallel,help ? 3 : 2)
  return c.brokenAt
}

for (const level of ['recruit','veteran','master','legend'] as const) {
  test(level+' riders finish the sentry independently and a parallel mark brings the breach forward',t=>{
    for(const spawn of spawns) {
      const solo=approach(level,spawn,false), marked=approach(level,spawn,true)
      t.diagnostic(spawn+' riders only '+solo.toFixed(2)+' s, with calls '+marked.toFixed(2)+' s')
      assert.ok(solo<20 && marked<solo)
    }
  })
}

test('one call per vent, even on repeated input with a pair of breakers in flight',()=>{
  const m=createMatch('citadel','legend',11,'guard','ridge'),c=m.citadel!
  for(let i=0;i<20;i++) m.step(.05,neutral)
  for(let i=0;i<8;i++) m.step(.05,call(m))
  assert.equal(c.rockets.length,3)
  assert.equal(c.rockets.filter(r=>r.called).length,1)
  assert.equal(c.shield,5)
  for(let i=0;i<20;i++) m.step(.05,neutral)
  assert.equal(c.shield,2)
  assert.equal(c.rockets.length,0)
})

test('fallen gunners never launch, and the last survivor can still call a breaker from the ridge',()=>{
  const m=createMatch('citadel','veteran',21,'guard','ridge'),c=m.citadel!
  for(const f of m.actors.slice(1,50)) if(c.guns[f.id]?.kind==='machine') f.hp=0
  for(let i=0;i<25;i++) m.step(.05,neutral)
  assert.equal(c.rockets.length,0)
  m.step(.05,call(m))
  assert.equal(c.rockets[0].source,-1)
  for(let i=0;i<26;i++) m.step(.05,neutral)
  assert.equal(c.shield,3)
  assert.equal(c.guns[0],null)
})

// A complete seeded route exercises the transition from mounted support
// to melee without changing actors, clocks, collision or shield state.
for (const level of ['legend','recruit'] as const) {
  test('a knife commander can flank, rally and win the assault on '+level, t=>play(level,t))
}

function play(level: Difficulty, t: TestContext) {
  const secure=level==='recruit'
  const m=createMatch('citadel',level,74,'guard','ridge'),c=m.citadel!,p=m.player
  const gap=(a:{x:number,z:number})=>Math.hypot(p.x-a.x,p.z-a.z)
  let dives=0, cuts=0, wins=0
  for(let i=0;i<200*20 && m.status==='playing';i++){
    const now=m.time, burst=c.burst
    const u:Input={...neutral}
    if(!i) u.order='burner'
    if(c.brokenAt<0){
      if(canCall(c) && now%4>.7) Object.assign(u,call(m))
      if(burst && burst.fires-now<1.05 && Math.abs((burst.start.z+burst.end.z)*.5-p.z)<7) {
        u.sprint=true
        u.forward=(burst.start.z+burst.end.z)*.5>54 ? 1 : -1
      }
    }else{
      const desired=p.z<=(secure ? FRONT : -42) ? 'rally' : 'flank'
      if(c.order!==desired) u.order=desired
      const inside=c.phase==='hall'
      const near=guardDetail(m.actors,c).map(i=>m.actors[i]).sort((a,b)=>gap(a)-gap(b))[0]
      const ring=secure && inside && c.foothold.state==='open'
      const goal=ring ? c.foothold : inside ? near ?? THRONE : {x:0,z:-40}
      const d=gap(goal)
      u.yaw=heading(goal.x-p.x,goal.z-p.z)
      u.sprint=d>3
      u.forward=Number(d>(goal===THRONE ? 1.85 : 1.25))
      if(!inside) {
        // Let the flanks close, then dive under the fire at the gate.
        if(now-c.brokenAt<(secure ? 10 : 32) && p.z<21) u.forward=0
        else if(p.z< -4){
          u.burrow=p.sandCooldown<=0 && p.action==='idle'
          u.holdBurrow=true
        }
      }else if(ring) {
        u.cut=c.foothold.enemies>0 && p.action==='idle'
      }else if(goal===THRONE) u.kick=d<2.2
      else {
        u.burrow=p.sandCooldown<=0 && p.action==='idle' && d<7.4
        if(d<2.1){
          if(near.action==='attack' && near.phase==='windup' && near.phaseT>.35 && p.action!=='attack') u.guard=true
          else if(p.action==='idle' && p.stamina>18) {
            u.collar=near.action!=='guard'
            u.kick=!u.collar
          }
        }else if(d>4) {
          if(p.sandCooldown<=0){u.burrow=p.action==='idle'; u.holdBurrow=true}
          else if(p.sand) u.holdBurrow=d>6
          else if(p.action==='idle' && p.stamina>80 && now%2<.06) u.evade=true
        }
      }
    }
    m.step(.05,u)
    for(const e of m.events){
      if(e.type==='victory') wins++
      if(e.type==='burrow' && e.source>0) dives++
      if(e.type==='hit' && e.source===0 && e.attack!=='kick') cuts++
    }
    assert.equal(c.guns[0],null)
  }
  t.diagnostic(JSON.stringify({breach:c.brokenAt,end:m.time,status:m.status,dives,cuts}))
  assert.ok(dives>0 && cuts>0)
  assert.equal(m.status,'victory')
  assert.deepEqual(guardDetail(m.actors,c),[])
  assert.equal(wins,1)
  assert.equal(c.foothold.state,secure ? 'secured' : 'lost')
  assert.equal(c.resolution,m.actors[100].hp ? 'captured' : 'killed')
}
