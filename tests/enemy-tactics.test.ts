import assert from 'node:assert/strict'
import test from 'node:test'
import type { Actor, Difficulty, Input, Match } from '../src/shared.ts'
import { STEP } from '../src/shared.ts'
import { Fighter } from '../src/combat/fighter.ts'
import { createMatch } from '../src/combat/index.ts'
import { MOVES, SKILL } from '../src/combat/moves.ts'
import { Opponent } from '../src/combat/opponent.ts'

const idle: Input = {
  yaw: 0, right: 0, forward: 0, sprint: false, guard: false,
  cut: false, holdCut: false, thrust: false, overhead: false, kick: false, evade: false, burrow: false,
}
const distance = (a: Actor, b: Actor) => Math.hypot(a.x - b.x, a.z - b.z)
const facing = (a: Actor, b: Actor) => Math.atan2(a.x - b.x, a.z - b.z)

test('a coarse step consumes each new attack edge only once', () => {
  for (const attack of ['sweep', 'reverse', 'collar'] as const) {
    const m = createMatch('duel', 'veteran')
    const starts = []
    for (let frame = 0; frame < 4; frame++) {
      m.step(0.25, { ...idle, [attack]: frame === 0 })
      starts.push(...m.events.filter(e => e.type === 'windup' && e.source === 0))
    }
    assert.deepEqual(starts.map(e => e.attack), [attack])
  }
})

test('the second wave spreads, strikes from the flank and covers recovery without chaining stuns', () => {
  for (const skill of ['veteran', 'master'] as const) {
    let flanks = 0, covered = 0, allThree = 0
    for (let seed = 0; seed < 12; ++seed) {
      const m = createMatch('battle', skill, seed)
      const participants = new Set<number>()
      let ready = true
      for (let i = 0; i < 18 * 120 && m.status === 'playing'; i++) {
        if (m.player.action !== 'stagger') ready = true
        m.step(STEP, i ? idle : { ...idle, burrow: true })
        if (m.wave !== 2) continue
        for (const e of m.events) {
          if (e.type === 'windup' && e.source) {
            const actor = m.actors.find(a => a.id === e.source)!
            participants.add(actor.id)
            if (Math.cos(facing(m.player, actor) - m.player.yaw) < 0.4) flanks++
            if (m.actors.some(a => a.id !== actor.id && a.phase === 'recover')) covered++
          }
          if (e.type === 'hit' || e.type === 'break') {
            assert.ok(ready, `${skill} seed ${seed} hit during stagger at ${m.time}`)
            ready = false
          }
        }
      }
      assert.equal(m.status, 'defeat')
      assert.ok(participants.size >= 2, 'a single opponent monopolised the attack')
      if (participants.size === 3) allThree++
    }
    assert.ok(allThree >= 8, `the heavy missed too many openings on ${skill}`)
    assert.ok(flanks >= 12, `${skill} only used ${flanks} flanking windups`)
    assert.ok(covered >= 12, `${skill} only covered ${covered} recoveries`)
  }
})

test('a captain reacts once to a visible threat and respects a cancelled windup', () => {
  for (const turn of ['toward', 'away', 'cancel'] as const) {
    const p = new Fighter(0, 'rider', 0, 0, turn === 'away' ? Math.PI : 0, 'master', () => {})
    const f = new Fighter(1, 'captain', 0, -1.3, Math.PI, 'master', () => {})
    // Always pass a defence roll. Perception and timing still have to permit it.
    const ai = new Opponent(f, p, 0, 0, () => 0)
    p.strike('cut')
    for (let i = 0; i < 24; ++i) {
      if (turn === 'cancel' && i === 7) p.guard(true)
      ai.observe(i * STEP, p)
      if (i * STEP < SKILL.master.reaction) assert.equal(f.action, 'idle')
      p.begin(STEP, false, true)
    }
    assert.equal(f.action, turn === 'toward' ? 'guard' : 'idle', turn)
    if (turn === 'toward') {
      f.guard(false)
      ai.observe(0.4, p)
      assert.equal(f.action, 'idle', 'same swing got a second defence roll')
    }
  }
})

