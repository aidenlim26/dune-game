import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { type BufferGeometry, MeshStandardMaterial, SkinnedMesh } from 'three'
import { Fighter } from '../src/combat/fighter.ts'
import { createFighter } from '../src/fighters/index.ts'
import { STEP, type Kind } from '../src/shared.ts'

function figure(t: TestContext, ally?: -1 | 1, kind: Kind = 'rider') {
  const view = createFighter(kind, { ally })
  t.after(view.dispose)
  assert.equal(view.root.children.length, 1)
  const body = view.root.children[0]
  assert.ok(body instanceof SkinnedMesh && body.material instanceof MeshStandardMaterial)
  const geometry: BufferGeometry = body.geometry
  return { ...view, body, geometry, material: body.material }
}

test('both wings use the rider mesh and shader, with team colours on the moving cloth and arms only', t => {
  const player = figure(t)
  const original = player.geometry.getAttribute('color').array.slice()
  const left = figure(t, -1), right = figure(t, 1)
  assert.ok(player.viewModel && player.viewTip && player.viewBase)
  for (const wing of [left, right]) {
    assert.ok(!wing.viewModel && !wing.viewTip && !wing.viewBase, 'AI riders need no camera rig')
    assert.equal(wing.material.customProgramCacheKey(), player.material.customProgramCacheKey())
    assert.equal(wing.material.map!.source, player.material.map!.source)
    assert.equal(wing.material.normalMap!.source, player.material.normalMap!.source)
    assert.deepEqual(wing.geometry.index!.array, player.geometry.index!.array)
    for (const [name, attribute] of Object.entries(player.geometry.attributes)) {
      if (name !== 'color') assert.deepEqual(wing.geometry.getAttribute(name).array, attribute.array, name)
    }
    const { color, skinIndex, finish } = wing.geometry.attributes
    const changed = new Map<string, number>()
    let cool = 0, warm = 0
    for (let i = 0; i < color.count; i++) {
      if (color.getX(i) === original[i * 3] && color.getY(i) === original[i * 3 + 1]
        && color.getZ(i) === original[i * 3 + 2]) continue
      const name = wing.body.skeleton.bones[skinIndex.getX(i)].name.replace(/\d$/, '')
      assert.ok(finish.getX(i) >= .76, name + ' changed a nonwoven surface')
      assert.match(name, /^(cloth|tail|head|chest|upperL|upperR)$/)
      changed.set(name, (changed.get(name) ?? 0) + 1)
      if (name === 'cloth') {
        if (color.getY(i) > color.getX(i)) cool++
        else warm++
      }
      if (name.startsWith('upper')) assert.ok(color.getY(i) > color.getX(i), 'lost turquoise armband')
    }
    for (const name of ['cloth', 'tail', 'chest', 'upperL', 'upperR']) {
      assert.ok((changed.get(name) ?? 0) > 50, name + ' lost its team colours')
    }
    assert.ok(warm > 100 && cool > warm * 2, 'expected pale stripes across a cool cloak')
    assert.ok(color.array.every(v => Number.isFinite(v) && v >= 0))
  }
  assert.notDeepEqual(left.geometry.getAttribute('color').array, right.geometry.getAttribute('color').array)
  assert.deepEqual(player.geometry.getAttribute('color').array, original)
  t.diagnostic(`${player.geometry.getAttribute('position').count} vertices, ${player.geometry.index!.count / 3} triangles per body`)
})

test('a cold wing shares resources only with its own side and releases them once on the last disposal', t => {
  const first = figure(t, 1), second = figure(t, 1)
  const player = figure(t), other = figure(t, -1)
  assert.ok(!first.viewModel && player.viewModel)
  assert.equal(first.geometry, second.geometry)
  assert.equal(first.material, second.material)
  assert.notEqual(first.body.skeleton, second.body.skeleton)
  for (const neighbour of [player, other]) {
    assert.notEqual(first.geometry, neighbour.geometry)
    assert.notEqual(first.material, neighbour.material)
    assert.notEqual(first.material.map, neighbour.material.map)
  }
  const counts = [first, player, other].map(view => {
    const count = { released: 0 }
    for (const resource of [view.geometry, view.material, view.material.map!, view.material.normalMap!]) {
      resource.addEventListener('dispose', () => ++count.released)
    }
    return count
  })
  first.body.skeleton.computeBoneTexture()
  second.body.skeleton.computeBoneTexture()
  first.dispose()
  first.dispose()
  assert.equal(first.body.skeleton.boneTexture, null)
  assert.ok(second.body.skeleton.boneTexture)
  assert.equal(counts[0].released, 0)
  second.dispose()
  second.dispose()
  assert.equal(second.body.skeleton.boneTexture, null)
  assert.deepEqual(counts.map(c => c.released), [4, 0, 0])
  const again = figure(t, 1)
  assert.notEqual(again.geometry, first.geometry)
  assert.deepEqual(again.geometry.getAttribute('color').array, first.geometry.getAttribute('color').array)
  player.dispose()
  other.dispose()
  assert.deepEqual(counts.map(c => c.released), [4, 4, 4])
})

test('a wing option has no effect on a defender', t => {
  const captain = figure(t, undefined, 'captain'), same = figure(t, -1, 'captain')
  assert.equal(captain.geometry, same.geometry)
  assert.equal(captain.material, same.material)
})

test('cloth moves independently while the same 120 Hz strike keeps the same grip and tip', t => {
  const player = figure(t), left = figure(t, -1), right = figure(t, 1)
  const actor = new Fighter(1, 'rider', 0, 0, 0, 'veteran', () => {})
  actor.strike('cut')
  let active = false
  for (let tick = 0; tick < 90; tick++) {
    actor.begin(STEP, false, true)
    actor.integrate(STEP)
    actor.measure(STEP)
    active ||= actor.phase === 'active'
    for (const view of [player, left, right]) {
      view.update(actor, STEP, tick * STEP)
      view.root.updateMatrixWorld(true)
      assert.deepEqual(view.bladeBase.matrixWorld.elements, player.bladeBase.matrixWorld.elements)
      assert.deepEqual(view.bladeTip.matrixWorld.elements, player.bladeTip.matrixWorld.elements)
    }
  }
  assert.ok(active)
  for (const joint of ['cloth5', 'tail5']) {
    const a = left.body.skeleton.getBoneByName(joint)!, b = right.body.skeleton.getBoneByName(joint)!
    assert.ok(a.quaternion.angleTo(b.quaternion) > .001, joint + ' moves in lockstep')
  }
})
