import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { resolve, separate } from '../src/combat/contact.ts'
import { Fighter } from '../src/combat/fighter.ts'
import { createFighter } from '../src/fighters/index.ts'
import { STEP, type CombatEvent } from '../src/shared.ts'
import { probe } from '../tools/contact/measure.ts'

const rider = createFighter('rider'), guard = createFighter('guard')
after(() => { rider.dispose(); guard.dispose() })

// At release the attacker has advanced about 6 cm. Keep the target level
// with the hips so that only the opening, shin-height arc can reach it.
function flank(x: number) {
  return probe({ attacker: 'rider', defender: 'guard', move: 'rise', defense: 'open',
    range: Math.hypot(x, 0.06), angle: Math.atan2(-x, 0.06) })
}

test('an upswing that clears the rear shin cannot hit an empty shoulder silhouette', () => {
  for (const x of [1.4, 1.46, 1.484]) {
    const trial = flank(x)
    assert.ok(trial.minCm > 5, 'fixture should clear both legs throughout the release')
    assert.equal(trial.event, 'miss', 'air hit across a ' + trial.minCm + ' cm gap')
  }
})

test('nearby shins still take a rising cut and the effect follows the blade at the leg', () => {
  for (const x of [1.10, 1.20, 1.25, 1.32]) {
    const trial = flank(x)
    assert.equal(trial.event, 'hit')
    assert.equal(trial.part, 'shinR')
    assert.equal(trial.lateMs, 0)
    assert.ok(trial.renderedCm !== null && trial.renderedCm <= 2.1)
    assert.ok(trial.originCm !== null && trial.originCm <= 0.1)
    assert.ok(trial.surfaceCm !== null && trial.surfaceCm <= 6,
      'effect was ' + trial.surfaceCm + ' cm from the struck leg')
  }
})

test('the lead leg may reach past the chest and a later step may catch the trailing leg', () => {
  for (const [degrees, range] of [[-98, 0.9], [-78, 1.45], [-74, 1.5], [-74, 1.55], [-70, 1.55], [-62, 1.55]]) {
    const trial = probe({ attacker: 'rider', defender: 'guard', move: 'rise', defense: 'open',
      angle: degrees * Math.PI / 180, range })
    assert.ok(trial.minCm <= 2.1)
    assert.equal(trial.event, 'hit', 'missed a planted leg at ' + degrees + '°, ' + range + ' m')
    assert.ok(trial.renderedCm !== null && trial.renderedCm <= 2.1)
  }
})

test('an ambush can cleave a close moving flank before the captain, but spares a retreating flank', () => {
  for (const x of [1.2, 1.43]) {
    const hits: number[] = []
    const emit = (e: CombatEvent) => { if (e.type === 'hit') hits.push(e.target!) }
    const source = new Fighter(0, 'rider', 0, 0, 0, 'recruit', emit)
    const captain = new Fighter(1, 'captain', 0, -1.3, Math.PI, 'recruit', emit)
    const flank = new Fighter(2, 'guard', x, -0.06, Math.PI / 2 - 0.035, 'recruit', emit)
    const actors = [source, captain, flank]
    source.strike('rise')
    for (let tick = 0; tick < 45; ++tick) {
      for (const a of actors) {
        a.begin(STEP, false, true)
        if (a === flank && a.hp) a.velocity(0.56, 0)
        a.integrate(STEP)
      }
      separate(actors)
      for (const a of actors) a.measure(STEP)
      resolve(actors, emit)
    }
    assert.deepEqual(hits, x === 1.2 ? [2, 1] : [1])
    assert.equal(flank.hp, x === 1.2 ? 0 : flank.maxHp)
  }
})
