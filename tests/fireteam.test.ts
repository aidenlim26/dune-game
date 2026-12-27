import test from 'node:test'
import assert from 'node:assert/strict'
import { createMatch } from '../src/combat/index.ts'
import { CitadelMatch } from '../src/combat/citadel.ts'
import { Fireteam } from '../src/combat/fireteam.ts'
import { weapons, wardens } from '../src/command.ts'
import { substeps } from '../src/combat/steps.ts'
import { InputBuffer } from '../src/play/input.ts'
import { STEP } from '../src/shared.ts'

const neutral=new InputBuffer().consume(0)
// A stationary firing line exercises AI acquisition and the real projectile
// path without giving any of the targets attack or movement inputs.
function range(id=2) {
  const m=new CitadelMatch('veteran',()=>.5,'ridge')
  const c=m.citadel
  for(const w of c.mounts) w.landedAt=0
  const shooter=m.actors[id]
  Object.assign(shooter,{x:0,z:10,yaw:0})
  for(const a of m.actors.slice(50,100)) Object.assign(a,{x:100,z:-12})
  const team=new Fireteam(c,m.actors,e=>m.events.push(e),()=>.5)
  let time=0
  function burst() {
    for(let i=0;i<2/STEP;i++){
      time+=STEP
      team.update(STEP,time)
      team.cover(STEP,time,shooter)
      if(c.tracers.length) break
    }
  }
  return {m,c,shooter,burst,team}
}

test('the commander counts among 40 blades with five of each specialist against 15 defending gunners',()=>{
  for (const spawn of ['west','ridge','east'] as const) {
    const {guns}=createMatch('citadel','veteran',123,'guard',spawn).citadel!
    function count(start:number) {
      const team=guns.slice(start,start+50)
      return [team.filter(g=>!g).length,...['machine','flame'].map(k=>team.filter(g=>g?.kind===k).length)]
    }
    assert.equal(guns[0],null)
    assert.ok(wardens.every(id=>!guns[id]))
    assert.deepEqual(count(0),[40,5,5])
    assert.deepEqual(count(50),[25,15,10])
  }
})

test('one signal, squad order and cut survive a single tick without changing gear',()=>{
  const keys=new InputBuffer()
  assert.equal(keys.down('Digit5'),false)
  for(const key of ['Digit3','Digit4','Mouse0'])keys.down(key)
  let presses=0,held=0
  substeps(.2,keys.consume(0),(_,u)=>{
    if(u.signal && u.order==='burner' && u.cut)presses++
    if(u.holdCut)held++
  })
  assert.equal(presses,1)
  assert.ok(held>1)
  assert.ok(!keys.consume(0).signal)
  keys.up('Digit4')
  keys.down('Digit4')
  keys.clear()
  assert.ok(!keys.consume(0).signal)
})
test('allied gunfire stops at the first enemy, respects the sealed hall and spares riders',()=>{
  const {m,c,burst}=range(), [first,second]=m.actors.slice(50,52)
  Object.assign(first,{x:0,z:2})
  Object.assign(second,{x:0,z:-2})
  const ally=m.actors[1]
  Object.assign(ally,{x:0,z:6})
  burst()
  assert.equal(c.tracers[0].source,2)
  assert.equal(first.hp,first.maxHp-3)
  assert.equal(second.hp,second.maxHp)
  assert.equal(ally.hp,ally.maxHp)
  assert.equal(c.shield,4)
  const closed=range(),guard=closed.m.actors[81]
  Object.assign(guard,{x:0,z:-21})
  closed.burst()
  assert.equal(guard.hp,guard.maxHp)
  assert.equal(closed.c.tracers.length,0)
})

test('allied flame spreads across a short cone and penetrates fields that stop bullets',()=>{
  for (const id of [2,8]) {
    const {m,c,burst}=range(id), [a,b,outside,far]=m.actors.slice(50,54)
    Object.assign(a,{x:1.3,z:2})
    Object.assign(b,{x:-1.3,z:2})
    Object.assign(outside,{x:4,z:2})
    Object.assign(far,{x:0,z:-3})
    const elite=m.actors[96]
    Object.assign(elite,{x:0,z:3})
    burst()
    assert.ok(c.tracers[0].shield)
    assert.equal(a.hp<a.maxHp && b.hp<b.maxHp,id===8)
    assert.equal(outside.hp,outside.maxHp)
    assert.equal(far.hp,far.maxHp)
    assert.equal(elite.hp<elite.maxHp,id===8)
    if(id===8) assert.ok(a.maxHp-a.hp>elite.maxHp-elite.hp)
  }
})

