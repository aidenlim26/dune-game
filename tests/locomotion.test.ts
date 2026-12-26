import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferGeometry, MeshStandardMaterial, Vector3 } from 'three'
import { Fighter } from '../src/combat/fighter.ts'
import { Choreography } from '../src/fighters/choreography.ts'
import { animateBody, ankleY, Locomotion } from '../src/fighters/kinematics.ts'
import { dress } from '../src/fighters/tailor.ts'
import { STEP, type Kind } from '../src/shared.ts'

const up = new Vector3(0, 1, 0)
const rates = [30, 60, 120]

// Use the actual pose and IK pipeline with an empty costume. The controller
// integrates at 120 Hz, while plant, swing and pivot run at the display rate.
function makeRig(fps: number, kind: Kind = 'rider') {
  const actor = new Fighter(0, kind, 0, 0, 0, 'veteran', () => {})
  const rig = dress(new BufferGeometry(), new MeshStandardMaterial())
  const gait = new Locomotion(), motion = new Choreography(kind)
  const feet = [rig.joint.footL, rig.joint.footR]
  let time = 0
  const position = () => feet.map(boot => boot.position.clone().applyAxisAngle(up, actor.yaw)
    .add(new Vector3(actor.x, 0, actor.z)))
  function pose(dt: number) {
    time += dt
    const before = [actor.x, actor.z, actor.yaw, actor.vx, actor.vz]
    gait.advance(actor, dt)
    animateBody(rig, motion.update(actor, dt, time, gait.gait, gait.move, gait.run), gait, actor)
    assert.deepEqual([actor.x, actor.z, actor.yaw, actor.vx, actor.vz], before)
    return position()
  }
  function frame(vx = 0, vz = 0, yaw = 0) {
    for (let n = 0; n < 120 / fps; n++) {
      actor.begin(STEP, false, true)
      actor.yaw = yaw
      actor.sprinting = Math.hypot(vx, vz) > 5
      actor.velocity(vx, vz)
      actor.integrate(STEP)
      actor.measure(STEP)
    }
    return pose(1 / fps)
  }
  pose(0)
  return { actor, feet, frame, gait, position, pose }
}

test('a stationary flick keeps a support boot fixed and steps around it without crossing', () => {
  for (const fps of rates) for (const degrees of [-180, -90, -45, 45, 90, 180]) {
    const { frame, position, gait } = makeRig(fps)
    const facing = degrees * Math.PI / 180
    let last = position(), steps = 0
    for (let n = 0; n < fps * 0.8; n++) {
      const next = frame(0, 0, facing)
      const label = [fps, degrees, n].join(' ')
      const drift = Math.min(...next.map((p, i) => p.distanceTo(last[i])))
      assert.ok(drift < 0.002, label + ' both boots moved ' + drift)
      assert.ok(next[0].distanceTo(next[1]) > 0.22, label + ' crossed stance')
      assert.ok(Math.min(...next.map(p => p.y)) <= ankleY + 0.001, label + ' no support')
      if (Math.max(...next.map(p => p.y)) > ankleY + 0.015) steps++
      last = next
    }
    assert.ok(steps > 0)
    assert.ok(Math.abs(gait.pivot.head) < 0.01 && Math.abs(gait.pivot.hips) < 0.08)
    assert.ok(last.every(p => Math.abs(p.y - ankleY) < 0.001))
  }
})

test('ground contacts hold through the stride and the swinging toe clears the sand', () => {
  for (const fps of rates) for (const kind of ['rider', 'captain', 'heavy', 'guard'] as const) {
    for (const [vx, vz] of [[0, kind === 'rider' ? -7.15 : -3.55], [3, 0], [-2, 2], [0, 2.3]]) {
      const { feet, frame } = makeRig(fps, kind)
      let last = frame(vx, vz), planted = 0, support = 0, highest = 0
      for (let n = 0; n < fps * 1.8; n++) {
        const next = frame(vx, vz)
        for (let i = 0; i < feet.length; i++) {
          const boot = feet[i]
          const label = [fps, kind, vx, vz, n, i].join(' ')
          for (const z of [0.065, -0.213]) {
            const sole = new Vector3(0, -0.085, z).applyQuaternion(boot.quaternion).add(boot.position)
            assert.ok(sole.y >= -0.001, label + ' buried sole ' + sole.y)
          }
          highest = Math.max(highest, next[i].y - ankleY)
          if (n < fps * 0.5 || Math.max(next[i].y, last[i].y) > ankleY + 0.0001) continue
          support++
          if (next[i].distanceTo(last[i]) < 0.001) planted++
        }
        last = next
      }
      const label = [fps, kind, vx, vz, planted, support].join(' ')
      assert.ok(support > fps * 0.24 && planted / support > 0.86, label + ' stance slipped')
      assert.ok(highest > (vz < -5 ? 0.3 : 0.055), label + ' missing heel recovery')
    }
  }
})

