import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferGeometry, Group, MeshStandardMaterial } from 'three'
import { Fighter } from '../src/combat/fighter.ts'
import { Choreography } from '../src/fighters/choreography.ts'
import { articulate } from '../src/fighters/digits.ts'
import { DrapeMotion } from '../src/fighters/drape.ts'
import { Fall } from '../src/fighters/fall.ts'
import { createFighter } from '../src/fighters/index.ts'
import { animateBody, Locomotion } from '../src/fighters/kinematics.ts'
import { dress, type Rig } from '../src/fighters/tailor.ts'
import { ReplayBuffer } from '../src/play/replay.ts'
import { FallSeeds } from '../src/play/seed-pose.ts'
import { STEP, type Actor, type Kind, type Match } from '../src/shared.ts'

test('an attached wing rider restores the interrupted strike on two replay starts', t => {
  const actor = new Fighter(1, 'rider', 1, 2, .3, 'veteran', () => {})
  const seeds = new FallSeeds()
  const make = () => {
    const view = createFighter('rider', { ally: -1 })
    t.after(view.dispose)
    return view
  }
  const live = make()
  seeds.beginFrame(1, false, true)
  actor.strike('reverse')
  for (let i = 0; i < 25; i++) {
    actor.begin(STEP, false, true)
    actor.integrate(STEP)
    actor.measure(STEP)
    live.update(actor, STEP, actor.elapsed, seeds)
  }
  actor.impulse(2.4, 3.71, .87, 'sweep')
  actor.die('sweep')
  for (let i = 0; i <= 255; i++) {
    actor.elapsed = i * STEP
    live.update(actor, STEP, .2 + actor.elapsed, seeds)
  }
  live.root.updateMatrixWorld()
  for (let n = 0; n < 2; n++) {
    const replay = make()
    seeds.beginFrame(1, true, true)
    replay.update(actor, 0, 0, seeds)
    replay.root.updateMatrixWorld()
    assert.deepEqual(replay.bladeTip.matrixWorld.elements, live.bladeTip.matrixWorld.elements)
    assert.deepEqual(replay.bladeBase.matrixWorld.elements, live.bladeBase.matrixWorld.elements)
  }
})

function body(actor: Actor) {
  const rig = dress(new BufferGeometry(), new MeshStandardMaterial())
  const root = new Group()
  root.name = actor.kind
  root.add(rig.mesh)
  return rig
}

function snapshot({ mesh }: Rig) {
  return [mesh, ...mesh.skeleton.bones].map(b => ({
    name: b.name, position: b.position.toArray(), orientation: b.quaternion.toArray(),
    order: b.rotation.order, scale: b.scale.toArray(),
  }))
}

function interrupt(actor: Fighter, pose: Partial<Actor>) {
  const rig = body(actor)
  const motion = new Choreography(actor.kind), gait = new Locomotion(), cloth = new DrapeMotion()
  Object.assign(actor, pose, { vx: 1.63, vz: -3.2 })
  gait.advance(actor, STEP)
  const p = motion.update(actor, STEP, 3, gait.gait, gait.move, gait.run)
  animateBody(rig, p, gait, actor)
  articulate(rig, p, 3, gait.run)
  cloth.update(rig, 3, STEP, gait.speed, gait.lateral * gait.speed, gait.turn, p.tuck)
  actor.impulse(2.4, 3.71, .87, 'sweep')
  actor.die('sweep')
  return { rig, cloth }
}

