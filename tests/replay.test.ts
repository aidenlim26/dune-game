import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMatch } from '../src/combat/index.ts'
import { ReplayBuffer } from '../src/play/replay.ts'
import { STEP } from '../src/shared.ts'
import type { Actor, CombatEvent, Input, Match } from '../src/shared.ts'

const rest: Input = {
  right: 0, forward: 0, yaw: 0, sprint: false, guard: false, cut: false, holdCut: false,
  thrust: false, overhead: false, kick: false, evade: false, burrow: false,
}
const before = Math.round(3.6 / STEP)
const after = Math.ceil(1.32 / STEP)

for (const result of ['victory', 'defeat'] as const) {
  test(`real duel ${result} replays each tick through the fall while the score clock stops`, () => {
    const m = createMatch('duel', 'veteran')
    const buffer = new ReplayBuffer()
    const sample = (state: Match) => ({
      time: state.time, waveTime: state.waveTime, status: state.status, kills: state.kills,
      wave: state.wave, waves: state.waves, events: state.events.map(e => ({ ...e })),
      actors: state.actors.map(a => [a.id, a.x, a.z, a.hp, a.action, a.elapsed, a.progress, a.hitAttack,
        a.fallMotion?.attack, a.fallMotion?.vx, a.fallMotion?.vz]),
    })
    buffer.reset(m)
    const history = [sample(m)]
    for (let i = 0; i < 3000 && m.status === 'playing'; i++) {
      m.step(STEP, result === 'victory' ? { ...rest, burrow: i === 0, cut: i > 110 } : rest)
      buffer.record(m)
      history.push(sample(m))
    }
    assert.equal(m.status, result)
    const lethal = m.events.find(e => e.type === 'death')!
    const victim = m.actors.find(a => a.id === lethal.target)!
    assert.equal(victim.hitAttack, lethal.attack)
    assert.deepEqual(victim.fallMotion, { vx: victim.vx, vz: victim.vz, attack: lethal.attack },
      'capture measured movement and strike before the fall advances')
    const hit = history.length - 1
    const start = Math.max(0, hit - before)
    for (let i = 0; i < after + 12; i++) {
      m.step(STEP, rest)
      buffer.record(m)
      history.push(sample(m))
    }

    const original = sample(m)
    const clip = buffer.clip()
    assert.ok(clip)
    assert.equal(clip.attackerId, lethal.source)
    assert.equal(clip.victimId, lethal.target)
    assert.equal(clip.impact, (hit - start) * STEP)
    assert.equal(clip.duration, (hit + after - start) * STEP)
    assert.ok(!('contacted' in clip.match.player))
    assert.ok(!('controller' in clip.match))
    for (let i = start; i <= hit + after; i++) {
      assert.equal(clip.position, (i - start) * STEP)
      assert.equal(clip.match.player, clip.match.actors[0])
      assert.deepEqual(sample(clip.match), history[i])
      assert.equal(clip.advance(), i < hit + after)
    }
    assert.equal(clip.advance(), false)
    assert.equal(clip.position, clip.duration)
    assert.deepEqual(sample(clip.match), history[hit + after])
    assert.deepEqual(sample(m), original)
  })
}

const death: CombatEvent = { type: 'death', source: 0, target: 1, x: 1, z: 2, yaw: 3 }