test('an exhausted opponent steps out, rebuilds a reserve, then attacks again', () => {
  const p = new Fighter(0, 'rider', 0, 0, 0, 'master', () => {})
  const f = new Fighter(1, 'guard', 0, -1.25, Math.PI, 'master', () => {})
  const ai = new Opponent(f, p, 0, 0, () => 0.5)
  f.spend(89)
  let backedOff = false
  for (let i = 0; i < 4 * 120; ++i) {
    const now = i * STEP
    f.begin(STEP, false, true)
    ai.observe(now, p)
    const available = f.stamina
    if (ai.tick(STEP, now, Number.isFinite(ai.priority(now)), true, [p, f])) {
      assert.ok(backedOff)
      assert.ok(available >= 35, 'spent the first few points of recovered stamina')
      assert.equal(f.stamina, available - MOVES[f.attack!].cost)
      return
    }
    f.integrate(STEP)
    f.measure(STEP)
    if (distance(f, p) > 2) backedOff = true
  }
  assert.fail('never rejoined the fight')
})

test('captain feints pay twice, change line once and show a full new tell', () => {
  for (const skill of ['recruit', 'master'] as const) {
    let feints = 0
    for (let seed = 0; seed < 12; ++seed) {
      const m = createMatch('duel', skill, seed, 'captain')
      const f = m.actors[1]
      let start = 0, changed = false
      for (let i = 0; i < 20 * 120 && m.status === 'playing'; ++i) {
        const { phase, attack, stamina } = f
        m.step(STEP, idle)
        for (const e of m.events) {
          if (e.type === 'windup') {
            start = m.time
            if (phase === 'windup') {
              assert.ok(!changed, 'redirected twice before release')
              assert.notEqual(e.attack, attack)
              assert.equal(f.stamina, stamina - MOVES[e.attack!].cost)
              changed = true
              feints++
            }
          }
          if (e.type === 'swing') {
            assert.ok(m.time - start >= 0.35, 'captain released without a readable tell')
            changed = false
          }
        }
      }
    }
    if (skill === 'recruit') assert.equal(feints, 0)
    else assert.ok(feints > 0, 'no master captain changed line')
  }
})

function repeat(m: Match, attack: 'cut' | 'thrust', tick: number) {
  const p = m.player
  const target = m.actors.slice(1).filter(a => a.hp > 0)
    .sort((a, b) => distance(p, a) - distance(p, b))[0]
  if (!target) return idle
  const gap = distance(p, target)
  return { ...idle, yaw: facing(p, target), forward: Number(gap > 1.25),
    [attack]: tick % 18 === 0 && gap < (attack === 'cut' ? 1.95 : 2.6) }
}

test('repeating one attack is risky on veteran and master', () => {
  for (const attack of ['cut', 'thrust'] as const) {
    const victories = (skill: Difficulty) => {
      let wins = 0
      for (let seed = 0; seed < 12; ++seed) {
        const m = createMatch('battle', skill, seed)
        for (let i = 0; i < 45 * 120 && m.status === 'playing'; ++i) {
          m.step(STEP, repeat(m, attack, i))
        }
        assert.notEqual(m.status, 'playing')
        if (m.status === 'victory') wins++
      }
      return wins
    }
    assert.ok(victories('veteran') <= 8, `repeated ${attack} won most veteran battles`)
    assert.ok(victories('master') <= 4, `repeated ${attack} won most master battles`)
  }
})

test('patient parries and counters can still clear all 18 opponents on veteran and master', () => {
  // An ideal timing check, using only public cues and normal controls.
  for (const skill of ['veteran', 'master'] as const) {
    const m = createMatch('gauntlet', skill, 0)
    const p = m.player
    for (let i = 0; i < 240 * 120 && m.status === 'playing'; ++i) {
      const foes = m.actors.slice(1).filter(a => a.hp > 0)
        .sort((a, b) => distance(p, a) - distance(p, b))
      const nearest = foes[0]
      if (!nearest) {
        m.step(STEP, idle)
        continue
      }
      const input = { ...idle, yaw: facing(p, nearest) }
      const gap = distance(p, nearest)
      const danger = foes.find(a => (a.phase === 'windup' || a.phase === 'active') && distance(a, p) < 2.9)
      if (p.riposte > 0 && gap < 2.45) input.thrust = true
      else if (danger) {
        input.yaw = facing(p, danger)
        if (danger.attack === 'kick') input.evade = danger.phaseT > 0.56 && p.stamina >= 18
        else input.guard = danger.phase === 'active' || danger.phaseT > 0.93
      } else if ((p.action === 'idle' || p.action === 'guard') &&
          p.sandCooldown <= 0 && gap < 6.5 && p.stamina >= 35) input.burrow = true
      m.step(STEP, input)
    }
    assert.equal(m.status, 'victory', `${skill} failed at wave ${m.wave} after ${m.kills} kills`)
    assert.equal(m.kills, 18)
  }
})
