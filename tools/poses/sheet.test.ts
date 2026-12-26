import assert from 'node:assert/strict'
import { test } from 'node:test'
import { studyRows } from './sheet.ts'
import { groups, kinds, record, reviewFrame } from './timeline.ts'

test('sheet commands retain the original sheet and select every attack', () => {
  assert.deepEqual(studyRows('rider').map(row => row.take.id), ['cut', 'backcut', 'roll', 'dead', 'dead'])
  assert.deepEqual(studyRows('guard', 'strikes').map(row => row.take.id), groups.Strikes)
  for (const clip of groups.Strikes) {
    const rows = studyRows('rider', clip)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].strike?.attack, clip)
  }
  assert.throws(() => studyRows('rider', 'unknown'), /Choose strikes/)
})

test('each row captures a distinct contact and the change of grip or charge', () => {
  for (const kind of kinds) for (const id of ['flurry', 'charge', 'chain'] as const) {
    const rows = studyRows(kind, id)
    const take = rows[0].take
    assert.equal(rows.length, 3)
    for (const [j, row] of rows.entries()) {
      assert.equal(row.take, take)
      assert.equal(row.frames.length, 6)
      assert.equal(row.frames[3], take.contacts[j])
      assert.deepEqual(row.frames, [...new Set(row.frames)].sort((a, b) => a - b))
      assert.ok(row.frames.every(i => i >= row.strike!.start && i < row.strike!.end))
      if (row.strike?.charge !== undefined) assert.equal(row.frames[1], row.strike.charge)
    }
  }
})

test('impact links are one-based and explicit zero-based frames override them', () => {
  const take = record('rider', 'flurry')
  const select = (query: string) => reviewFrame(take, new URLSearchParams(query))
  assert.equal(select('impact=2'), take.contacts[1])
  assert.equal(select('impact=3&frame=0'), 0)
  for (const invalid of ['impact=0', 'impact=4', 'impact=1.5', 'impact=NaN', '']) {
    assert.equal(select(invalid), undefined)
  }
})
