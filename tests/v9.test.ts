import assert from 'node:assert/strict'
import test from 'node:test'
import { createMatch } from '../src/combat/index.ts'
import { STEP, trialPhase, type Input, type CombatEvent } from '../src/shared.ts'
import { heading } from '../src/combat/geometry.ts'
import { Fighter } from '../src/combat/fighter.ts'
import { Controller } from '../src/combat/controller.ts'
import { resolve, separate } from '../src/combat/contact.ts'
import { InputBuffer } from '../src/play/input.ts'

const idle: Input = new InputBuffer().consume(0)
function spar(distance = 1.12) {
  const events: CombatEvent[] = []
  const emit = (e: CombatEvent) => events.push(e)
  const p = new Fighter(0,'rider',0,0,0,'legend',emit)
  const f = new Fighter(1,'captain',0,-distance,Math.PI,'legend',emit)
  const actors = [p,f]
  const controls = new Controller(emit)
  function step(input: Partial<Input> = {}) {
    for (const a of actors) a.begin(STEP, false, true)
    controls.tick(STEP, { ...idle, ...input }, p, actors)
    for (const a of actors) a.integrate(STEP)
    separate(actors)
    resolve(actors,emit)
  }
  return {p,f,step,events}
}

test('the final captain is always on Legend, both health pools increase, restart is independent', () => {
  const m = createMatch('trial','recruit')
  const normal = createMatch('duel','legend',42,'captain')
  assert.equal(m.actors.length,2)
  assert.equal(m.actors[1].kind,'captain')
  assert.equal(m.waves,1)
  for (const a of m.actors) {
    assert.ok(a instanceof Fighter)
    assert.equal(a.difficulty,'legend')
    assert.ok(a.maxHp >= 2 * normal.actors[a.id].maxHp)
    assert.equal(a.hp,a.maxHp)
  }
  m.actors[1].hp = 0
  m.step(STEP,idle)
  assert.equal(m.status,'victory')
  assert.equal(createMatch('trial','master').actors[1].hp,m.actors[1].maxHp)
  assert.equal(createMatch('battle','veteran').player.hp,100)
})

test('the captain changes tactics at the two visible health markers', () => {
  const foe = createMatch('trial', 'legend').actors[1]
  for (const [hp, phase] of [[460, 1], [307, 1], [306, 2], [154, 2], [153, 3], [0, 3]]) {
    foe.hp = hp
    assert.equal(trialPhase(foe), phase)
  }
})

test('C steps once across the line without invulnerability. Ctrl stays free. V and B are distinct', () => {
  const keys = new InputBuffer()
  for (const k of ['Tab','ControlLeft','ControlRight','Fn','Mouse1']) assert.equal(keys.down(k),false)
  for (const [key,action] of [['KeyC','slip'],['KeyV','inside'],['KeyB','bind']] as const) {
    assert.ok(keys.down(key))
    keys.up(key)
    assert.ok(keys.consume(0)[action])
    assert.ok(!keys.consume(0)[action])
  }
  const {p,step}=spar()
  step({slip:true,right:1})
  for(let i=0;i<36;i++) { assert.ok(!p.evading); step() }
  assert.ok(p.x>.8 && p.x<1.3)
  assert.equal(p.action,'idle')
})

test('a centered parry earns a counter while a glancing one only sheds the blow', () => {
  for (const yaw of [0,.92,-.92]) {
    const {p,f,step,events}=spar()
    f.strike('thrust')
    for(let i=0;i<90;i++) step({yaw, guard:f.releaseIn<.06})
    const e=events.find(e=>e.type==='parry')
    assert.ok(e)
    assert.equal(!!e.glancing,!!yaw)
    assert.equal(p.hp,p.maxHp)
    assert.equal(p.riposte>0,!yaw)
  }
})

test('a blade bind catches steel in reach, misses are exposed, V cuts only inside', () => {
  const {p,f,step,events}=spar()
  f.strike('cut')
  let tried=false
  for(let i=0;i<100;i++) {
    const bind: boolean = !tried && f.releaseIn<.11
    tried ||= bind
    step({bind})
    if (p.riposte) break
  }
  assert.ok(events.find(e=>e.bind && e.type==='parry'))
  assert.ok(p.riposte>0)
  step({inside:true})
  for(let i=0;i<35;i++) step()
  assert.ok(f.hp < f.maxHp)
  const miss=spar(2)
  miss.step({bind:true})
  for(let i=0;i<36;i++) miss.step()
  assert.equal(miss.p.action,'stagger')
  assert.equal(miss.p.riposte,0)
  for (const distance of [1,1.6]) {
    const d=spar(distance)
    d.step({inside:true})
    for(let i=0;i<60;i++) d.step()
    assert.equal(d.f.hp<d.f.maxHp,distance===1)
  }
})

