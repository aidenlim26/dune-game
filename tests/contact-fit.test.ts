import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createFighter } from '../src/fighters/index.ts'
import type { Kind } from '../src/shared.ts'
import { probe } from '../tools/contact/measure.ts'

// Fixed physical fixtures. Recomputing these distances from move tuning
// would let a shorter attack evade the regression by moving its target.
const nearTip = 1.799
const beyondTip = 1.885
const kinds = ['rider', 'guard', 'heavy', 'captain'] as const
const wardrobe = kinds.map(kind => createFighter(kind))
after(() => { for (const view of wardrobe) view.dispose() })

test('the short blade still catches armour when the fighters are chest to chest', () => {
  for (const move of ['heavy', 'sweep', 'collar', 'rise'] as const) {
    const hit = probe({ attacker: 'rider', defender: 'guard', move, range: 1.1, angle: 0, defense: 'open' })
    assert.equal(hit.event, 'hit')
    assert.notEqual(hit.lateMs, null, move + ' passed beyond the chest')
    assert.ok(hit.originCm !== null && hit.originCm <= .1, move + ' detached the impact from the knife')
  }
})

function cut(attacker: Kind, range: number, defense: 'open' | 'guard' | 'parry', angle = 0) {
  const defender = attacker === 'rider' ? 'guard' : 'rider'
  return probe({ attacker, defender, move: 'cut', range, angle, defense })
}

for (const kind of kinds) {
  test(kind + ' cut reaches the torso near maximum range on the impact frame', () => {
    const hit = cut(kind, nearTip, 'open')
    assert.equal(hit.event, 'hit')
    assert.equal(hit.sign, true)
    assert.notEqual(hit.lateMs, null, kind + ' blade missed the defender through the whole release')
    assert.ok(hit.renderedCm !== null && hit.renderedCm <= 2.1,
      kind + ' blade was ' + hit.renderedCm + ' cm clear of the mesh at impact')
    assert.ok(hit.originCm !== null && hit.originCm <= 0.1, 'effect detached from the attacking blade')
  })
}

test('close variations in range and direction still produce a visible touch within one tick', () => {
  for (const kind of ['rider', 'guard'] as const) {
    for (const range of [1.765, 1.78, 1.81]) {
      for (const angle of [0, 0.18]) {
        const hit = cut(kind, range, 'open', angle)
        const where = kind + ' at ' + range + ' m, ' + angle + ' radians'
        assert.equal(hit.event, 'hit', where)
        assert.ok(hit.lateMs !== null && Math.abs(hit.lateMs) <= 8.4, where + ' missed the contact tick')
      }
    }
  }
})

test('the edge-of-reach correction preserves the miss, block and parry boundaries', () => {
  for (const kind of ['rider', 'guard'] as const) {
    assert.equal(cut(kind, beyondTip, 'open').event, 'miss')
    for (const defense of ['guard', 'parry'] as const) {
      const result = cut(kind, nearTip, defense)
      assert.equal(result.event, defense === 'guard' ? 'block' : 'parry')
      assert.ok(result.renderedCm !== null && result.renderedCm <= 0.1,
        kind + ' missed the defending blade by ' + result.renderedCm + ' cm')
    }
  }
})
