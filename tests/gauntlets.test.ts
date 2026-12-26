import assert from 'node:assert/strict'
import test from 'node:test'
import { MeshStandardMaterial, Ray, Triangle, Vector3 } from 'three'
import { arms } from '../src/fighters/arms.ts'
import { fingers } from '../src/fighters/digits.ts'
import { dress, Tailor } from '../src/fighters/tailor.ts'

// Exclude the independently authored weapon from the model budget.
const previous = { rider: 12108, guard: 10648, heavy: 10648, captain: 12928 }

for (const kind of ['rider', 'guard', 'heavy', 'captain'] as const) {
  test(`${kind} sleeves and gloves fit one pass and keep the hilt and landing contacts`, t => {
    const pattern = new Tailor()
    arms(pattern, kind)
    const { geometry, armIndices } = pattern.build()
    const material = new MeshStandardMaterial()
    const { mesh, joint } = dress(geometry, material)
    t.after(() => { geometry.dispose(); material.dispose(); mesh.skeleton.dispose() })
    const { position, skinIndex, skinWeight } = geometry.attributes
    const part = (i: number) => mesh.skeleton.bones[skinIndex.getX(i)]
    assert.equal(geometry.groups.length, 0, 'keep the costume in a single draw')
    assert.deepEqual(Array.from(geometry.index!.array), armIndices, 'missing first-person faces')
    assert.ok(skinWeight.array.every((w, i) => w === Number(i % 4 === 0)), 'unexpected split weights')
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      assert.ok(attribute.array.every(Number.isFinite), `invalid ${name}`)
    }

    const glove: Triangle[] = [], hilt: Triangle[] = []
    let cost = 0
    for (let i = 0; i < armIndices.length; i += 3) {
      const bone = part(armIndices[i])
      if (bone !== joint.weapon) cost++
      if (bone !== joint.handR && bone !== joint.weapon) continue
      const at = (j: number) => new Vector3().fromBufferAttribute(position, armIndices[i + j])
      const face = new Triangle(at(0), at(1), at(2))
      if (bone === joint.handR) glove.push(face)
      else if (Math.abs(face.a.y) < 0.065) hilt.push(face)
    }
    t.diagnostic(`${cost} non-weapon triangles (+${cost - previous[kind]})`)
    assert.ok(cost <= previous[kind] + 1500, 'arm geometry exceeds the per-fighter allowance')

    // Sample all four fingers against the actual spiral wrap in hand space.
    // At the index, the finger hook lies beyond the handle on the same ray.
    const ray = new Ray(), hit = new Vector3()
    function distance(face: Triangle) {
      return ray.intersectTriangle(face.a, face.b, face.c, false, hit) ? hit.distanceTo(ray.origin) : Infinity
    }
    for (const y of [0.034, 0.012, -0.011, -0.031]) {
      ray.origin.set(0, y, 0)
      for (let j = -3; j <= 3; j++) {
        const angle = j * Math.PI / 6
        ray.direction.set(Math.sin(angle), 0, -Math.cos(angle))
        const inside = Math.min(...glove.map(distance))
        const wrap = Math.max(...hilt.map(distance).filter(d => d < 0.027))
        const gap = inside - wrap
        assert.ok(gap >= -0.0025 && gap <= 0.005,
          `finger at ${y} m, ${j * 30}° misses the wrap by ${(gap * 1000).toFixed(1)} mm`)
      }
    }
    for (const { end, length, spread } of fingers) {
      const pad = new Vector3(0.47 * spread, -0.025, -0.537 * length)
      let nearest = Infinity
      for (let i = 0; i < position.count; i++) {
        if (part(i) !== joint[end]) continue
        nearest = Math.min(nearest, hit.fromBufferAttribute(position, i).distanceTo(pad))
      }
      assert.ok(nearest < 0.001, `${end} no longer reaches its landing point`)
    }
  })
}
