import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { profiles } from '../tools/contact/profiles.ts'
import { turns } from '../src/combat/turns.ts'

test('the baked turning hit zones still follow the current shoulder, elbow and glove rig', () => {
  const code = readFileSync(new URL('../src/combat/turns.ts', import.meta.url), 'utf8')
  assert.ok(code === profiles(), 'Run node --import tsx tools/contact/profiles.ts after changing an attack pose')
  for (const [kind, actions] of Object.entries(turns)) for (const [attack, frames] of Object.entries(actions)) {
    assert.equal(frames.length, 37, kind + ' ' + attack + ' needs three complete phases')
    for (const frame of frames) {
      assert.equal(frame.length, 36)
      assert.ok(frame.every(Number.isSafeInteger), 'positions must use integer millimetres')
    }
  }
})
