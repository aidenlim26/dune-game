import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createFighter } from '../src/fighters/index.ts'
import { probeRecovery, type Crossing } from '../tools/contact/recovery.ts'

const wardrobe = [createFighter('captain'), createFighter('rider')]
after(() => { for (const view of wardrobe) view.dispose() })

// Gauntlet 28, wave 8. The captain crosses the empty side of the stance
// as the rider turns away from a high cut. Units are metres and radians.
const crossing: Crossing = { range: 1.538, facing: 0.997, recovery: 0.298, moving: true }

test('the captain cannot damage the empty side of a turning high cut', () => {
  for (const range of [1.45, 1.538, 1.62]) {
    const result = probeRecovery({ ...crossing, range })
    assert.ok(result.minimum > 0.09, 'expected the blade to clear the rider during the entire swing')
    assert.equal(result.hit, null, 'registered a hit across ' + result.minimum + ' m of air')
  }
})

test('a close cut and a strike on the exposed shoulder still hit for normal damage', () => {
  for (const [range, facing] of [[1.25, 0.997], [1.3, 0.997], [1.538, -1], [1.72, -1]]) {
    const result = probeRecovery({ ...crossing, range, facing })
    assert.ok(result.minimum <= 0.021)
    assert.ok(result.hit, 'missed the exposed shoulder at ' + range + ' m')
    assert.ok(result.hit.gap <= 0.021)
    assert.ok(result.hit.origin <= 0.001)
    assert.equal(result.hit.damage, 27)
  }
})

test('the shoulder returns to the original line as the wrist recovers', () => {
  for (const recovery of [0.57, 0.83]) {
    const result = probeRecovery({ ...crossing, recovery })
    assert.ok(result.hit && result.hit.gap <= 0.021)
    assert.equal(result.hit.frame, 0)
  }
})

test('a heavy catches the extended forearm and glove outside the returning shoulder', () => {
  for (const [facing, recovery] of [[-1.5, 0.57], [-0.5, 0.298], [0.5, 0.83], [1.5, 0.83]]) {
    const result = probeRecovery({ ...crossing, range: 1.72, facing, recovery })
    assert.ok(result.minimum <= 0.021)
    assert.ok(result.hit && result.hit.gap <= 0.021, 'missed an exposed limb at facing ' + facing)
    assert.ok(result.hit.origin <= 0.001)
    assert.equal(result.hit.damage, 27)
  }
})

test('a thrust clearing a turning torso cannot hit its old stance', () => {
  for (const against of ['collar', 'sweep'] as const) {
    const result = probeRecovery({
      against, range: 1.6, facing: 0.6, bearing: -0.1, progress: against === 'collar' ? 0.06 : 0.7,
    })
    assert.ok(result.minimum > 0.1)
    assert.equal(result.hit, null)
  }
})

test('a crossing thrust can reach the back shoulder of a low sweep on the way out', () => {
  const result = probeRecovery({ against: 'sweep', range: 1.25, facing: 1.2, bearing: -0.1, progress: 0.7 })
  assert.ok(result.hit && result.hit.gap <= 0.021)
  assert.ok(result.hit.frame > 0, 'thrust struck before the rear shoulder rotated through the point')
  assert.ok(result.hit.origin <= 0.001)
})
