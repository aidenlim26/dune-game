import test from 'node:test'
import assert from 'node:assert/strict'
import { createMatch } from '../src/combat/index.ts'
import { CitadelMatch } from '../src/combat/citadel.ts'
import { weapons } from '../src/command.ts'
import { substeps } from '../src/combat/steps.ts'
import { InputBuffer } from '../src/play/input.ts'
import { STEP, type Input } from '../src/shared.ts'

const neutral=new InputBuffer().consume(0)
const sight={x:0,y:1.4,z:10,pitch:0,yaw:0}
function range() {
  const m=new CitadelMatch('veteran',()=>.35,'ridge')
  Object.assign(m.player,{x:0,z:10,yaw:0})
  for (const a of m.actors.slice(50,100)) Object.assign(a,{x:22,z:-12})
  return m
}
function shoot(m:CitadelMatch,input:Partial<Input>={}) {
  m.step(STEP,{...neutral,cut:true,sight,equip:'machine',...input})
}
test('weapon, order and trigger survive one tick each and automatic fire survives substeps',()=>{
  const keys=new InputBuffer()
  for(const key of ['Digit3','Digit4','Mouse0'])keys.down(key)
  let presses=0,held=0
  substeps(.2,keys.consume(0),(_,u)=>{
    if(u.equip==='machine'&&u.order==='burner'&&u.cut)presses++
    if(u.holdCut)held++
  })
  assert.equal(presses,1)
  assert.ok(held>1)
  assert.equal(keys.consume(0).equip,undefined)
  keys.down('Digit5')
  keys.clear()
  assert.equal(keys.consume(0).equip,undefined)
})
test('a short burst hits the nearest enemy only, never the launcher, friendly soldiers or gates',()=>{
  const m=range()
  const [first,second]=m.actors.slice(50,52)
  Object.assign(first,{x:0,z:2})
  Object.assign(second,{x:0,z:-2})
  const ally=m.actors[1]
  Object.assign(ally,{x:0,z:6})
  shoot(m)
  assert.equal(first.hp,first.maxHp-7)
  assert.equal(second.hp,second.maxHp)
  assert.equal(ally.hp,ally.maxHp)
  assert.equal(m.citadel.rocket,null)
  assert.equal(m.player.attack,null)
  assert.equal(m.citadel.shield,4)
  const closed=range(), guard=closed.actors[81]
  Object.assign(guard,{x:0,z:-35})
  shoot(closed)
  assert.equal(guard.hp,guard.maxHp)
  assert.ok(closed.citadel.tracers[0].end.z>=-21)
})
test('flame covers a short cone, misses behind the target area and can scorch a personal shield',()=>{
  const m=range(), [a,b,outside,far]=m.actors.slice(50,54)
  Object.assign(a,{x:1.3,z:2})
  Object.assign(b,{x:-1.3,z:2})
  Object.assign(outside,{x:4,z:2})
  Object.assign(far,{x:0,z:-3})
  const elite=m.actors[96]
  Object.assign(elite,{x:0,z:3})
  shoot(m)
  assert.equal(elite.hp,elite.maxHp)
  assert.ok(m.citadel.tracers[0].shield)
  shoot(m,{equip:'flame'})
  assert.ok(a.hp<a.maxHp && b.hp<b.maxHp)
  assert.equal(outside.hp,outside.maxHp)
  assert.equal(far.hp,far.maxHp)
  assert.ok(elite.hp<elite.maxHp)
  assert.ok(a.maxHp-a.hp>elite.maxHp-elite.hp)
})
test('a magazine stays empty while stowed, cools off and reloads exactly once',()=>{
  for(const kind of ['machine','flame'] as const) {
    const m=range()
    shoot(m,{equip:kind})
    const gun=m.citadel.guns[0]!
    const spec=weapons[kind]
    const fire={...neutral,holdCut:true,sight}
    for(let n=0; n<6/STEP && gun.rounds;n++)m.step(STEP,fire)
    assert.ok(gun.reload>0)
    assert.equal(gun.rounds,0)
    m.step(STEP,{...neutral,collar:true})
    assert.equal(m.citadel.launcher,true)
    m.step(STEP,{...neutral,equip:kind})
    assert.equal(m.citadel.guns[0],gun)
    assert.equal(gun.rounds,0)
    for(let n=0;n<Math.ceil(spec.reload/STEP);n++)m.step(STEP,neutral)
    assert.equal(gun.rounds,spec.capacity)
    assert.equal(gun.reload,0)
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
test('a gun cannot harm the sovereign or burst through a wall after the gate opens',()=>{
  const m=range()
  Object.assign(m.citadel,{phase:'breach',shield:0,brokenAt:0,launcher:false})
  Object.assign(m.player,{x:13,z:-12})
  const guard=m.actors[85]
  Object.assign(guard,{x:13,z:-41})
  shoot(m,{sight:{...sight,x:13,z:-12}})
  assert.equal(guard.hp,guard.maxHp)
  Object.assign(m.player,{x:0,z:-69})
  shoot(m,{equip:'flame',sight:{...sight,z:-69}})
  assert.equal(m.actors[100].hp,1)
  assert.equal(m.citadel.resolution,null)
})

test('a personal elimination of a specialist shortens the closed interval without damaging the tower',()=>{
  const m=range(), c=m.citadel
  Object.assign(c,{recovering:true,pulse:25,weak:null,shield:3})
  Object.assign(m.actors[51],{x:0,z:1,hp:1})
  shoot(m)
  assert.equal(m.actors[51].hp,0)
  assert.equal(c.shield,3)
  assert.ok(Math.abs(c.pulse-(23-STEP))<.001)
  assert.equal(c.weak,null)
  assert.equal(c.brokenAt,-1)
})
test('R stows the machine gun after the breach and the next R still performs a collar cut',()=>{
  const m=range()
  Object.assign(m.citadel,{phase:'breach',shield:0,brokenAt:0,launcher:false})
  shoot(m)
  m.step(.1,{...neutral,collar:true})
  assert.equal(m.citadel.guns[0],null)
  assert.equal(m.player.attack,null)
  m.step(STEP,{...neutral,collar:true})
  assert.equal(m.player.attack,'collar')
})