test('starts, stops and reversals keep both feet separated at common display rates', () => {
  for (const fps of rates) for (const turn of [45, 90, 180]) {
    const { frame, pose, position } = makeRig(fps)
    let last = position()
    const angle = turn * Math.PI / 180
    for (const [vx, vz] of [[4.25, 0], [4.25 * Math.cos(angle), 4.25 * Math.sin(angle)], [0, 0]]) {
      for (let i = 0; i < Math.round(0.6 * fps); i++) {
        const next = frame(vx, vz)
        const label = [fps, turn, vx, vz, i].join(' ')
        assert.ok(next[0].distanceTo(next[1]) > 0.13, label + ' boots collided')
        const speed = Math.max(...next.map((p, j) => p.distanceTo(last[j]))) * fps
        assert.ok(speed < 13, label + ' boot snapped ' + speed)
        last = next
      }
    }
    assert.ok(last.every(p => Math.abs(p.y - ankleY) < 0.001))
    assert.ok(pose(0).every((p, i) => p.distanceTo(last[i]) < 1e-6))
  }
})

test('a stagger catches the impulse on one boot, transfers support and resets', () => {
  for (const fps of rates) for (const duration of [0.12, 0.24, 0.37, 0.67]) {
    for (let i = 0; i < 8; i++) {
      const { actor, frame, pose } = makeRig(fps, i % 2 ? 'guard' : 'rider')
      const facing = 1.16
      actor.yaw = facing
      for (let n = 0; n < fps * 0.7; n++) frame(0, 0, facing)
      const start = pose(0)
      const yaw = facing + i * Math.PI / 4
      const force = new Vector3(-Math.sin(yaw), 0, -Math.cos(yaw))
      actor.impulse(yaw, 2.5, 0.8)
      actor.stagger(duration)
      let step = 0, high = 0
      for (let n = 0; n < Math.ceil(fps * duration) + 3; n++) {
        const next = frame(0, 0, facing)
        const label = [fps, duration, i, n].join(' ')
        assert.ok(Math.min(...next.map(p => p.y)) <= ankleY + 0.001, label + ' no support')
        assert.ok(next[0].distanceTo(next[1]) > 0.26, label + ' crossed feet')
        if (actor.action === 'stagger') {
          const root = new Vector3(actor.x, 0, actor.z)
          high = Math.max(high, ...next.map(p => p.y - ankleY))
          step = Math.max(step, ...next.map((p, j) => p.clone().sub(root).sub(start[j]).dot(force)))
        } else {
          assert.ok(next.every(p => Math.abs(p.y - ankleY) < 0.001), label + ' stale step')
        }
      }
      assert.ok(step > 0.09 && high > 0.027, [fps, duration, i, step, high].join(' '))
    }
  }
})

test('a thrust lands before the rear foot gathers and the new cuts retain support', () => {
  for (const fps of rates) for (const attack of ['thrust', 'sweep', 'reverse', 'collar'] as const) {
    const { actor, frame } = makeRig(fps)
    actor.strike(attack)
    let front = false, rear = false, held = false
    let plant: Vector3 | undefined
    for (let n = 0; n <= fps; n++) {
      const [left, right] = frame()
      const label = [fps, attack, n].join(' ')
      assert.ok(Math.min(left.y, right.y) < ankleY + 0.001, label + ' lost support')
      if (actor.phase === 'windup') front ||= right.y > ankleY + 0.023
      if (actor.phase === 'active') {
        if (attack === 'thrust') rear ||= left.y > ankleY + 0.016 && right.y < ankleY + 0.001
        if (actor.phaseT >= 0.47) {
          if (plant) {
            assert.ok(plant.distanceTo(right) < 0.025, label + ' lost front plant')
            held = true
          }
          plant = right
        }
      }
    }
    assert.ok(front && held && (attack !== 'thrust' || rear), [fps, attack, front, held, rear].join(' '))
  }
})

test('emerging from the sand plants the lead boot before the rising edge clears the chest', () => {
  for (const fps of rates) {
    const { actor, frame } = makeRig(fps)
    actor.strike('rise')
    let planted: Vector3 | undefined
    for (let i = 0; i < fps; ++i) {
      const [, right] = frame()
      if (actor.phase !== 'active' || actor.phaseT < .48) continue
      planted ??= right
      assert.ok(Math.abs(right.y - ankleY) < .002, fps + ' Hz rising cut lost ground support')
      assert.ok(right.distanceTo(planted) < .012, fps + ' Hz rising cut dragged the planted ankle')
    }
    assert.ok(planted)
  }
})

test('successive fast spins settle without replaying old turns', () => {
  for (const fps of rates) {
    const { gait, frame } = makeRig(fps)
    for (let n = 0; n < fps; n++) {
      const angle = 8 * Math.PI * (n + 1) / fps
      frame(0, 0, Math.atan2(Math.sin(angle), Math.cos(angle)))
    }
    for (let n = 0; n < 0.75 * fps; n++) frame()
    assert.ok(Math.abs(gait.pivot.hips) < 0.1 && Math.abs(gait.pivot.head) < 0.01, String(fps))
  }
})