test('a committed lunge follows its planted line after the mouse turns', () => {
  const {p,step}=spar(5)
  step({thrust:true})
  while (p.phase==='windup' && p.phaseT < .76) step()
  for(let i=0;i<18;i++) step({yaw:1.7,right:1})
  assert.ok(Math.abs(p.x)<.12)
  assert.ok(p.z<-.78)
  assert.ok(p.yaw<.4)
})

test('simultaneous crossed steel stops both blades once, regardless of roster order', () => {
  for (const swapped of [false,true]) {
    const {p,f,events} = spar(1.56)
    for (const actor of [p,f]) {
      actor.strike('cut')
      actor.phase = 'active'
      actor.phaseT = .425
    }
    const actors = swapped ? [f,p] : [p,f]
    for (let i=0;i<2;i++) resolve(actors, e=>events.push(e))
    assert.equal(events.filter(e=>e.clash).length,1)
    for (const actor of actors) {
      assert.equal(actor.action,'stagger')
      assert.equal(actor.riposte,0)
      assert.equal(actor.hp,actor.maxHp)
    }
  }
})

// The same player steps in and tries B → V. Only the reply to a visible
// kick changes. No forced contact, frozen AI or direct edits to either actor.
function bindTrial(seed: number, sidestep: boolean) {
  const match = createMatch('trial', 'legend', seed)
  const p = match.player, foe = match.actors[1]
  assert.ok(p instanceof Fighter && foe instanceof Fighter)
  let catches = 0, ripostes = 0, kicks = 0, breaks = 0, counters = 0
  for (let frame = 0; frame < 30 * 30 && match.status === 'playing'; frame++) {
    const gap = Math.hypot(foe.x - p.x, foe.z - p.z)
    const windup = p.ready && foe.phase === 'windup'
    const slip = sidestep && windup && foe.attack === 'kick' && foe.releaseIn < .22
    const inside = !slip && p.ready && p.riposte > 0 && gap < 1.25
    const bind = !slip && !inside && windup && foe.releaseIn < .115 && gap < 1.53
    match.step(STEP * 4, {
      ...idle, yaw: heading(foe.x - p.x, foe.z - p.z), forward: Number(!slip && gap > 1),
      right: Number(slip), slip, bind, inside,
    })
    for (const e of match.events) {
      if (e.bind && !e.glancing) catches++
      if (e.inside && e.type === 'hit' && e.riposte) ripostes++
      if (e.type === 'windup' && e.attack === 'kick') {
        assert.ok(catches >= 2, 'the captain only learned from completed catches')
        kicks++
      }
      if (e.attack === 'kick' && e.type === 'break' && e.target === 0) {
        assert.ok(kicks && ripostes >= 2)
        assert.equal(p.riposte, 0)
        assert.ok(foe.riposte > 0)
        breaks++
      }
      if (e.type === 'hit' && e.riposte && e.target === 0 && kicks) counters++
    }
  }
  return { kicks, breaks, counters, hp: p.hp, won: match.status === 'victory' }
}

test('repeating a bind invites a kick and a counter. Stepping off line beats the kick', () => {
  let fixedWins = 0, adaptedWins = 0
  for (let i = 0; i < 32; i++) {
    const seed = (17419 + Math.imul(i, 2654435761)) >>> 0
    const fixed = bindTrial(seed, false)
    const adapted = bindTrial(seed, true)
    assert.ok(fixed.breaks && fixed.counters && adapted.kicks, 'missing exchange on seed ' + seed)
    assert.ok(adapted.breaks < fixed.breaks && adapted.hp > fixed.hp, 'unavoidable kick on seed ' + seed)
    fixedWins += Number(fixed.won)
    adaptedWins += Number(adapted.won)
  }
  assert.ok(adaptedWins > fixedWins, 'reading the kick must outperform repeating the bind')
})
