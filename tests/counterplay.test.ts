import assert from 'node:assert/strict'
import test from 'node:test'
import { Fighter } from '../src/combat/fighter.ts'
import { createMatch } from '../src/combat/index.ts'
import { heading } from '../src/combat/geometry.ts'
import { MOVES, SKILL } from '../src/combat/moves.ts'
import { STEP, hostile, type Input } from '../src/shared.ts'

const idle: Input = { forward: 0, right: 0, yaw: 0, guard: false, cut: false, holdCut: false,
  sprint: false, thrust: false, overhead: false, kick: false, evade: false, burrow: false }

test('a held block checks the wrist and buffers a paid, normal cut. A parry earns the fast counter', () => {
  for (const timed of [false, true]) {
    const m = createMatch('duel', 'veteran', 17419, 'guard')
    const [p, f] = m.actors
    let at = 0, start = 0, stamina = 0
    for (let t = 0; t < 500; t++) {
      const guard = !timed || (f.phase === 'windup' && f.phaseT > .92)
      m.step(STEP, { ...idle, yaw: heading(f.x - p.x, f.z - p.z), guard, cut: !!at && m.time === at })
      if (m.events.some(e => e.target === 0 && e.type === (timed ? 'parry' : 'block'))) {
        at = m.time
        stamina = p.stamina
        assert.equal(p.riposte > 0, timed)
      }
      const reply = m.events.find(e => e.type === 'windup' && e.source === 0)
      if (reply) {
        start = m.time
        assert.equal(reply.riposte, timed)
        assert.equal(p.stamina, stamina - (timed ? 0 : MOVES.cut.cost))
        break
      }
    }
    assert.ok(at > 0 && start > at)
    assert.ok(timed ? start - at <= STEP * 1.01 : start - at >= .10)
  }
})

test('returning to a held guard after attacking cannot renew the parry window', () => {
  for (const fresh of [false, true]) {
    const m = createMatch('duel', 'master')
    const p = m.player
    assert.ok(p instanceof Fighter)
    for (let t = 0; t < 90; t++) {
      m.step(STEP, { ...idle, guard: !fresh || t >= 54, cut: t === 0 })
      if (p.action === 'guard') break
    }
    assert.equal(p.action, 'guard')
    assert.equal(p.parrying, fresh)
  }
})

test('two reverse cuts need a grip reset but changing from reverse to slash still chains', () => {
  for (const guard of [false, true]) for (const repeat of [true, false]) {
    const m = createMatch('duel', 'veteran')
    let trigger = false
    for (let t = 0; t < 90; ++t) {
      const next: boolean = !trigger && m.player.phase === 'recover' && m.player.phaseT >= .35
      trigger ||= next
      m.step(STEP, { ...idle, guard, reverse: t === 0 || (next && repeat), cut: next && !repeat })
      if (t && m.events.some(e => e.source === 0 && e.type === 'windup')) break
    }
    assert.equal(m.player.phase, 'windup')
    assert.equal(m.player.attack, repeat ? 'reverse' : 'cut')
    assert.ok(repeat ? m.time >= .485 : m.time < .425)
  }
})

test('final opponents end every competitive mode. Only scheduled reinforcements delay victory', () => {
  for (const mode of ['battle', 'duel', 'rush', 'gauntlet', 'war', 'objective'] as const) {
    const m = createMatch(mode, 'veteran')
    for (let wave = 1; wave <= m.waves; ++wave) {
      assert.equal(m.wave, wave)
      for (const f of m.actors.filter(hostile)) f.hp = 0
      m.step(STEP, idle)
      if (wave === m.waves) {
        assert.equal(m.status, 'victory', mode)
        assert.equal(m.events.filter(e => e.type === 'victory').length, 1)
        m.step(.2, idle)
        assert.equal(m.events.length, 0)
      } else {
        assert.equal(m.status, 'playing')
        for (let i = 0; i < 12 && m.wave === wave; i++) m.step(.2, idle)
      }
    }
  }
})

test('Master and Legend can stop automatic returns and repeated R, while varied timed defense wins', () => {
  for (const skill of ['master', 'legend'] as const) {
    const wins = { block: 0, repeat: 0, mix: 0 }
    let returned = 0
    for (const tactic of ['block', 'repeat', 'mix'] as const) {
      for (const kind of ['guard', 'heavy', 'captain'] as const) for (let i = 0; i < 8; i++) {
        const m = createMatch('duel', skill, (17419 + Math.imul(i, 2654435761)) >>> 0, kind)
        const [p, f] = m.actors
        let answer = false
        for (let tick = 0; tick < 45 * 30 && m.status === 'playing'; tick++) {
          const gap = Math.hypot(f.x - p.x, f.z - p.z)
          const a = { ...idle, yaw: heading(f.x - p.x, f.z - p.z) }
          if (tactic === 'block') {
            a.guard = true
            if (answer) a.cut = true
            else a.forward = Number(gap > 1.39)
          } else if (tactic === 'repeat') {
            a.forward = Number(gap > 1.05)
            a.reverse = gap < 1.4 && tick % 3 === 0
          } else if (gap < 2.7 && !p.riposte && (f.phase === 'windup' || f.phase === 'active')) {
            if (f.attack === 'kick') a.evade = f.phaseT > .5
            else a.guard = f.phase === 'active' || f.phaseT > .80
          } else if (p.action === 'idle' || p.action === 'guard' || (p.phase === 'recover' && p.phaseT > .5)) {
            if (gap > 2.35) a.forward = 1
            else if (gap > 1.55) a.thrust = true
            else a.cut = true
          }
          m.step(STEP * 4, a)
          answer = m.events.some(e => e.target === 0 && (e.type === 'block' || e.type === 'parry'))
          if (tactic === 'block' && m.events.some(e => e.source === 0 &&
              (e.type === 'block' || e.type === 'parry'))) returned++
        }
        assert.notEqual(m.status, 'playing')
        wins[tactic] += Number(m.status === 'victory')
      }
    }
    assert.ok(returned >= 8, 'No defense against predictable replies')
    assert.ok(wins.mix >= 10 && wins.mix > wins.block + 4 && wins.mix > wins.repeat + 4,
      skill + ' ' + JSON.stringify(wins))
  }
})

test('Legend matches Master health and damage and changes actual combat decisions', () => {
  const master = createMatch('duel', 'master', 42, 'captain')
  const legend = createMatch('duel', 'legend', 42, 'captain')
  assert.equal(SKILL.legend.damage, SKILL.master.damage)
  assert.deepEqual(legend.actors.map(a => a.maxHp), master.actors.map(a => a.maxHp))
  const paths = [legend, master].map(m => {
    const strikes = []
    for (let t = 0; t < 250 && m.status === 'playing'; t++) {
      m.step(4 * STEP, idle)
      for (const e of m.events) if (e.type === 'windup') strikes.push([m.time, e.attack])
    }
    return strikes
  })
  assert.notDeepEqual(paths[0], paths[1])
})
