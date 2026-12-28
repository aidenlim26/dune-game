import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Scene } from 'three'
import { createMatch } from '../src/combat/index.ts'
import { FOOTHOLD_RADIUS, guardDetail, wardens } from '../src/command.ts'
import { AssaultOrders } from '../src/play/assault-orders.ts'
import { createBastion } from '../src/play/bastion.ts'
import { assaultReport, guardOrders, holdOrders, lane, pursueHold } from '../src/ui/assault.ts'

test('the briefing survives selection, start consumes it, and even repeated draws vary the next aisle', () => {
  let seed = 43
  const orders = new AssaultOrders(()=>seed)
  let previous: number | undefined
  for (let i=0; i<36; i++) {
    const first = orders.preview('recruit')
    assert.equal(orders.preview('legend').x,first.x)
    assert.notEqual(first.x,previous)
    assert.ok(lane(first).endsWith('aisle'))
    if (i%2) seed += 11
    const m = createMatch('citadel','recruit',orders.deploy('recruit'))
    assert.deepEqual(m.citadel!.foothold,first)
    previous = first.x
  }
})

test('a detour past the point leaves a usable guard marker and a path to the throne', () => {
  const m=createMatch('citadel','legend',4,'guard','ridge'), c=m.citadel!, f=c.foothold
  Object.assign(c,{phase:'hall',brokenAt:0})
  Object.assign(f,{state:'open',remaining:21,holding:true,enemies:3,allies:1})
  Object.assign(m.player,{x:f.x,z:f.z})
  assert.ok(pursueHold(m,c))
  assert.match(holdOrders(m,c).mission,/Outnumbered/)
  f.allies++
  assert.match(holdOrders(m,c).mission,/Hold the line/)
  f.state='overtime'
  assert.match(holdOrders(m,c).mission,/Overtime/)
  f.holding=false
  m.player.z=-59
  assert.ok(!pursueHold(m,c))
  f.state='lost'
  assert.equal(guardOrders(m,c).progress,0)
  for (const id of wardens) m.actors[id].hp=0
  assert.equal(guardOrders(m,c).remaining,f.reserveIds.length)
  assert.equal(guardOrders(m,c).remaining,guardDetail(m.actors,c).length)
  f.state='secured'
  assert.equal(guardOrders(m,c).remaining,0)
  c.resolution='captured'
  assert.match(assaultReport(c),/silenced.*custody/)
})

test('world marker sits on the simulated boundary and clears on loss, finish and redeployment', () => {
  const scene=new Scene(), kit=createBastion(scene), camera=new PerspectiveCamera()
  for (const seed of [0,8,15]) {
    const m=createMatch('citadel','recruit',seed), c=m.citadel!, f=c.foothold
    const draw=()=>{
      kit.draw(m,camera,0,true)
      return scene.getObjectByName('Foothold')!
    }
    assert.equal(draw().visible,false)
    f.state='open'
    const marker=draw()
    assert.ok(marker.visible)
    assert.deepEqual([marker.position.x,marker.position.z],[f.x,f.z])
    assert.ok(marker.position.y>0 && marker.position.y<.1)
    const edge=marker.children[0] as import('three').Mesh
    edge.geometry.computeBoundingSphere()
    assert.ok(Math.abs(edge.geometry.boundingSphere!.radius-FOOTHOLD_RADIUS)<.01)
    f.state='overtime'
    assert.ok(draw().visible)
    c.resolution='fallen'
    assert.equal(draw().visible,false)
    c.resolution=null
    f.state='lost'
    assert.equal(draw().visible,false)
    f.state='secured'
    assert.equal(draw().visible,false)
  }
  kit.dispose()
  assert.equal(scene.children.length,0)
})
