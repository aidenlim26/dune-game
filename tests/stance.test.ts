import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { Vector3 } from 'three'
import { Fighter } from '../src/combat/fighter.ts'
import { smooth } from '../src/combat/geometry.ts'
import { BLADE, bladePose } from '../src/combat/path.ts'
import { Choreography } from '../src/fighters/choreography.ts'
import { createFighter } from '../src/fighters/index.ts'
import { STEP, type Kind, type Rank } from '../src/shared.ts'

const kinds = ['guard', 'heavy', 'captain', 'rider'] as const
const cached = kinds.map(kind => createFighter(kind))
after(() => { for (const view of cached) view.dispose() })

function soldier(kind: Kind, rank: Rank = 0) {
  const actor = new Fighter(5, kind, 0, 0, 0, 'veteran', () => {}, { rank, hp: 100, force: 1 })
  const view = createFighter(kind, { rank })
  const joint = (name: string) => view.root.getObjectByName(name)!
  const at = (name: string) => joint(name).position.clone()
  const blade = () => new Vector3(0, 1, 0).applyQuaternion(joint('weapon').quaternion)
  actor.drill = 1
  let time = 0
  function frame(level: number, speed = 2.25) {
    actor.level = level
    time += STEP
    actor.begin(STEP, false, true)
    actor.velocity(0, -speed)
    actor.integrate(STEP)
    actor.measure(STEP)
    view.update(actor, STEP, time)
  }
  return { actor, view, frame, joint, at, blade }
}

test('Ivory Legion advances upright, lowers its centre and levels the blade by the face', () => {
  for (const rank of [0, 1, 2] as const) {
    const { view, frame, at, blade, joint } = soldier('guard', rank)
    try {
      for (let i = 0; i < 54; i++) frame(0, 1.7)
      const start = at('hips'), grip = at('handR')
      const elbows = at('lowerR').distanceTo(at('lowerL'))
      assert.ok(blade().y > 0.965, 'carry a vertical blade')
      assert.ok(grip.y > 1.24 && Math.abs(grip.x) < 0.155, 'centre the hands above the belt')
      let last = blade()
      const arms = ['lowerL', 'lowerR', 'upperL', 'upperR'].map(joint)
      const previous = arms.map(b => b.quaternion.clone())
      for (let i = 1; i <= 66; i++) {
        const level = smooth(i / 66)
        frame(level, 1.7 + 0.55 * level)
        const gap = at('handR').distanceTo(at('handL'))
        assert.ok(gap > 0.06 && gap < 0.189, 'the supporting hand lost the hilt at ' + i)
        assert.ok(blade().angleTo(last) < 0.084, 'blade jumped on frame ' + i)
        last = blade()
        for (const [j, arm] of arms.entries()) {
          assert.ok(previous[j].angleTo(arm.quaternion) < 0.164, arm.name + ' turned too fast on frame ' + i)
          previous[j].copy(arm.quaternion)
        }
      }
      assert.ok(at('hips').y < start.y - 0.066, 'bend both knees on approach')
      assert.ok(at('lowerR').distanceTo(at('lowerL')) > elbows + 0.13, 'bring the elbows out')
      assert.ok(at('lowerR').y > 1.22, 'lift the leading elbow')
      assert.ok(at('handR').distanceTo(at('head')) < 0.54 && at('handR').y > 1.28)
      assert.ok(blade().z < -0.98 && Math.abs(blade().y) < 0.1, 'level the point toward the enemy')
    } finally {
      view.dispose()
    }
  }
})

test('each army carries a different point and changes height on the approach', () => {
  for (const kind of kinds) {
    const { view, frame, at, blade } = soldier(kind, 1)
    try {
      for (let i = 0; i < 80; i++) frame(1)
      let low = Infinity, high = 0
      for (let i = 0; i < 90; i++) {
        frame(1)
        const h = at('handR')
        high = Math.max(high, h.y)
        low = Math.min(low, h.y)
        if (kind === 'heavy') {
          assert.ok(h.x > 0.307 && h.y < 1.04 && blade().x < -0.21 && blade().y > 0)
        } else if (kind === 'captain') {
          assert.ok(h.x > 0.36 && h.y > 1.423 && blade().y > 0.76 && blade().x > 0.116)
        } else if (kind === 'rider') {
          assert.ok(at('hips').y < 0.8 && h.y < 1.11 && blade().x > 0.21)
        } else {
          assert.ok(h.y > 1.31 && blade().z < -0.975)
        }
      }
      assert.ok(high - low > 0.025, kind + ' has a rigid carry')
    } finally {
      view.dispose()
    }
  }
})

test('the draw begins at the marching wrist and returns to the combat path before contact', () => {
  const attacks = { guard: 'thrust', heavy: 'overhead', captain: 'collar', rider: 'reverse' } as const
  for (const kind of kinds) {
    const { actor, view, frame, at, blade } = soldier(kind, 2)
    try {
      for (let i = 0; i < 120; i++) frame(1)
      const before = at('handR')
      const direction = blade()
      const attack = attacks[kind]
      actor.strike(attack)
      view.update(actor, 0, 1)
      assert.ok(before.distanceTo(at('handR')) < 0.006, kind + ' lost its previous grip')
      assert.ok(direction.angleTo(blade()) < 0.02, kind + ' snapped into the draw')
      let contacts = 0
      for (let i = 0; i < 160; i++) {
        actor.drill = Math.max(0, 1 - i * STEP * 6)
        frame(1, 0)
        if (actor.phase !== 'active') continue
        const { x, y, z, yaw, elevation } = bladePose(attack, actor.phaseT, BLADE[kind].length)
        const angle = elevation * Math.PI / 180
        const axis = new Vector3(-Math.sin(yaw) * Math.cos(angle), Math.sin(angle), -Math.cos(yaw) * Math.cos(angle))
        assert.ok(at('handR').distanceTo(new Vector3(x, y, z)) < 0.002, attack + ' grip')
        assert.ok(blade().angleTo(axis) < 0.002, attack + ' edge')
        contacts++
      }
      assert.ok(contacts > 8)
    } finally {
      view.dispose()
    }
  }
})

test('an absent rank or zero drill keeps the solo and squad animations intact', () => {
  for (const kind of kinds) {
    const base = new Fighter(1, kind, 0, 0, 0, 'veteran', () => {})
    const sample = (props: { drill?: number, rank?: Rank, level?: number }) =>
      new Choreography(kind).update({ ...base, ...props }, STEP, 1.1, 2.1, 0.72, 0.1)
    assert.deepEqual(sample({ drill: 1, level: 1 }), sample({}))
    assert.deepEqual(sample({ rank: 1, drill: 0, level: 1 }), sample({}))
  }
})

test('army portraits preview each advance, while duel portraits keep their own ready poses', () => {
  for (const kind of ['guard', 'heavy', 'captain'] as const) {
    const base = new Fighter(1, kind, 0, 0, 0, 'veteran', () => {})
    const sample = (portrait: boolean, level: number, drill: number) =>
      new Choreography(kind, portrait).update({ ...base, rank: 1, drill, level }, STEP, 0.7, 0, 0, 0)
    for (const level of [0, 0.5, 1]) {
      const portrait = sample(true, level, 1)
      const field = sample(false, level, 1)
      assert.ok(portrait.knife.distanceTo(field.knife) < 1e-6)
      assert.ok(portrait.edge.distanceTo(field.edge) < 1e-6)
      assert.ok(portrait.knife.distanceTo(sample(true, level, 0).knife) > 0.1)
    }
  }
})
