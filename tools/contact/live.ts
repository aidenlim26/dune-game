/**
 * Run with node --import tsx tools/contact/live.ts [--json] [--war=guard|heavy|captain].
 * Replay actual encounters through the 3D rig. A hit always gets a frame.
 * Other poses update every other simulation tick to model a 60 Hz display.
 */
import { createMatch } from '../../src/combat/index.ts'
import { createFighter, type FighterView } from '../../src/fighters/index.ts'
import type { Actor, Army, Input, Match } from '../../src/shared.ts'
import { hostile, STEP } from '../../src/shared.ts'
import { measureEvent, measureGap } from './mesh.ts'

const distance = (a: Actor, b: Actor) => Math.hypot(a.x - b.x, a.z - b.z)
const cm = (n: number) => Math.round(n * 1000) / 10
type Scenario = 'counter' | 'brace' | 'advance'

function command(m: Match, tick: number, scenario: Scenario) {
  const p = m.player
  const enemy = m.actors.filter(a => a.hp > 0 && hostile(a))
    .sort((a, b) => distance(p, a) - distance(p, b))[0]
  const input: Input = {
    right: 0, forward: 0, yaw: p.yaw, sprint: false, guard: false, cut: false, holdCut: false,
    thrust: false, overhead: false, kick: false, evade: false, burrow: false,
  }
  if (!enemy) return input
  input.yaw = Math.atan2(p.x - enemy.x, p.z - enemy.z)
  const d = distance(p, enemy)
  if (scenario === 'brace') {
    input.guard = true
  } else if (p.riposte > 0) {
    input.thrust = true
  } else if (scenario === 'counter' || (enemy.phase === 'windup' && enemy.phaseT > 0.58)) {
    input.guard = enemy.phase === 'windup' && enemy.phaseT > 0.91
  } else if (p.sandCooldown <= 0 && d < 7 && p.stamina > 20 && p.phase !== 'windup') {
    input.burrow = true
  } else {
    input.forward = d > 1.32 ? 1 : 0
    input.sprint = d > 2.35
    input.right = d < 1.3 ? (tick % 240 < 120 ? 1 : -1) : 0
    if (tick % 20 === 0) {
      if (d < 1.6 && enemy.action === 'guard') input.kick = true
      else if (d < 1.42 && tick % 100 === 0) input.reverse = true
      else if (d < 2 && tick % 100 === 20) input.sweep = true
      else if (d < 1.85 && tick % 100 === 40) input.collar = true
      else if (d < 1.85 && tick % 100 === 60) input.overhead = true
      else if (d < 1.85) input.cut = true
      else if (d < 2.9) input.thrust = true
    }
  }
  return input
}

function trial(scenario: Scenario, army?: Army) {
  const m = army ? createMatch('war', 'veteran', 28, army) :
    scenario === 'advance' ? createMatch('gauntlet', 'recruit', 28) :
    createMatch('duel', 'veteran', 442, 'captain')
  const actors = new Map<number, FighterView>()
  const results = []
  let elapsed = 0
  try {
    for (let tick = 0; tick < 120 * 120 && m.status === 'playing'; ++tick) {
      const before = m.actors.map(a => ({
        id: a.id, action: a.action, age: a.hitAge, progress: a.progress,
        attack: a.attack, phase: a.phase, phaseT: a.phaseT,
      }))
      m.step(STEP, command(m, tick, scenario))
      elapsed += STEP
      const events = m.events.filter(e => e.target !== undefined && e.attack !== 'kick' &&
        ['hit', 'block', 'parry', 'break'].includes(e.type))
      if (!events.length && elapsed < STEP * 2) continue
      for (const [id, rig] of actors) {
        if (!m.actors.some(a => a.id === id)) {
          rig.dispose()
          actors.delete(id)
        }
      }
      for (const a of m.actors) {
        const rig = actors.get(a.id) ?? createFighter(a.kind)
        actors.set(a.id, rig)
        rig.root.position.set(a.x, 0, a.z)
        rig.root.rotation.y = a.yaw
        rig.update(a, elapsed, m.time)
        rig.root.updateMatrixWorld(true)
      }
      elapsed = 0
      for (const e of events) {
        const attacker = actors.get(e.source)!, defender = actors.get(e.target!)!
        const a = m.actors.find(other => other.id === e.source)!
        const b = m.actors.find(other => other.id === e.target)!
        const prior = before.find(x => x.id === b.id)
        const error = measureEvent(attacker, defender, e)
        const gap = measureGap(attacker, defender)
        const defended = e.type === 'block' || e.type === 'parry'
        results.push({
          scenario, army, tick, wave: m.wave, from: a.kind, to: b.kind, move: e.attack, event: e.type,
          range: cm(distance(a, b)), riposte: e.riposte, target: b.action,
          facing: Math.round(180 / Math.PI * Math.acos(Math.cos(b.yaw - e.yaw - Math.PI))),
          phase: cm(a.phaseT), struck: cm(a.hitAge), prior: prior?.action,
          priorAge: cm(prior?.age ?? 0), priorPhase: cm(prior?.progress ?? 0),
          priorAttack: prior?.attack, priorStage: prior?.phase, priorStageT: cm(prior?.phaseT ?? 0),
          originCm: cm(error.source), surfaceCm: cm(error.target),
          renderedCm: cm(defended ? gap.blade : gap.body), part: gap.part,
        })
      }
    }
  } finally {
    for (const rig of actors.values()) rig.dispose()
  }
  return results
}

const army = process.argv.find(arg => arg.startsWith('--war='))?.slice(6)
if (army !== undefined && army !== 'guard' && army !== 'heavy' && army !== 'captain') {
  throw Error('Select --war=guard, --war=heavy or --war=captain')
}
const results = army ? trial('advance', army) : [...trial('counter'), ...trial('brace'), ...trial('advance')]
if (process.argv.includes('--json')) console.log(JSON.stringify(results))
else console.table(results)
