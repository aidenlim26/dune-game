import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferGeometry, MeshStandardMaterial, Vector3 } from 'three'
import { Fighter } from '../src/combat/fighter.ts'
import { smooth } from '../src/combat/geometry.ts'
import { Pose } from '../src/fighters/choreography.ts'
import { animateBody, Locomotion } from '../src/fighters/kinematics.ts'
import { advance } from '../src/fighters/stance.ts'
import { dress } from '../src/fighters/tailor.ts'
import { STEP, type Kind } from '../src/shared.ts'

const kinds = ['guard', 'heavy', 'captain', 'rider'] as const

function line(kind: Kind) {
  // Use the actual war IDs but keep rank, speed and foot phase identical.
  const start = kind === 'rider' ? 1 : 12
  return Array.from({ length: kind === 'rider' ? 11 : 12 }, (_, i) =>
    new Fighter(start + i, kind, 0, 0, 0, 'veteran', () => {}, { rank: 1, hp: 100, force: 1 }))
}

function sample(actor: Fighter, time: number, gait: number) {
  const p = new Pose()
  advance(p, actor, gait, 1, 0, time)
  return p
}

function spread(values: number[]) {
  return Math.max(...values) - Math.min(...values)
}

for (const kind of kinds) {
  test(kind + ' soldiers vary their carry and glance independently of the marching foot', () => {
    const soldiers = line(kind)
    const guard = kind === 'guard'
    for (const level of guard ? [0, 1] : [0]) {
      for (const actor of soldiers) actor.level = level
      const poses = soldiers.map(a => sample(a, 0.21 + level, 2.3))
      assert.equal(spread(poses.map(p => p.hips.x)), 0, 'weight transfer left the foot cadence')
      assert.ok(spread(poses.map(p => p.torso.y)) > (guard ? 3 : 6), 'identical shoulders')
      assert.ok(spread(poses.map(p => p.flinch.y)) > (guard ? 5 : 12), 'identical gaze')
      assert.ok(spread(poses.map(p => p.knife.y - p.hips.y)) > (guard ? 0.03 : 0.055), 'identical grips')
      assert.ok(spread(poses.map(p => p.edge.y)) > (guard ? 2 : 7), 'identical blade angles')
      assert.ok(spread(poses.map(p => p.check.x)) > (guard ? 0.025 : 0.075), 'identical left hands')
      assert.ok(spread(poses.map(p => p.checkTurn)) > 0.15, 'rigid wrists')
    }
    // Compare opposite passing steps to rule out a fixed offset on one shared swing.
    const travel = soldiers.map(a => sample(a, 1.1, 1.2).knife.z - sample(a, 1.42, 1.2 + Math.PI).knife.z)
    assert.ok(spread(travel) > (guard ? 0.003 : 0.06), 'synchronised arm swing')
  })
}

test('replaying a march at an arbitrary time reproduces the pose and wraps the stride smoothly', () => {
  for (const kind of kinds) for (const a of line(kind)) {
    const p = sample(a, 0.37, 0)
    const later = sample(a, 1.1, Math.PI)
    assert.deepEqual(sample(a, 0.37, 0), p)
    assert.ok(later.flinch.distanceTo(p.flinch) > 0.01)
    const before = sample(a, 0.37 - STEP, 2 * Math.PI - 0.1)
    assert.ok(p.knife.distanceTo(before.knife) < 0.035 && p.check.distanceTo(before.check) < 0.035, kind)
    assert.ok(p.flinch.distanceTo(before.flinch) < 0.6 && p.edge.distanceTo(before.edge) < 3, kind)
  }
})

test('the marching arm keeps a bent elbow and both guard hands stay on the hilt', () => {
  const rig = dress(new BufferGeometry(), new MeshStandardMaterial())
  const { handR, handL, upperL, lowerL, wristL } = rig.joint
  const upper = new Vector3(), lower = new Vector3()
  for (const kind of kinds) for (const a of line(kind)) {
    const gait = new Locomotion()
    const pose = new Pose()
    for (let i = 0; i < 2 / STEP; i++) {
      const t = i * STEP
      a.level = kind === 'guard' ? smooth((t - 0.45) / 0.55) : 0
      a.vz = kind === 'guard' ? -1.7 - 0.55 * a.level : -3.2
      gait.advance(a, STEP)
      advance(pose, a, gait.gait, gait.move, gait.run, t)
      animateBody(rig, pose, gait, a)
      upper.subVectors(lowerL.position, upperL.position)
      lower.subVectors(wristL.position, lowerL.position)
      const bend = upper.angleTo(lower) * 180 / Math.PI
      assert.ok(bend > 25 && bend < 150, `${kind} ${a.id} at ${t}s bent its elbow ${bend}°`)
      if (kind === 'guard') {
        const gap = handL.position.distanceTo(handR.position)
        assert.ok(gap > 0.12 && gap < 0.17, `lost support on guard ${a.id} at ${t}s`)
      }
    }
  }
})
