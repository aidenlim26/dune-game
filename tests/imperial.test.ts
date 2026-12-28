import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Mesh, Raycaster, Vector3 } from 'three'
import { BACK, FRONT, GATE, HALL, THRONE, TOWER } from '../src/command.ts'
import { HALL_ENTRY } from '../src/combat/sortie.ts'
import { weatheredMetal } from '../src/play/caravan.ts'
import { palace } from '../src/world/palace.ts'

function solidWalls() {
  const base = palace(weatheredMetal())
  // The transparent light sheets cross the aisle and the floor lies flat.
  const walls = base.root.children.filter(o => o instanceof Mesh && !o.material.transparent)
  base.root.updateMatrixWorld()
  return { ...base, walls }
}

test('the gate seals the passage and lifts clear of the approach', () => {
  const { root, gate, walls } = solidWalls()
  const bounds = new Box3().setFromObject(gate)
  assert.equal(bounds.min.x, -GATE)
  assert.equal(bounds.max.x, GATE)
  assert.ok(bounds.max.y < 13.1)
  for (const x of [-GATE + .2, 0, GATE - .2]) {
    const eye = new Vector3(x, 1.7, FRONT + 3)
    const ray = new Raycaster(eye, new Vector3(0, 0, -1), 0, eye.z - THRONE.z)
    assert.equal(ray.intersectObjects(walls)[0]?.object, gate)
    gate.position.y = 13.1
    root.updateMatrixWorld()
    assert.equal(ray.intersectObjects(walls).length, 0, 'obstruction on the route to the ruler')
    gate.position.y = 0
    root.updateMatrixWorld()
  }
})

test('the hall and both capture paths stay clear at body height', () => {
  const { walls } = solidWalls()
  walls.forEach(object => {
    if (!(object instanceof Mesh)) return
    const points = object.geometry.getAttribute('position')
    for (let i = 0; i < points.count; i++) {
      const y = points.getY(i), z = points.getZ(i), x = Math.abs(points.getX(i))
      if (y < .04 || y > 2.4 || z <= BACK + .001 || z >= HALL_ENTRY) continue
      assert.ok(x >= HALL - .001, 'solid geometry projects into the playable hall')
    }
  })
})

test('the upper hull leaves a clear shot to the sentry from all three approaches', () => {
  const { walls } = solidWalls()
  const target = new Vector3().copy(TOWER)
  for (const x of [-74, 0, 74]) {
    const eye = new Vector3(x, x ? 6 : 2, x ? 86 : 60)
    const bearing = target.clone().sub(eye)
    const ray = new Raycaster(eye, bearing.clone().normalize(), 0, bearing.length())
    assert.equal(ray.intersectObjects(walls).length, 0)
  }
})
