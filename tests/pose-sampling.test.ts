import test from 'node:test'
import assert from 'node:assert/strict'
import { createMatch } from '../src/combat/index.ts'
import { MOVES } from '../src/combat/moves.ts'
import { PoseTrack } from '../src/play/pose.ts'
import { STEP, type Attack, type Actor } from '../src/shared.ts'

const fighter = () => createMatch('duel', 'veteran').player
function check(actual: number, desired: number, note = 'incorrect sample') {
  assert.ok(Math.abs(actual - desired) < 1e-8, note + ': ' + actual + ' != ' + desired)
}

test('at 240 Hz wrist travel, root motion and steps arrive together between fixed updates', () => {
  const actor = Object.assign(fighter(), {
    action: 'attack', attack: 'sweep', phase: 'active', phaseT: .1, elapsed: .27, x: 7,
  } as Partial<Actor>)
  const track = new PoseTrack(actor)
  const angles: number[] = []
  for (let i = 0; i < 12; i++) {
    track.capture(actor)
    actor.elapsed += STEP
    actor.phaseT += STEP / MOVES.sweep.active
    actor.x += .1
    for (const f of [0, .5]) {
      const pose = track.sample(actor, f)
      check(pose.x, 7 + .1 * (i + f))
      check(pose.elapsed, .27 + (i + f) * STEP)
      check(pose.phaseT, .1 + (i + f) * STEP / MOVES.sweep.active)
      angles.push(pose.phaseT)
      assert.notEqual(pose, actor)
    }
  }
  assert.equal(new Set(angles).size, 24)
  check(actor.x, 8.2)
})

test('the last windup, release and recovery subframes progress across each phase boundary', () => {
  for (const attack of Object.keys(MOVES) as Attack[]) {
    const actor = fighter()
    actor.attack = attack
    actor.action = 'attack'
    const durations = MOVES[attack]
    for (const [before, after] of [['windup','active'], ['active','recover']] as const) {
      const earlier = durations[before], next = durations[after]
      const part = .37
      actor.phase = before
      actor.elapsed = earlier - part * STEP
      actor.phaseT = actor.elapsed / earlier
      const track = new PoseTrack(actor)
      actor.elapsed += STEP
      actor.phase = after
      actor.phaseT = (1 - part) * STEP / next
      for (const fraction of [0, .05, .25, .4, .66, .99, 1]) {
        const pose = track.sample(actor, fraction)
        assert.equal(pose.phase, fraction < part ? before : after)
        const phaseT = fraction < part ? 1 - (part - fraction) * STEP / earlier : (fraction - part) * STEP / next
        check(pose.phaseT, phaseT, attack)
      }
    }
  }
})

test('a new attack or a new impact never interpolates from the old one', () => {
  const a = fighter()
  Object.assign(a, { action: 'attack', attack: 'cut', phase: 'recover', phaseT: .66, elapsed: .46 })
  const track = new PoseTrack(a)
  Object.assign(a, { phase: 'windup', phaseT: 0, elapsed: 0 })
  assert.equal(track.sample(a, .2).phaseT, 0)
  a.attack = 'reverse'
  a.elapsed = .06
  a.phaseT = .43
  assert.equal(track.sample(a, .05).phaseT, .43)
  track.capture(a)
  a.hitAge = 0
  a.hitPower = .8
  a.action = 'stagger'
  a.x += .13
  const hit = track.sample(a, .04)
  assert.equal(hit.x, a.x)
  assert.equal(hit.hitAge, 0)
  assert.equal(hit.action, 'stagger')
  track.capture(a)
  assert.equal(track.sample(a, 0).x, a.x)
})

test('a sampled pose is independent of the simulation, crosses yaw wrap and stays planted on pause', () => {
  const a = fighter()
  a.yaw = Math.PI - .13
  a.guardIntercept = { x: .3, y: 1, z: -.7, timeToImpact: .086, attack: 'thrust' }
  a.action = 'guard'
  const track = new PoseTrack(a)
  a.yaw = -Math.PI + .13
  a.guardIntercept.x = .5
  const b = track.sample(a, .5)
  check(Math.cos(b.yaw), -1)
  check(b.guardIntercept!.x, .4)
  b.guardIntercept!.y = 42
  assert.equal(a.guardIntercept.y, 1)
  const c = track.sample(a, .5)
  check(c.guardIntercept!.x, .4)
  check(c.guardIntercept!.y, 1)
  assert.equal(a.guardIntercept.x, .5)
})
