import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { RADIUS } from '../src/shared.ts'
import type { Palette } from '../src/world/materials.ts'
import { rain } from '../src/world/rain.ts'

function fixture() {
  const t = { value: 0 }
  const sun = { value: new THREE.Vector3(-.3, .5, -.8).normalize() }
  const effect = rain({ uniforms: { t, sun } } as Palette)
  const layers = effect.root.children.map(layer => {
    assert.ok(layer instanceof THREE.Mesh)
    assert.ok(layer.geometry instanceof THREE.InstancedBufferGeometry)
    assert.ok(layer.material instanceof THREE.ShaderMaterial)
    return layer as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  })
  assert.equal(layers.length, 2)
  return { effect, layers, t, sun }
}

test('rain and impacts share the world clock and light, including pause and camera cuts', () => {
  const { effect, layers, t, sun } = fixture()
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, .025, 550)
  const [drops] = layers
  t.value = 5.125
  effect.update(1 / 60, camera)
  const wide = drops.material.uniforms.aperture.value
  camera.position.set(13, 2.4, -9)
  camera.rotation.set(-.7, Math.PI, .1)
  camera.fov = 40
  camera.updateProjectionMatrix()
  effect.update(0, camera)
  assert.ok(drops.material.uniforms.aperture.value > wide, 'a longer lens should soften near drops')
  assert.equal(t.value, 5.125, 'the biome advances time just once')
  assert.equal(effect.root.position.length(), 0, 'the field stays in world space')
  for (const { material, geometry, frustumCulled, castShadow } of layers) {
    assert.equal(material.uniforms.t, t)
    assert.equal(material.uniforms.sun, sun)
    assert.ok(material.transparent && material.depthTest && !material.depthWrite)
    assert.ok(!castShadow && !frustumCulled)
    assert.ok(geometry.attributes.drop instanceof THREE.InstancedBufferAttribute)
    assert.equal(geometry.attributes.drop.version, 0)
  }
})

test('quality changes thin both layers without moving or replacing surviving drops', () => {
  const { effect, layers } = fixture()
  const seeds = layers[0].geometry.attributes.drop
  const counts = () => layers.map(layer => layer.geometry.instanceCount)
  const high = counts()
  effect.setQuality('medium')
  const medium = counts()
  effect.setQuality('low')
  const low = counts()
  for (const i of [0, 1]) {
    assert.ok(0 < low[i] && low[i] < medium[i] && medium[i] < high[i])
    assert.ok(high[i] <= seeds.count)
    assert.equal(layers[i].geometry.attributes.drop, seeds)
  }
  for (const [air, hits] of [low, medium, high]) assert.ok(hits <= air)
  effect.setQuality('high')
  assert.deepEqual(counts(), high)
  assert.equal(layers[0].geometry.attributes.drop, seeds)
})

test('impacts sample the full arena at low quality and restart deterministically', () => {
  const { effect, layers } = fixture()
  effect.setQuality('low')
  const impacts = layers[1].geometry
  const seeds = impacts.attributes.drop
  assert.deepEqual(seeds.array, fixture().layers[1].geometry.attributes.drop.array)
  const coverage = new Set<number>()
  for (let i = 0; i < impacts.instanceCount; i++) {
    const x = seeds.getX(i), z = seeds.getY(i)
    const r = Math.hypot(x, z)
    if (r <= RADIUS) {
      const sector = Math.floor((Math.atan2(z, x) + Math.PI) * 4 / Math.PI)
      coverage.add(sector + (r > RADIUS * .6 ? 8 : 0))
    }
    assert.ok(seeds.getZ(i) >= 0 && seeds.getZ(i) < 1)
    assert.ok(seeds.getW(i) >= 0 && seeds.getW(i) < 1)
  }
  assert.equal(coverage.size, 16, 'both radial bands should have drops in every octant')
})
