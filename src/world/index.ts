import * as THREE from 'three'
import { lightField } from './horizon.ts'
import { citadel, flags } from './keep.ts'
import { escarpments, scree } from './stone.ts'
import { SUN_DIR, groundGeometry } from './field.ts'
import { palette, groundMaterial } from './materials.ts'
import { skyDome, blowingSand, drift, smoke } from './sky.ts'
import { createLighting, type WorldQuality } from './keylight.ts'

export { SUN_DIR }
export { elevation as groundHeight } from './field.ts'
export { canStage } from './stone.ts'
export type { WorldQuality }

export function createWorld(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const previous = {
    fog: scene.fog, probe: scene.environment, intensity: scene.environmentIntensity,
    shadows: renderer.shadowMap.enabled, shadowMode: renderer.shadowMap.type,
  }
  const world = new THREE.Group()
  world.name = 'The Salt Pass'
  const p = palette(renderer)
  const lighting = createLighting()
  const { sun, sky, probe } = lighting
  scene.environment = probe
  scene.environmentIntensity = 0.52
  scene.fog = new THREE.FogExp2(0xf6c492, 0.0085)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const ground = new THREE.Mesh(groundGeometry(), groundMaterial(p))
  ground.name = 'Windward dunes'
  ground.receiveShadow = true
  const grains = blowingSand(p)
  const veils = drift(p)
  const keep = citadel(p)
  const [towers, rocks] = escarpments(p)
  const [poles, cloth] = flags(p)
  p.uniforms.lightingMap.value = lightField([keep, towers], [rocks, poles])
  world.add(keep, poles, cloth, towers, rocks, scree(), sun, sun.target, sky, ground, skyDome(p), grains, veils, smoke(p))
  scene.add(world)

  function setQuality(quality: WorldQuality) {
    lighting.setQuality(quality)
    p.uniforms.detail.value = quality === 'low' ? 0 : 1
    grains.visible = quality !== 'low'
    veils.geometry.setDrawRange(0, quality === 'low' ? 26 * 6 : Infinity)
  }
  // Retire GPU allocations while their originating WebGL context is still
  // current. Three retains the CPU data and reuploads it on the restored frame.
  let disposed = false
  function release() {
    const materials = new Set<THREE.Material>()
    world.traverse(obj => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        obj.geometry.dispose()
        obj.customDepthMaterial?.dispose()
        if (obj instanceof THREE.InstancedMesh) obj.dispose()
        materials.add(obj.material)
      }
    })
    for (const material of materials) material.dispose()
    sun.dispose()
    probe.dispose()
    p.release(disposed)
  }
  renderer.domElement.addEventListener('webglcontextlost', release)

  setQuality('high')
  return {
    ready: p.ready,
    update(dt: number, _camera: THREE.Camera, _focus: THREE.Vector3) {
      if (!disposed && dt > 0 && Number.isFinite(dt)) p.uniforms.t.value += dt
    },
    setQuality,
    dispose() {
      if (disposed) return
      disposed = true
      renderer.domElement.removeEventListener('webglcontextlost', release)
      scene.remove(world)
      release()
      scene.environment = previous.probe
      scene.environmentIntensity = previous.intensity
      scene.fog = previous.fog
      renderer.shadowMap.enabled = previous.shadows
      renderer.shadowMap.type = previous.shadowMode
    },
  }
}
