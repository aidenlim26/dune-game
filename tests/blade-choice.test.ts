import assert from 'node:assert/strict'
import test from 'node:test'
import { createMatch } from '../src/combat/index.ts'
import { heading } from '../src/combat/geometry.ts'
import { STEP, type Input } from '../src/shared.ts'

const idle: Input = {
  right: 0, forward: 0, yaw: 0, sprint: false, guard: false, cut: false,
  holdCut: false, thrust: false, overhead: false, kick: false, evade: false, burrow: false,
}

test('a late slash into Q can draw a captain high and beat a delayed straight thrust', () => {
  const hits = (feint: boolean) => {
    let total = 0
    for (let i = 0; i < 64; i++) {
      const m = createMatch('duel', 'veteran', (17419 + Math.imul(i, 2654435761)) >>> 0, 'captain')
      const p = m.player, f = m.actors[1]
      let start = -1
      for (let tick = 0; tick < 220; tick++) {
        const dx = f.x - p.x, dz = f.z - p.z
        if (start < 0 && Math.hypot(dx, dz) <= 1.8) start = tick
        m.step(STEP, { ...idle, forward: Number(start < 0), yaw: heading(dx, dz),
          cut: feint && tick === start, thrust: start >= 0 && tick - start === 12 })
        if (m.events.some(e => !e.source && e.type === 'hit' && e.attack === 'thrust')) total++
        if (start >= 0 && tick - start > 68) break
      }
    }
    return total
  }
  const direct = hits(false), baited = hits(true)
  assert.ok(baited >= direct + 6 && baited < 64, 'captain read ' + direct + ' direct hits and ' + baited + ' feint hits')
})

test('Master opponents can punish an accurately aimed series of overheads', () => {
  for (const role of ['guard', 'heavy', 'captain'] as const) {
    let wins = 0
    for (let seed = 0; seed < 16; seed++) {
      const m = createMatch('duel', 'master', seed, role)
      const p = m.player, f = m.actors[1]
      for (let i = 0; i < 30 * 35 && m.status === 'playing'; i++) {
        const gap = Math.hypot(f.x - p.x, f.z - p.z)
        const ready = p.action === 'idle' || (p.phase === 'recover' && p.phaseT > .5)
        m.step(4 * STEP, { ...idle, yaw: heading(f.x - p.x, f.z - p.z),
          forward: Number(ready && gap > 1.7), overhead: ready && gap <= 1.7 })
      }
      assert.notEqual(m.status, 'playing')
      if (m.status === 'victory') wins++
    }
    assert.ok(wins <= 12, role + ' lost ' + wins + '/16 to overhead alone')
  }
})
