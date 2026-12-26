import test from 'node:test'
import assert from 'node:assert/strict'
import { arcTouches, heading, move, steer } from '../src/combat/geometry.ts'
import { bladeReach, bladeYaw, MOVES } from '../src/combat/moves.ts'
import { BLADE, bladePose } from '../src/combat/path.ts'

function close(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`)
}

test('a left turn is positive yaw and diagonal inputs retain the single-axis speed', () => {
  const directions = [[0, 1, 0, -1], [1, 0, 1, 0], [-1, 0, -1, 0], [0, -1, 0, 1]]
  for (const [right, forward, x, z] of directions) {
    const m = move(right, forward, 0)
    close(m.x, x)
    close(m.z, z)
    const turned = move(right, forward, Math.PI / 2)
    close(turned.x, z)
    close(turned.z, -x)
  }
  close(heading(-1, 0), Math.PI / 2)
  for (let i = -3; i <= 3; ++i) {
    const m = move(1, 1, i)
    close(Math.hypot(m.x, m.z), 1)
    close(Math.sin(heading(m.x, m.z) - i), -Math.SQRT1_2)
  }
  const slow = move(0.2, 0.4, 1)
  close(Math.hypot(slow.x, slow.z), Math.hypot(0.2, 0.4))
})

test('turning and sword arcs cross the ±π seam on the short path', () => {
  close(steer(3.1, -3, 0.1), 3.2)
  close(steer(-3.1, 3, 0.1), -3.2)
  assert.equal(arcTouches(0, 1, 3.0, -3.0, 1.0, 0.01), true)
  assert.equal(arcTouches(0, -1, 3.0, -3.0, 1.0, 0.01), false)
})

test('a sweep hits between sampled points and only within the tip radius', () => {
  // Neither endpoint touches. Mid-arc crosses a narrow target.
  assert.ok(arcTouches(0, -1.3, -0.6, 0.6, 1.3, 0.05))
  assert.ok(arcTouches(0, -1.3, 0.6, -0.6, 1.3, 0.05))
  assert.ok(arcTouches(0, -1.49, 0, 0, 1.2, 0.30))
  assert.equal(arcTouches(0, -1.51, 0, 0, 1.2, 0.30), false)
  assert.equal(arcTouches(0.28, -1.4, 0, 0, 1.2, 0.30), false)
  assert.equal(arcTouches(0.28, -1.2, 0, 0, 1.2, 0.30), true)
  assert.equal(arcTouches(0, 0.7, -1.25, 1.25, 1.2, 0.30), false)
})

test('every cutting path tracks its collision sweep throughout release on all four rigs', () => {
  for (const attack of ['cut', 'backcut', 'sweep', 'collar', 'reverse', 'rise', 'heavy'] as const) {
    for (const { length } of Object.values(BLADE)) {
      let previous = bladeYaw(MOVES[attack], 0)
      for (let frame = 0; frame <= 100; ++frame) {
        const t = frame / 100
        const pose = bladePose(attack, t, length)
        const shaft = Math.cos(pose.elevation * Math.PI / 180) * length
        const x = pose.x - Math.sin(pose.yaw) * shaft
        const z = pose.z - Math.cos(pose.yaw) * shaft
        const yaw = bladeYaw(MOVES[attack], t)
        assert.ok((yaw - previous) * MOVES[attack].sweep >= 0, 'reversed arc for ' + attack)
        assert.ok(Math.abs(heading(x, z) - yaw) < 0.03, 'horizontal aim diverged on ' + attack)
        assert.ok(Math.abs(Math.hypot(x, z) - bladeReach(attack, t)) < 0.001, 'reach drifted on ' + attack)
        previous = yaw
      }
    }
  }
})

test('reverse, low sweep and collar techniques cross the centre at different anatomical heights', () => {
  const wrist = bladePose('reverse', 0.42, BLADE.rider.length)
  assert.ok(wrist.elevation < -35 && wrist.y > 1.45 && wrist.z < -0.58)
  const low = bladePose('sweep', 0.42, BLADE.rider.length)
  const high = bladePose('collar', 0.42, BLADE.rider.length)
  assert.ok(low.y < 1 && high.y > 1.47)
  assert.ok(Math.abs(low.elevation) < 3 && Math.abs(high.elevation) < 3)
})
