import assert from 'node:assert/strict'
import test from 'node:test'
import { FOOTHOLD_RADIUS, guardDetail, outnumbered, THRONE, wardens } from '../src/command.ts'
import { CitadelMatch } from '../src/combat/citadel.ts'
import { fightForFoothold, foothold } from '../src/combat/foothold.ts'
import { assaultPlan, createMatch } from '../src/combat/index.ts'
import { InputBuffer } from '../src/play/input.ts'
import { STEP, type Difficulty } from '../src/shared.ts'

const idle = new InputBuffer().consume(0)

function breach(level: Difficulty = 'legend') {
  const m = new CitadelMatch(level, () => .4, 'ridge')
  const c = m.citadel, f = c.foothold
  Object.assign(c, { phase: 'breach', brokenAt: 0, shield: 0, weak: null })
  const enter = (id: number) => Object.assign(m.actors[id], { x: f.x, z: f.z })
  const tick = (dt = STEP) => fightForFoothold(f, m.actors.slice(0,100), m.player, dt)
  return { m, c, f, enter, tick }
}

test('replays choose every lane and wing independently of spawn and tower decisions', () => {
  const plans = new Set<string>()
  for (let seed=1; seed<=50; seed++) {
    const c = createMatch('citadel','master',seed,'guard','east').citadel!
    const replay = createMatch('citadel','master',seed,'guard','west').citadel!
    assert.deepEqual(c.foothold, replay.foothold)
    assert.deepEqual(c.foothold, foothold('master', assaultPlan(seed)))
    const f = c.foothold
    assert.ok([-8,0,8].includes(f.x) && f.z === -36)
    assert.ok(f.reserveIds.every(id => !c.guns[id] && !wardens.some(w => id === w)))
    plans.add(f.x + f.side)
  }
  assert.equal(plans.size, 6)
})

test('Recruit has a longer opening, shorter solo hold and fewer reserve swords', () => {
  let previous = { remaining: Infinity, progress: Infinity }
  for (const level of ['recruit','veteran','master','legend'] as const) {
    const {f, enter, tick} = breach(level)
    enter(0)
    tick(1)
    assert.ok(f.remaining < previous.remaining && f.progress < previous.progress)
    assert.equal(f.reserveIds.length, level === 'recruit' ? 1 : level === 'veteran' ? 2 : 3)
    previous = { remaining: f.remaining, progress: f.progress }
  }
})

test('the commander must stand alive in the ring, allies accelerate and swords contest', () => {
  const {m, f, enter, tick} = breach()
  enter(1)
  tick()
  assert.equal(f.progress, 0)
  enter(0)
  m.actors[1].die()
  tick()
  const solo = f.progress
  assert.ok(solo > 0)
  enter(2)
  tick()
  const supported = f.progress - solo
  assert.ok(supported > solo)
  enter(83)
  tick()
  const contested = f.progress - solo - supported
  assert.ok(contested > 0 && contested < solo)
  enter(91)
  enter(95)
  const saved = f.progress
  tick()
  assert.ok(outnumbered(f))
  assert.equal(f.progress, saved)
  m.player.burrow(0, 4)
  m.player.elapsed = .2
  m.actors[91].die()
  m.actors[95].die()
  tick()
  assert.equal(f.holding, false)
  assert.equal(f.progress, saved)
  m.player.die()
  tick()
  assert.equal(f.progress, saved)
})

test('a solo last step on the boundary beats the clock, one centimetre beyond it loses', () => {
  for (const offset of [0,.01]) {
    const {f,enter,tick} = breach()
    enter(0).x += FOOTHOLD_RADIUS + offset
    f.progress = 1 - STEP / 8
    f.remaining = STEP
    tick()
    assert.equal(f.state,offset ? 'lost' : 'secured')
    assert.equal(f.remaining,0)
  }
})

test('active overtime has one bounded window, even under a permanent contest', () => {
  for (const exit of ['leave','stay','clutch'] as const) {
    const {m, f, enter, tick} = breach()
    f.remaining = STEP
    enter(0)
    enter(83)
    enter(91)
    tick()
    assert.equal(f.state, 'overtime')
    assert.equal(f.remaining, 7)
    if (exit === 'leave') m.player.x += 6
    if (exit === 'clutch') {
      m.actors[83].die()
      m.actors[91].die()
      f.progress = .75
    }
    for (let i=0; i<7/STEP; i++) tick()
    assert.equal(f.state, exit === 'clutch' ? 'secured' : 'lost')
    const end = { ...f }
    enter(0)
    tick()
    assert.deepEqual(f, end)
  }
})

test('securing the ring removes living reserves, silences hall guns and restores stamina once', () => {
  const {m, f, c, enter} = breach()
  for (const a of m.actors.slice(1,100)) if (![81,83,91,95].includes(a.id)) a.die()
  enter(0)
  f.progress = .9999
  m.player.stamina = 30
  m.step(STEP,idle)
  assert.equal(f.state,'secured')
  assert.equal(f.progress,1)
  assert.equal(m.player.stamina,m.player.maxStamina)
  assert.deepEqual(guardDetail(m.actors,c),[])
  assert.ok(f.reserveIds.every(id => m.actors[id].hp > 0))
  m.player.stamina = 30
  for (let i=0; i<2/STEP; i++) {
    m.step(STEP,idle)
    assert.ok(!c.tracers.some(t=>t.source>=80))
  }
  assert.ok(m.player.stamina < m.player.maxStamina)
  assert.equal(c.guns[81]!.raised,false)
})

