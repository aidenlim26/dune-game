import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { arrangeArmy } from '../src/battlefield/army.ts'
import { RADIUS } from '../src/shared.ts'
import { elevation, makeNoise, SUN_DIR } from '../src/world/field.ts'
import { tide } from '../src/world/tide.ts'
import { coastX, coastZ } from '../src/world/tide-air.ts'

function fixture() {
  const noiseTex = { value: makeNoise() }
  const t = { value: 9.2 }
  const unused = { value: new THREE.Texture<HTMLImageElement>() }
  const beach = tide({
    ready: Promise.resolve(), release() {},
    uniforms: {
      t, sun: { value: SUN_DIR }, noiseTex, detail: { value: 1 },
      lightingMap: { value: null }, mapsReady: { value: 0 },
      groundColor: unused, rockColor: unused, rockNormal: unused, groundNormal: unused,
    },
  })
  const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = []
  beach.root.traverse(obj => {
    if (obj instanceof THREE.Mesh) meshes.push(obj)
  })
  const ground = meshes.find(obj => obj.receiveShadow)
  assert.ok(ground?.material.lights, 'fighters must cast shadows onto the wet sand')
  function dispose() {
    beach.dispose?.()
    meshes.forEach(mesh => mesh.geometry.dispose())
    new Set(meshes.map(m => m.material)).forEach(m => m.dispose())
    unused.value.dispose()
    noiseTex.value.dispose()
  }
  return { beach, ground, meshes, t, noiseTex, dispose }
}

test('the coast preserves foot heights and keeps the surf and basalt out of every troop lane', () => {
  const { ground, meshes, dispose } = fixture()
  try {
    const p = ground.geometry.getAttribute('position')
    let submerged = false
    for (let i=0; i<p.count; i++) {
      const x=p.getX(i), z=p.getZ(i), y=p.getY(i)
      if (Math.hypot(x,z) <= 55) assert.ok(Math.abs(elevation(x,z)-y)<.0001)
      if (x*coastX+z*coastZ > 65 && y<0) submerged=true
    }
    assert.ok(submerged, 'the dune shelf must drop below the waterline')

    // Cover each full strip including lateral movement and the reserves.
    const routes = arrangeArmy('captain')
    for (const file of routes) {
      const offshore = file.x*coastX+file.z*coastZ
      assert.ok(offshore+file.length+1.5 < 55, 'a route has reached the breakers')
    }
    const rock = meshes.filter(m => m.geometry.hasAttribute('stone'))
    assert.ok(rock.length)
    for (const mesh of rock) {
      const g = mesh.geometry, position = g.getAttribute('position'), index = g.getIndex()!
      for (let j=0; j<index.count; j+=3) {
        const a=index.getX(j), b=index.getX(j+1), c=index.getX(j+2)
        const x0=position.getX(a), x1=position.getX(b), x2=position.getX(c)
        const z0=position.getZ(a), z1=position.getZ(b), z2=position.getZ(c)
        const left=Math.min(x0,x1,x2), right=Math.max(x0,x1,x2)
        const top=Math.min(z0,z1,z2), bottom=Math.max(z0,z1,z2)
        const distance = Math.hypot(Math.max(0,left,-right),Math.max(0,top,-bottom))
        if (distance > 55) continue
        assert.ok(distance>RADIUS, `${mesh.name} enters the combat floor`)
        for (const f of routes) {
          const w = Math.abs(f.dx)*f.length+1.2, h = Math.abs(f.dz)*f.length+1.2
          if (left>f.x+w || right<f.x-w || top>f.z+h || bottom<f.z-h) continue
          assert.fail(`${mesh.name} reaches troop lane ${f.block}/${f.column}`)
        }
      }
    }
  } finally {
    dispose()
  }
})

test('quality changes cut geometry, preserve the common clock and release only local maps', () => {
  const { beach, meshes, ground, t, noiseTex, dispose } = fixture()
  try {
    const camera = new THREE.PerspectiveCamera()
    const totals: number[] = []
    for (const level of ['high','low','medium','high'] as const) {
      beach.setQuality(level)
      beach.update(1, camera)
      assert.equal(t.value,9.2)
      let faces = 0
      for (const mesh of meshes) {
        assert.equal(mesh.material.uniforms.t,t)
        assert.equal(mesh.material.uniforms.lightingMap,undefined)
        if (!mesh.visible) continue
        const g = mesh.geometry
        faces += Math.min(g.drawRange.count,g.getIndex()!.count)/3
      }
      totals.push(faces)
    }
    assert.ok(meshes.length < 20 && totals[0] < 140000)
    assert.ok(totals[1] < totals[0])
    assert.equal(totals[3],totals[0])
    const { weather, skyline } = ground.material.uniforms
    let owned=0, shared=0
    for (const map of [weather.value,skyline.value]) map.addEventListener('dispose', () => owned++)
    noiseTex.value.addEventListener('dispose', () => shared++)
    beach.dispose?.()
    assert.equal(owned,2)
    assert.equal(shared,0)
  } finally {
    dispose()
  }
})
