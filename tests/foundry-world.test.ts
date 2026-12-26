import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { RADIUS } from '../src/shared.ts'
import { SUN_DIR, elevation, makeNoise } from '../src/world/field.ts'
import { foundry } from '../src/world/foundry.ts'
import type { Palette } from '../src/world/materials.ts'

function testPalette(): Palette {
  const noiseTex = { value: makeNoise() }
  const unused = { value: new THREE.Texture<HTMLImageElement>() }
  return {
    uniforms: {
      sun: { value: SUN_DIR }, t: { value: 0 }, noiseTex, detail: { value: 1 },
      mapsReady: { value: 0 }, lightingMap: { value: null },
      groundColor: unused, groundNormal: unused, rockColor: unused, rockNormal: unused,
    },
    ready: Promise.resolve(),
    release() {
      noiseTex.value.dispose()
      unused.value.dispose()
    },
  }
}

test('foundry', async t => {
  const p = testPalette()
  const site = foundry(p)
  const meshes = site.root.children.filter(m => m instanceof THREE.Mesh)
  t.after(() => {
    for (const m of meshes) m.geometry.dispose()
    for (const mat of new Set(meshes.map(m => m.material))) mat.dispose()
    p.release(true)
  })
  const ground = meshes.find(m => m.receiveShadow)
  assert.ok(ground?.material instanceof THREE.ShaderMaterial && ground.material.lights)

  await t.test('actor heights agree with the ash and static shadows stay off the combat fan', () => {
    const positions = ground.geometry.getAttribute('position')
    const light = ground.geometry.getAttribute('visibility')
    let outerShadow = false
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), z = positions.getZ(i)
      assert.ok(Math.abs(positions.getY(i) - elevation(x, z)) < .0001, 'feet must meet the ash')
      if (Math.hypot(x, z) <= RADIUS + .001) {
        assert.equal(light.getX(i), 1, 'a shadow from the works bleeds across the flat combat fan')
      } else if (light.getX(i) < .2) outerShadow = true
    }
    assert.ok(outerShadow, 'the works should shade the outer banks')
  })

  await t.test('architecture clears the formations and leaves sky under the disc', () => {
    const structures = meshes.filter(m => m !== ground && m.material.depthWrite)
    for (const m of structures) {
      const pos = m.geometry.getAttribute('position')
      const threshold = m.name === 'Broken slag' ? RADIUS : 55
      for (let i = 0; i < pos.count; i++) {
        assert.ok(Math.hypot(pos.getX(i), pos.getZ(i)) > threshold, m.name + ' blocks a formation')
        assert.ok(Number.isFinite(pos.getY(i)))
      }
    }
    const eye = new THREE.Vector3(0, 2.29, 8.84)
    for (const y of [.15, .19, .23]) {
      const ray = new THREE.Raycaster(eye, new THREE.Vector3(SUN_DIR.x, y, SUN_DIR.z).normalize())
      assert.equal(ray.intersectObjects(structures).length, 0, 'the roofline cuts into the black sun')
    }
  })

  await t.test('quality reduces geometry without losing the floor or restarting the clock', () => {
    const cost = () => meshes.filter(m => m.visible).reduce((sum, m) => sum + m.geometry.index.count / 3, 0)
    const high = cost()
    assert.ok(high < 140000 && meshes.length < 20)
    p.uniforms.t.value = 12
    site.setQuality('medium')
    const medium = cost()
    site.setQuality('low')
    assert.ok(ground.visible && cost() < medium && medium < high)
    site.setQuality('high')
    assert.equal(cost(), high)
    assert.equal(p.uniforms.t.value, 12)
    for (const m of meshes) {
      assert.equal(m.material.uniforms.t, p.uniforms.t)
      assert.equal(m.material.uniforms.lightingMap, undefined)
    }
  })

  await t.test('teardown releases the aggregate texture and preserves the shared noise', () => {
    const rock = ground.material.uniforms.clinker.value
    let released = 0, shared = 0
    rock.addEventListener('dispose', () => released++)
    p.uniforms.noiseTex.value.addEventListener('dispose', () => shared++)
    site.dispose?.()
    assert.equal(released, 1)
    assert.equal(shared, 0)
  })
})