test('specialists empty a magazine and reload automatically while the commander keeps a knife',()=>{
  for (const id of [2,8]) {
    const {m,c,burst,team}=range(id)
    Object.assign(m.actors[50],{x:0,z:4})
    const gun=c.guns[id]!, spec=weapons[gun.kind]
    gun.rounds=1
    burst()
    assert.equal(gun.rounds,0)
    team.update(spec.reload-.1,5)
    assert.equal(gun.rounds,0)
    team.update(.11,5.11)
    assert.equal(gun.rounds,spec.capacity)
    assert.equal(gun.reload,0)
    assert.equal(c.guns[0],null)
  }
})

test('both armies bring both weapons, discharge them and take casualties before the breach',()=>{
  const m=createMatch('citadel','legend',17,'guard','ridge')
  const fired=new Set<string>()
  for(let n=0;n<40/STEP;n++){
    const b=m.citadel!.burst
    const evade=b && b.fires-m.time<1
    m.step(STEP,{...neutral,order:n===0?'burner':undefined,
      forward:evade ? (b.start.z>55 ? 1 : -1) : 0,sprint:!!evade})
    for(const e of m.events)if(e.source>0 && (e.type==='machine'||e.type==='jet'))fired.add([e.source<50,e.type].join('/'))
  }
  assert.equal(fired.size,4,[...fired].join(', '))
  assert.ok(m.actors.slice(1,50).some(a=>!a.hp))
  assert.ok(m.actors.slice(50,80).some(a=>!a.hp))
  assert.ok(m.actors.slice(60,80).some(a=>a.hp),'the opening assault cannot erase both wings')
})
test('the commander has only melee attacks on foot, including while the sentry is active',()=>{
  for(const breached of [false,true]) for (const key of ['Mouse0','KeyR']) {
    const m=new CitadelMatch('veteran',()=>.4,'ridge'), c=m.citadel
    if(breached) Object.assign(c,{phase:'breach',shield:0,brokenAt:0,weak:null})
    const keys=new InputBuffer()
    keys.down('Digit5')
    keys.down(key)
    m.step(STEP,keys.consume(0))
    assert.equal(c.guns[0],null)
    assert.equal(m.player.attack,key==='Mouse0' ? 'cut' : 'collar')
    assert.equal(c.rockets.length,0)
    assert.ok(!c.tracers.some(t=>!t.source))
  }
})

test('the sovereign is never a target of automated fire',()=>{
  const {m,c,burst,shooter}=range(8)
  Object.assign(c,{phase:'hall',shield:0,brokenAt:0,weak:null})
  Object.assign(shooter,{x:0,z:-69})
  Object.assign(m.actors[81],{x:0,z:-76})
  burst()
  assert.ok(c.tracers.length)
  assert.equal(m.actors[100].hp,1)
  assert.equal(c.resolution,null)
})

test('defenders hold a blocked lane, then resume fire once the front rank moves',()=>{
  for (const id of [50,54]) {
    const {m,c,shooter,team}=range(id)
    for(const f of m.actors.slice(1,50)) Object.assign(f,{x:100,z:100})
    Object.assign(shooter,{x:0,z:10,yaw:0})
    Object.assign(m.player,{x:0,z:1})
    const guard=m.actors[53], gun=c.guns[id]!
    Object.assign(guard,{x:0,z:5})
    for(let n=0;n<2/STEP;n++) team.cover(STEP,STEP*n,shooter)
    assert.equal(gun.rounds,weapons[gun.kind].capacity,'a guard is in the line of fire')
    assert.equal(m.player.hp,m.player.maxHp)
    guard.x=5
    for(let n=0;n<2/STEP;n++) team.cover(STEP,2+STEP*n,shooter)
    assert.ok(gun.rounds<weapons[gun.kind].capacity)
    assert.ok(m.player.hp<m.player.maxHp)
    assert.equal(guard.hp,guard.maxHp)
  }
})