test('a wrapped clip opens on the live interrupted roll and reverse grip, including the settled cloak', () => {
  const kinds: Kind[] = ['rider', 'rider', 'rider', 'captain', 'heavy', 'guard', 'guard', 'guard']
  const actors = kinds.map((kind, id) => new Fighter(id, kind, id, -id, .27, 'veteran', () => {}))
  const m: Match = { actors, player: actors[0], events: [], wave: 1, waves: 1, waveTime: 0,
    time: 0, status: 'playing', kills: 0, step() {} }
  const tape = new ReplayBuffer(), seeds = new FallSeeds()
  tape.reset(m)
  seeds.beginFrame(1, false, true)
  const victims = [
    { id: 1, age: 300, ...interrupt(actors[1], { action: 'roll', progress: .71, moveYaw: 1.7 }) },
    { id: 3, age: 42, ...interrupt(actors[3], { action: 'attack', attack: 'reverse', phase: 'active', phaseT: .43 }) },
  ]
  assert.ok(Math.abs(victims[0].rig.mesh.quaternion.w) < 1)
  const expected = victims.map(({ id, age, rig, cloth }) => {
    const actor = actors[id]
    seeds.capture(actor, rig)
    const fall = new Fall(rig, actor)
    for (let i = 1; i <= age; ++i) {
      fall.update(i * STEP)
      if (i * STEP < 2) cloth.update(rig, 3 + i * STEP, STEP, 0, 0, 0, 1)
    }
    seeds.capture(actor, rig) // Later renders must not replace the release pose.
    actor.vz = 0
    const pose = snapshot(rig)
    rig.mesh.skeleton.dispose()
    return pose
  })

  const before = Math.round(3.6 / STEP)
  for (let tick = -42; tick <= before; ++tick) {
    m.time = m.waveTime = (tick + 300) * STEP
    for (const { id, age } of victims) actors[id].elapsed = (age + tick) * STEP
    if (tick === before) {
      m.status = 'defeat'
      actors[0].die('thrust')
      m.events.push({ type: 'death', source: 4, target: 0, x: 0, z: 0, yaw: 0 })
    }
    tape.record(m)
  }
  for (let i = 0; i < 160; ++i) {
    m.events.length = 0
    tape.record(m)
  }

  for (let run = 0; run < 2; ++run) {
    const clip = tape.clip()!
    seeds.beginFrame(clip.match.wave, true, true)
    for (const [index, { id, age }] of victims.entries()) {
      const actor = clip.match.actors[id], rig = body(actor)
      assert.equal(actor.elapsed, age * STEP)
      assert.ok(seeds.restore(actor, rig))
      const fall = new Fall(rig, actor)
      fall.update(actor.elapsed)
      new DrapeMotion().update(rig, 0, 0, 0, 0, 0, 1)
      assert.deepEqual(snapshot(rig), expected[index])
      fall.update(actor.elapsed + STEP * .2)
      assert.deepEqual(snapshot(rig), expected[index])
      seeds.capture(actor, rig)
    }
    seeds.beginFrame(clip.match.wave, true, false)
    assert.equal(seeds.restore(actors[1], body(actors[1])), false)
  }
})

test('a new live wave or match drops old poses, including when rider IDs are reused', () => {
  const actor = new Fighter(2, 'rider', 0, 0, 0, 'veteran', () => {})
  const { rig } = interrupt(actor, { action: 'guard' })
  const seeds = new FallSeeds()
  for (const [wave, first] of [[1, true], [2, false]] as const) {
    seeds.beginFrame(1, false, true)
    seeds.capture(actor, rig)
    const fresh = body(actor)
    const untouched = snapshot(fresh)
    seeds.beginFrame(1, false, false)
    assert.equal(seeds.restore(actor, fresh), false)
    seeds.beginFrame(2, true, true)
    assert.equal(seeds.restore(actor, fresh), false)
    seeds.beginFrame(1, true, true)
    assert.equal(seeds.restore({ ...actor, kind: 'guard' }, fresh), false)
    assert.equal(seeds.restore({ ...actor, action: 'idle' }, fresh), false)
    assert.equal(seeds.restore({ ...actor, id: 1 }, fresh), false)
    assert.deepEqual(snapshot(fresh), untouched)
    assert.ok(seeds.restore(actor, fresh))
    assert.deepEqual(snapshot(fresh), snapshot(rig))
    seeds.beginFrame(wave, false, first)
    seeds.beginFrame(wave, true, true)
    assert.equal(seeds.restore(actor, body(actor)), false)
  }
})