test('a wrapped ring keeps only public pose data, detached contacts and ordered one-tick events', () => {
  const buffer = new ReplayBuffer()
  const m = createMatch('duel', 'recruit')
  const intercept = { x: 1, y: 2, z: 3, attack: 'thrust' as const, timeToImpact: .05 }
  const clash = { attack: 'backcut' as const, phaseT: .42 }
  const motion = { attack: 'collar' as const, vx: -2.1, vz: 1.2 }
  // Force new public fields, even optional poses, to be covered by this test.
  const pose: Required<Actor> = {
    rival: true, inside: true, binding: true, rank: 1, drill: .2, level: .4, drawIn: .163, highGuard: true,
    id: 0, kind: 'rider', x: 1, z: -2, vx: 3, vz: -4, yaw: .25, hp: 5, maxHp: 6,
    stamina: 7, maxStamina: 8, action: 'guard', elapsed: .9, progress: .1, attack: null,
    phase: 'none', phaseT: .3, moveYaw: .4, hitYaw: .5, hitAge: .6, hitPower: .7,
    sand: { phase: 'travel', remaining: .7 },
    sprinting: true, sandCooldown: 2, guardIntercept: { ...intercept }, riposte: .8,
    hitAttack: 'collar', bladeClash: { ...clash }, fallMotion: { ...motion },
  }
  const block: CombatEvent = { ...death, type: 'block', source: 1, target: 0, damage: 2,
    attack: 'thrust', riposte: false }
  m.actors.reverse()
  buffer.reset(m)
  for (let i = 0; i < 2000; i++) {
    m.player.x = i
    buffer.record(m)
  }
  Object.assign(m.player, pose, { guardIntercept: intercept, bladeClash: clash, fallMotion: motion })
  m.events.push({ ...block })
  buffer.record(m)
  m.events[0].damage = 999
  intercept.y = 100
  clash.phaseT = .99
  motion.vx = 999
  delete m.player.sand
  delete m.player.rival
  delete m.player.binding
  delete m.player.inside
  delete m.player.hitAttack
  delete m.player.fallMotion
  delete m.player.guardIntercept
  delete m.player.bladeClash
  m.player.drawIn = 0
  m.events.length = 0
  for (let i = 1; i < before; i++) {
    m.player.x = -i
    buffer.record(m)
  }
  m.events.push({ ...death, target: 2 }, { ...death })
  m.status = 'victory'
  buffer.record(m)
  m.events.length = 0
  for (let i = 0; i < after; i++) buffer.record(m)

  const a = buffer.clip()
  const b = buffer.clip()
  assert.ok(a && b)
  assert.equal(a.impact, 3.6)
  assert.equal(a.victimId, 1)
  assert.equal(a.match.player, a.match.actors[1])
  assert.deepEqual(a.match.player, pose)
  assert.deepEqual(a.match.events, [block])
  a.match.player.guardIntercept!.x = -999
  a.match.player.bladeClash!.phaseT = .12
  a.match.player.fallMotion!.vz = 444
  a.match.events[0].damage = -999
  assert.deepEqual(b.match.player, pose)
  assert.deepEqual(b.match.events, [block])
  assert.equal(b.position, 0)
  assert.throws(() => a.match.step(STEP, rest), /replay/i)
  assert.ok(a.advance())
  assert.equal(a.match.player.sand, undefined)
  assert.equal(a.match.player.guardIntercept, undefined)
  assert.equal(a.match.player.hitAttack, undefined)
  assert.equal(a.match.player.fallMotion, undefined)
  assert.equal(a.match.player.bladeClash, undefined)
  assert.deepEqual(a.match.events, [])
  for (let i = 1; i < before; i++) {
    assert.equal(a.match.player.x, -i)
    assert.ok(a.advance())
  }
  assert.deepEqual(a.match.events, [{ ...death, target: 2 }, death])
  assert.equal(b.position, 0)
  assert.equal(m.player.x, 1 - before)
  assert.deepEqual(m.events, [])
})

test('only the uninterrupted final wave is shown, including its first tick', () => {
  const buffer = new ReplayBuffer()
  for (const intermission of [false, true]) {
    const m = createMatch('battle', 'recruit')
    buffer.reset(m)
    m.events.push({ ...death })
    buffer.record(m)
    assert.equal(buffer.clip(), null)
    m.events.length = 0
    m.wave++
    if (intermission) {
      m.waveTime = -1
      buffer.record(m)
    }
    m.waveTime = 0
    m.actors.splice(1, 1, { ...m.actors[1], id: 2 })
    m.events.push({ ...death, type: 'wave', source: 2 })
    buffer.record(m)
    m.events.length = 0
    m.waveTime += STEP
    m.status = 'defeat'
    m.events.push({ ...death, source: 2, target: 0 })
    buffer.record(m)
    const clip = buffer.clip()
    assert.ok(clip)
    assert.equal(clip.impact, STEP)
    assert.equal(clip.match.wave, 2)
    assert.equal(clip.match.waveTime, 0)
    assert.equal(clip.match.events[0].type, 'wave')
    assert.deepEqual(clip.match.actors.map(a => a.id), [0, 2])
    assert.equal(clip.victimId, 0)
    assert.equal(clip.attackerId, 2)
    assert.ok(clip.advance())
    assert.equal(clip.match.status, 'defeat')
  }
})

test('empty, playing, restarted and incomplete records cannot yield a stale finish', () => {
  const buffer = new ReplayBuffer()
  assert.equal(buffer.clip(), null)
  const m = createMatch('duel', 'recruit')
  buffer.reset(m)
  assert.equal(buffer.clip(), null)
  m.status = 'victory'
  m.events.push({ ...death })
  buffer.record(m)
  const clip = buffer.clip()
  assert.ok(clip)
  assert.equal(clip.impact, STEP)
  for (const events of [[], [{ ...death, target: undefined }]]) {
    const next = createMatch('battle', 'veteran')
    buffer.reset(next)
    assert.equal(buffer.clip(), null)
    next.status = 'defeat'
    next.events.push(...events)
    buffer.record(next)
    assert.equal(buffer.clip(), null)
  }
  assert.ok(clip.advance())
  assert.equal(clip.match.status, 'victory')
  assert.equal(clip.advance(), false)
})
