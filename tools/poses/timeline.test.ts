import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bladeReach, bladeYaw, CHARGE_TIME, MOVES } from '../../src/combat/moves.ts'
import { STEP } from '../../src/shared.ts'
import { directions, groups, kinds, matchFrame, record, strikes, titles } from './timeline.ts'

test('every motion is selectable and has a continuous timeline for each kind', () => {
  const ids = Object.values(groups).flat()
  assert.deepEqual(ids.toSorted(), Object.keys(titles).toSorted())
  assert.deepEqual(groups.Strikes.toSorted(), Object.keys(MOVES).toSorted())
  for (const kind of kinds) for (const id of ids) {
    const { frames, spans, focus, contacts } = record(kind, id)
    assert.ok(frames[focus])
    let next = 0
    for (const span of spans) {
      assert.equal(span.start, next)
      assert.ok(span.end > next)
      const keys = contacts.filter(i => i >= span.start && i < span.end)
      assert.equal(keys.length, Number(span.phase === 'active'))
      for (const i of keys) {
        const attack = frames[i].attack!
        const move = MOVES[attack]
        const score = frames.slice(span.start, span.end).map(f =>
          move.sweep ? Math.abs(bladeYaw(move, f.phaseT)) : -bladeReach(attack, f.phaseT))
        assert.equal(score[i - span.start], Math.min(...score), kind + ' ' + attack)
      }
      next = span.end
    }
    assert.equal(next, frames.length)
    assert.ok(frames.every(f => f.kind === kind && f.progress >= 0 && f.progress <= 1))
  }
})

test('new strikes use signed combat arcs, actual release ticks and one forward crossing', () => {
  for (const kind of kinds) for (const id of ['sweep', 'reverse', 'collar'] as const) {
    const take = record(kind, id)
    const [s] = strikes(take)
    assert.deepEqual(take.contacts, [s.contact])
    assert.equal(s.attack, id)
    assert.equal(s.contact, take.focus)
    assert.equal(s.start, 0)
    assert.equal(s.end, take.frames.length)
    const duration = (s.recover - s.active) * STEP
    assert.ok(Math.abs(duration - MOVES[id].active) < STEP)
    const sign = id === 'reverse' ? -1 : 1
    const rays = take.rays.slice(s.active, s.recover)
    assert.ok(rays[0]!.x * sign > 0 && rays.at(-1)!.x * sign < 0)
    for (const [j, ray] of rays.entries()) {
      const f = take.frames[s.active + j]
      assert.equal(ray?.angle, f.yaw + bladeYaw(MOVES[id], f.phaseT))
      assert.equal(ray?.reach, bladeReach(id, f.phaseT))
      if (j) assert.ok((ray.angle - rays[j - 1]!.angle) * sign > 0)
    }
  }
})

test('a held follow-up stays one strike until release, even when it starts as a backcut', () => {
  const rider = record('rider', 'charge')
  const captain = record('captain', 'charge')
  const windows = strikes(rider)
  const other = strikes(captain)
  assert.deepEqual(windows.map(s => s.attack), ['sweep', 'heavy', 'sweep'])
  assert.deepEqual(windows.map(s => s.contact), rider.contacts)
  const middle = windows[1]
  assert.equal(rider.frames[middle.start].attack, 'backcut')
  assert.equal(middle.charge, middle.start + Math.ceil(CHARGE_TIME / STEP))
  assert.equal(rider.frames[middle.charge!].attack, 'heavy')
  assert.ok(rider.rays.slice(middle.start, middle.active).every(ray => !ray))
  assert.equal(other[1].charge, undefined)
  for (const [i, s] of windows.entries()) {
    for (const index of [s.start, s.active, s.contact, s.recover, s.end - 1]) {
      const mapped = matchFrame(rider, index, captain)
      assert.ok(mapped >= other[i].start && mapped < other[i].end)
      assert.equal(captain.frames[mapped].phase, rider.frames[index].phase)
    }
  }
})

test('the chain preserves position, shortened windups, and a cue per attack', () => {
  const { contacts, frames } = record('rider', 'chain')
  assert.deepEqual(contacts.map(i => frames[i].attack), ['cut', 'backcut', 'overhead'])
  assert.ok(frames.every((f, i) => i === 0 || f.z <= frames[i - 1].z))
  const second = frames[contacts[1]]
  const single = record('rider', 'backcut')
  assert.ok(second.elapsed < single.frames[single.focus].elapsed)
  assert.equal(record('rider', 'counter').spans[1].label, 'Parry')
})

test('direction controls match travel, incoming force and the turn on emergence', () => {
  for (const direction of Object.keys(directions) as Array<keyof typeof directions>) {
    const yaw = directions[direction]
    const roll = record('guard', 'roll', direction).frames.at(-1)!
    const fallen = record('guard', 'dead', direction).frames.at(-1)!
    const rise = record('rider', 'emerge', direction).frames.at(-1)!
    assert.ok(roll.x * Math.sin(yaw) + roll.z * Math.cos(yaw) < -2)
    assert.ok(fallen.x * Math.sin(yaw) + fallen.z * Math.cos(yaw) > 0)
    assert.equal(fallen.hp, 0)
    assert.ok(fallen.elapsed >= 2 - STEP)
    assert.equal(rise.yaw, yaw)
    assert.equal(rise.attack, 'rise')
  }
})

test('rider charge transitions in place and attack rays only exist on active frames', () => {
  const take = record('rider', 'heavy')
  assert.equal(take.frames[0].attack, 'cut')
  assert.equal(take.frames[take.focus].attack, 'heavy')
  for (const id of Object.values(groups).flat()) {
    const { frames, rays } = record('rider', id)
    for (const [i, actor] of frames.entries()) {
      const ray = rays[i]
      assert.equal(!!ray, actor.phase === 'active')
      if (ray) assert.ok(Math.abs(Math.hypot(ray.x, ray.z) - ray.reach) < 1e-6)
    }
  }
})

test('paused comparisons stay on the same strike, phase or contact cue', () => {
  const one = record('rider', 'chain')
  const two = record('heavy', 'chain')
  assert.equal(matchFrame(one, one.contacts[1], two), two.contacts[1])
  const frame = one.spans[6].start + 14
  const counterpart = two.frames[matchFrame(one, frame, two)]
  assert.equal(counterpart.attack, 'overhead')
  assert.equal(counterpart.phase, 'windup')
  assert.ok(Math.abs(counterpart.phaseT - one.frames[frame].phaseT) < 0.025)
})
