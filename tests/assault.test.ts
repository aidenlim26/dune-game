import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { dune, FRONT, GATE, HALL, RADIUS, spawns, THRONE, WIDTH } from '../src/command.ts'
import { BASIN } from '../src/combat/basin.ts'
import { createMatch } from '../src/combat/index.ts'
import { substeps } from '../src/combat/steps.ts'
import { saddle, clearArm } from '../src/play/approach.ts'
import { CameraRig } from '../src/play/camera.ts'
import { defaultSettings } from '../src/play/preferences.ts'
import { InputBuffer } from '../src/play/input.ts'
import { STEP } from '../src/shared.ts'

test('a command and slash survive the same input frame exactly once', () => {
  const controls = new InputBuffer()
  for (const code of ['Digit2','Mouse0','KeyW']) controls.down(code)
  const edges: string[] = []
  substeps(.1,controls.consume(0),(_,input) => {
    if (input.order) edges.push(input.order)
    if (input.cut) edges.push('cut')
    assert.equal(input.forward,1)
  })
  assert.deepEqual(edges,['flank','cut'])
  controls.down('Digit2')
  assert.equal(controls.consume(0).order,undefined)
  controls.down('Digit3')
  controls.clear()
  assert.equal(controls.consume(0).order,undefined)
})

test('assault covers ten basin areas with each deployment facing a visible tower', () => {
  assert.ok(Math.abs(RADIUS**2 / BASIN**2 - 10) < 1e-10)
  for (const spawn of spawns) {
    const m = createMatch('citadel','veteran',62,'guard',spawn)
    const c = m.citadel!
    assert.equal(saddle(c.mounts[0],0),spawn==='ridge'?0:1)
    const rig = new CameraRig({...defaultSettings})
    rig.reset(m.player)
    rig.update(STEP,m)
    const weak = c.weak!
    const target = new Vector3(weak.x,weak.y,weak.z).project(rig.camera)
    assert.ok(Math.abs(target.x)<.28 && target.y>0 && target.y<.88 && target.z<1)
    const {x,y,z} = rig.camera.position
    assert.ok(y>dune(x,z))
  }
})

test('the camera can go through the breach but never through a jamb, rear wall or closed gate', () => {
  assert.ok(clearArm(0, FRONT+.45,0,-2,true)<.2)
  assert.equal(clearArm(0, FRONT+.45,0,-2,false),1)
  assert.ok(clearArm(GATE-.5, FRONT-.5,2,0,false)<.2)
  assert.ok(clearArm(GATE-.6, FRONT+.5,2,-2,false)<.2)
  assert.ok(clearArm(-HALL+.5,-46,-2,0,false)<.2)
  assert.ok(clearArm(WIDTH+.5,-46,-2,0,false)<.2)
  assert.ok(clearArm(0,-83.5,0,-2,false)<.2)
})

test('the foot route is clear of heavy mounts and escorts hold a second line by the throne', () => {
  const m = createMatch('citadel','veteran',6,'guard','ridge')
  const input = new InputBuffer().consume(0)
  for (let i=0;i<8/STEP;i++) {
    m.step(STEP,input)
    for (const w of m.citadel!.mounts.slice(1)) {
      if (w.landedAt<0 && w.z<74) assert.ok(Math.abs(w.x)>6,'mounted flank must leave the foot corridor open')
    }
  }
  assert.ok(m.actors.slice(80,100).filter(a=>Math.hypot(a.z-THRONE.z,a.x)<10).length>=4)
})

test('a seed selects the exposed face of the sentry and tactical orders steer other mounts', () => {
  const start = (seed: number) => createMatch('citadel','veteran',seed,'guard','ridge')
  const a = start(55), b = start(55)
  assert.deepEqual(a.citadel!.weak,b.citadel!.weak)
  const positions = new Set(Array.from({length:16}, (_,i) => start(i).citadel!.weak!.x))
  assert.ok(positions.size>=3, 'different seeds should expose different faces of the tower')
  const input = new InputBuffer().consume(0)
  for (let i=0;i<2/STEP;i++) {
    a.step(STEP,i===0 ? {...input,order:'flank'} : input)
    b.step(STEP,input)
  }
  assert.ok(Math.abs(a.citadel!.mounts[1].z-b.citadel!.mounts[1].z)>1)
})

test('a guard can read a charge before the player enters blade range, but a sidestep can evade it', () => {
  function charge(sidestep: boolean) {
    const m = createMatch('citadel','veteran',51,'guard','ridge')
    Object.assign(m.citadel!,{brokenAt:0, launcher:false, phase:'hall'})
    Object.assign(m.player,{x:-1.04,z:-58})
    const input = new InputBuffer().consume(0)
    let gap = 0, hit = false, step = false, slipped = false
    for (let i=0; i<1.7/STEP; ++i) {
      m.step(STEP,{...input,forward:step ? 0 : 1, right:step ? 1 : 0, sprint:true,slip:step && !slipped})
      if (step) slipped=true
      for (const e of m.events) {
        if (e.source<96 || e.source>=100) continue
        if (e.type==='windup' && !gap) {
          gap = Math.hypot(m.player.x-e.x,m.player.z-e.z)
          step = sidestep
        }
        if (e.type==='hit' && e.target===0) hit = true
      }
    }
    assert.ok(gap>3,'an intercept must start outside normal striking range')
    return hit
  }
  assert.equal(charge(false),true)
  assert.equal(charge(true),false)
})
