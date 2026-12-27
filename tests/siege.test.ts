import assert from 'node:assert/strict'
import test from 'node:test'
import { BREAKER_RADIUS, THRONE, mounted, canCall } from '../src/command.ts'
import { aimed, CitadelMatch } from '../src/combat/citadel.ts'
import { heading } from '../src/combat/geometry.ts'
import { InputBuffer } from '../src/play/input.ts'
import { STEP, type Difficulty, type Input } from '../src/shared.ts'

const idle = new InputBuffer().consume(0)
function create(level: Difficulty='veteran') {
  return new CitadelMatch(level, () => .4, 'ridge')
}
function run(m: CitadelMatch, seconds: number, partial: Partial<Input>={}) {
  const input = {...idle,...partial}
  for (let n=0;n<Math.round(seconds/STEP);n++) m.step(STEP,input)
}
function aim(m: CitadelMatch) {
  const {x,z}=m.player
  const y=1.6, w=m.citadel.weak!
  return {x,y,z,yaw:heading(w.x-x,w.z-z),pitch:Math.atan2(w.y-y,Math.hypot(w.x-x,w.z-z))}
}
test('the illuminated opening has half the original radius and no invisible aim padding',()=>{
  assert.equal(BREAKER_RADIUS,1.8)
  const ray={x:0,y:1,z:0,yaw:0,pitch:0}
  assert.ok(aimed(ray,{x:1.79,y:1,z:-100}))
  assert.ok(!aimed(ray,{x:1.81,y:1,z:-100}))
  assert.ok(!aimed(ray,{x:0,y:1,z:10}))
})
test('one call spends the current mark but leaves the sentry fighting on every difficulty',()=>{
  for (const [level,hits] of [['recruit',3],['veteran',4],['master',5],['legend',5]] as const) {
    const m=create(level), c=m.citadel
    // Isolate calls from the independently tested mounted batteries.
    for (const w of c.mounts) w.landedAt=0
    m.step(STEP,{...idle,signal:true,sight:aim(m)})
    run(m,1.2)
    assert.equal(c.phase,'tower',level)
    assert.equal(c.shield,hits-1)
    assert.equal(canCall(c),false)
    assert.equal(c.brokenAt,-1)
    run(m,1.1)
    assert.ok(c.burst)
    m.step(STEP,{...idle,signal:true,sight:{x:0,y:1,z:0,yaw:0,pitch:0}})
    run(m,1)
    assert.equal(c.shield,hits-1)
  }
})
test('the sovereign cannot be captured by sprinting around a living honour guard',()=>{
  const m=create()
  Object.assign(m.citadel,{phase:'hall',brokenAt:0})
  Object.assign(m.player,{x:0,z:THRONE.z+1.52})
  m.step(STEP,{...idle,kick:true})
  assert.equal(m.citadel.resolution,null)
  assert.equal(m.status,'playing')
  run(m,.8,{cut:true})
  assert.equal(m.actors[100].hp,1)
})
test('the reserve squads move independently before committing to the fighting',()=>{
  const m=create()
  run(m,12)
  assert.ok(m.citadel.mounts.filter(x=>x.landedAt<0).length>=3)
  assert.ok(m.actors.slice(5,50).some(f=>!mounted(m.citadel,f.id)))
})

test('each sentry opens every four seconds after a hit, a miss and an ignored vent',()=>{
  for (const level of ['recruit','veteran','master','legend'] as const) {
    const m=create(level), c=m.citadel
    // Isolate calls from the independently tested mounted batteries.
    for (const w of c.mounts) w.landedAt=0
    const openings=[0], original=c.plates
    let last=c.weak, wasOpen=true
    for (let n=0;n<12/STEP;n++) {
      const shot=n===0 || n===Math.round(4.2/STEP)
      if (shot) assert.ok(c.weak,level+' should expose the sentry at '+m.time)
      const sight=shot ? aim(m) : undefined
      if (sight && n) sight.yaw+=1
      m.step(STEP,{...idle,signal:shot,sight})
      if (c.weak && !wasOpen) {
        assert.notDeepEqual(c.weak,last)
        last=c.weak
        openings.push(Math.round(m.time/STEP)*STEP)
      }
      wasOpen=!!c.weak
    }
    assert.deepEqual(openings,[0,4,8,12],level)
    assert.equal(c.shield,original-1)
  }
})

test('a last-instant launch scores once on arrival without delaying the next opening',()=>{
  const m=create('master'), c=m.citadel
  for (const w of c.mounts) w.landedAt=0
  run(m,c.pulse-2*STEP)
  m.step(STEP,{...idle,signal:true,sight:aim(m)})
  run(m,.22)
  assert.ok(c.rockets[0].hit)
  assert.equal(c.weak,null)
  assert.equal(c.shield,5)
  run(m,.8)
  assert.equal(c.shield,4)
  assert.equal(c.weak,null)
  run(m,4-m.time)
  assert.equal(m.events.filter(e=>e.type==='vent').length,1)
  assert.ok(c.weak)
  assert.equal(c.shield,4)
})
test('stillsuit recovery requires time out of fire and cannot restore a fallen commander',()=>{
  const m=create(),c=m.citadel
  m.player.hp=100
  c.woundedAt=0
  run(m,2)
  assert.equal(m.player.hp,100)
  c.woundedAt=-10
  run(m,.4)
  assert.ok(m.player.hp>100)
  m.player.die()
  run(m,1)
  assert.equal(m.status,'defeat')
  assert.equal(m.player.hp,0)
})

test('giving a mark during a knife cut neither interrupts it nor drops the squad order',()=>{
  const m=create()
  m.step(STEP,{...idle,cut:true})
  m.step(STEP,{...idle,signal:true,sight:aim(m)})
  assert.equal(m.player.attack,'cut')
  assert.ok(m.citadel.called)
  assert.equal(m.citadel.rockets.length,1)
  assert.equal(m.citadel.rockets[0].hit,true)
  assert.ok(m.citadel.rockets[0].source>0)
})
