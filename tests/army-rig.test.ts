import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SkinnedMesh } from 'three'
import { createFighter } from '../src/fighters/index.ts'
import { PoseTrack } from '../src/play/pose.ts'
import { createMatch } from '../src/combat/index.ts'

test('a marching soldier keeps rank and interpolated drill in a detached pose', () => {
  const f = createMatch('war', 'veteran', 23, 'heavy').actors[12]
  f.drill = .9
  f.level = .1
  const track = new PoseTrack(f)
  f.drill = .5
  f.level = .5
  const sampled = track.sample(f, .25)
  assert.equal(sampled.rank, f.rank)
  assert.equal(sampled.level, .2)
  assert.equal(sampled.drill, .8)
  assert.equal(f.drill, .5)
})

test('changing detail preserves a soldier’s insignia, skin, blade and the lifetime of other uniforms', t => {
  const base = createFighter('guard', { portrait: true })
  const a = createFighter('guard', { rank: 2 })
  const b = createFighter('guard', { rank: 2 })
  t.after(() => { a.dispose(); b.dispose(); base.dispose() })
  const original = base.root.children[0]
  const close = a.root.children[0]
  const other = b.root.children[0]
  assert.ok(original instanceof SkinnedMesh && close instanceof SkinnedMesh && other instanceof SkinnedMesh)
  const near = close.geometry
  assert.equal(near, other.geometry)
  assert.ok(near !== original.geometry)
  assert.notDeepEqual(near.attributes.color.array, original.geometry.attributes.color.array)
  const rig = close.skeleton
  let released = 0
  near.addEventListener('dispose', () => ++released)
  a.setDistant(true)
  const far = close.geometry
  far.addEventListener('dispose', () => ++released)
  assert.ok(far !== near)
  assert.ok(far.index!.count < near.index!.count * .75)
  assert.equal(close.skeleton, rig)
  assert.equal(far.attributes.color, near.attributes.color)
  assert.equal(far.attributes.skinWeight, near.attributes.skinWeight)
  assert.equal(other.geometry, near)
  b.setDistant(true)
  assert.equal(other.geometry, far)
  a.setDistant(false)
  assert.equal(close.geometry, near)
  a.dispose()
  assert.equal(released, 0)
  b.dispose()
  assert.equal(released, 2)
})
