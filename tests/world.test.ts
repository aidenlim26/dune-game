import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { RADIUS } from '../src/shared.ts'
import { canStage, groundHeight, SUN_DIR } from '../src/world/index.ts'
import { groundGeometry, standards } from '../src/world/field.ts'
import { lightField, MAP_WIDTH } from '../src/world/horizon.ts'
import { bannerGeometry } from '../src/world/keep.ts'

test('the whole combat floor matches the simulation, with no flipped terrain faces', () => {
  for (let step = 0; step < 96; step++) {
    const angle = Math.PI * 2 * step / 96
    for (let d = 0; d <= RADIUS; d += 0.25) {
      const y = groundHeight(d * Math.cos(angle), d * Math.sin(angle))
      assert.ok(Math.abs(y) < 1e-8, 'the actor feet need a level floor')
    }
  }
  const g = groundGeometry()
  const p = g.getAttribute('position')
  const normals = g.getAttribute('normal')
  const indices = g.getIndex()
  assert.ok(indices)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i)
    assert.ok(Math.abs(p.getY(i) - groundHeight(x, z)) < 0.0001)
    assert.ok(normals.getY(i) > 0, 'terrain must face up even along the join between rings')
  }
  for (let i = 0; i < indices.count; i += 3) {
    const a = indices.getX(i), b = indices.getX(i + 1), c = indices.getX(i + 2)
    const dy = (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a))
      - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a))
    assert.ok(dy > 0, 'the floor must be visible from above')
  }
  g.dispose()
})

test('background characters have walkable ground and avoid poles, rocks and the playable ring', () => {
  for (const [x, z] of [[0, -25], [11, -29], [0, 27], [-18, 18], [25, 0]]) {
    assert.equal(canStage(x, z), true)
  }
  for (const [x, z] of standards) assert.equal(canStage(x, z), false)
  for (const [x, z] of [[0, 0], [0, RADIUS], [0, 49], [Number.NaN, -19.5], [-9, -25], [12, 21]]) {
    assert.equal(canStage(x, z), false, `unwalkable background position ${x},${z}`)
  }
})

test('torn banner hems have continuous wind coordinates and no inverted faces', () => {
  const panels = bannerGeometry()
  const uv = panels.getAttribute('uv')
  const p = panels.getAttribute('position')
  const mast = panels.getAttribute('mast')
  const faces = panels.getIndex()
  assert.ok(faces)
  for (let i = 0; i < faces.count; i += 3) {
    const a = faces.getX(i), b = faces.getX(i + 1), c = faces.getX(i + 2)
    const area = (uv.getX(b) - uv.getX(a)) * (uv.getY(c) - uv.getY(a))
      - (uv.getY(b) - uv.getY(a)) * (uv.getX(c) - uv.getX(a))
    assert.ok(area < 0, `the hem folds onto itself at triangle ${i / 3}`)
    const drop = (uv.getY(b) - uv.getY(a)) * mast.getZ(a) * 0.61
    assert.ok(Math.abs(drop - (p.getY(a) - p.getY(b))) < 1e-5, 'wind distance should follow cloth length')
  }
  panels.dispose()
})

test('a distant wall shades down-sun sand, but a near prop only contributes contact shading', () => {
  const material = new THREE.MeshBasicMaterial()
  const wall = new THREE.Mesh(new THREE.BoxGeometry(3, 4, 3).translate(0, 2, 0), material)
  const pole = new THREE.Mesh(new THREE.BoxGeometry(2, 6, 2).translate(-12, 3, 2), material)
  const map = lightField([wall], [pole])
  const { width, height, data } = map.image
  assert.ok(data)
  const sample = (x: number, z: number) => {
    const i = Math.floor((x / MAP_WIDTH + 0.5) * width) + width * Math.floor((z / MAP_WIDTH + 0.5) * height)
    return [data[i * 2], data[i * 2 + 1]]
  }
  const shadow = sample(-SUN_DIR.x * 6, -SUN_DIR.z * 6)
  const clear = sample(SUN_DIR.x * 6, SUN_DIR.z * 6)
  assert.ok(shadow[0] > 8 && clear[0] === 0)
  const prop = sample(-12, 2)
  assert.ok(prop[1] > 0 && prop[0] === 0, 'real-time shadows should not double up')
  wall.geometry.dispose()
  pole.geometry.dispose()
  material.dispose()
  map.dispose()
})