test('bypassing a live reserve blocks capture until it falls, including on expiry', () => {
  const {m,c,f} = breach()
  for (const a of m.actors.slice(1,100)) if (a.id!==83) a.die()
  Object.assign(m.player,{x:0,z:THRONE.z+2,yaw:0})
  f.remaining = STEP*2
  m.step(STEP,{...idle,kick:true})
  assert.deepEqual(guardDetail(m.actors,c),[83])
  assert.equal(m.status,'playing')
  m.step(STEP,{...idle,kick:true})
  assert.equal(f.state,'lost')
  assert.equal(m.status,'playing')
  assert.deepEqual(guardDetail(m.actors,c),[83])
  m.actors[83].die()
  m.step(STEP,{...idle,kick:true})
  assert.equal(c.resolution,'captured')
  assert.equal(m.status,'victory')
  assert.equal(m.events.filter(e => e.type === 'victory').length,1)
  m.step(.25,idle)
  assert.deepEqual(m.events,[])
})

test('a fatal contact cannot win a final tick, clocks freeze on defeat and a new assault resets', () => {
  const {m,f,enter} = breach()
  enter(0)
  f.progress = .9999
  m.player.die()
  m.step(STEP,idle)
  assert.equal(m.status,'defeat')
  assert.equal(f.progress,.9999)
  const final = {...f}
  m.step(.25,idle)
  assert.deepEqual(f,final)
  assert.deepEqual(m.events,[])
  const fresh = new CitadelMatch('legend',()=>.4,'ridge')
  assert.equal(fresh.citadel.foothold.state,'waiting')
  assert.equal(fresh.citadel.foothold.progress,0)
  assert.equal(fresh.citadel.foothold.remaining,42)
})

test('mounted and landing riders cannot hold, and equal fixed steps replay across frame sizes', () => {
  const frame = breach(), fine = breach()
  for (const game of [frame,fine]) {
    game.enter(0)
    game.enter(5)
    game.m.citadel.mounts[1].landedAt = .001
    for (const a of game.m.actors.slice(50,100)) a.die()
  }
  frame.m.step(.05,idle)
  for (let i=0; i<6; i++) fine.m.step(STEP,idle)
  assert.deepEqual(frame.f,fine.f)
  assert.ok(frame.f.progress>0)
  assert.equal(frame.f.allies,0)
  assert.equal(frame.m.actors[5].z,-36)
  const m = new CitadelMatch('recruit',()=>.4,'west')
  Object.assign(m.citadel,{phase:'breach',brokenAt:0,shield:0,weak:null})
  Object.assign(m.citadel.mounts[0],{x:0,z:-36,landedAt:-1})
  m.step(STEP,idle)
  assert.equal(m.citadel.foothold.holding,false)
})

test('reserve swords stage on the announced wing, counter and then retreat to the throne on loss', () => {
  for (const plan of [0,.5]) {
    const m = new CitadelMatch('legend',()=>.4,'ridge',plan), c = m.citadel, f = c.foothold
    Object.assign(c,{phase:'breach',brokenAt:0,shield:0,weak:null})
    for (const a of m.actors.slice(1,100)) if (a.id!==83) a.die()
    const sword = m.actors[83]
    for (let i=0; i<24; i++) m.step(.25,idle)
    assert.equal(f.side,plan ? 'east' : 'west')
    assert.ok((plan ? sword.x : -sword.x) > 10)
    for (let i=0; i<40; i++) m.step(.25,idle)
    assert.equal(f.enemies,1)
    f.remaining = STEP
    m.step(STEP,idle)
    assert.equal(f.state,'lost')
    for (let i=0; i<52; i++) m.step(.25,idle)
    assert.ok(Math.hypot(sword.x,sword.z-THRONE.z)<14)
    assert.deepEqual(guardDetail(m.actors,c),[83])
  }
})

test('rally sends the first file into the ring before the commander, flank pushes past it', () => {
  for (const order of ['rally','flank'] as const) {
    const {m,f} = breach()
    for (const a of m.actors.slice(2,100)) a.die()
    Object.assign(m.actors[1],{x:0,z:-30})
    for (let i=0; i<28; i++) m.step(.25,{...idle,order})
    assert.equal(f.allies,order === 'rally' ? 1 : 0)
    assert.equal(f.progress,0)
  }
})

test('a bypass draws the rear pair into the aisle while a secured ring or Recruit keeps them on the steps', () => {
  function intercept(level: Difficulty, state: 'open' | 'secured' | 'lost', distance: number) {
    const { m, f } = breach(level)
    for (const a of m.actors.slice(1,96)) a.die()
    Object.assign(m.player,{x:0,z:THRONE.z+distance})
    f.state = state
    for (let i=0; i<4; i++) m.step(.25,idle)
    assert.equal(m.player.hp,m.player.maxHp)
    for (let i=0; i<8; i++) m.step(.25,idle)
    return m.actors.slice(96,100).map(a => Math.hypot(a.x,a.z-THRONE.z))
  }
  for (const level of ['master','legend'] as const) {
    for (const state of ['open','lost'] as const) {
      const [left,west,east,right] = intercept(level,state,14)
      assert.ok(west>8 && east>8)
      assert.ok(left>west && right>east)
    }
  }
  for (const distances of [intercept('legend','secured',14), intercept('legend','lost',22),
    intercept('recruit','lost',14), intercept('veteran','lost',14)]) {
    assert.ok(distances[1]<5 && distances[2]<5)
  }
  const [left,,,right] = intercept('veteran','lost',18)
  assert.ok(left>11 && right>11)
})
