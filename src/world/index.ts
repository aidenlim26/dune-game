import * as THREE from 'three'
import type { Army } from '../shared.ts'
import type { Biome } from './biome.ts'
import { lightField } from './horizon.ts'
import { citadel, flags } from './keep.ts'
import { basinRim, escarpments, scree } from './stone.ts'
import { BASIN } from '../combat/basin.ts'
import { SUN_DIR, groundGeometry } from './field.ts'
import { palette, groundMaterial, type Palette } from './materials.ts'
import { skyDome, blowingSand, drift, smoke } from './sky.ts'
import { createLighting, type WorldQuality } from './keylight.ts'
import { foundry } from './foundry.ts'
import { tide } from './tide.ts'
import { plateau } from './plateau.ts'
import { rain } from './rain.ts'
import { reflectedWorld } from './reflections.ts'

export { SUN_DIR }
export { elevation as groundHeight } from './field.ts'
export { canStage } from './stone.ts'
export type { WorldQuality }

function desert(p: Palette): Biome {
  const root = new THREE.Group()
  root.name = 'The Salt Pass'
  const ground = new THREE.Mesh(groundGeometry(), groundMaterial(p))
  ground.name = 'Windward dunes'
  ground.receiveShadow = true
  const grains = blowingSand(p)
  const veils = drift(p)
  const keep = citadel(p)
  const [towers, rocks] = escarpments(p)
  const [poles, cloth] = flags(p)
  p.uniforms.lightingMap.value = lightField([keep, towers], [rocks, poles])
  root.add(keep, poles, cloth, towers, rocks, scree(), ground, skyDome(p), grains, veils, smoke(p))
  return {
    root, sun: 0xffdeb1, sunPower: 5.05, sky: 0xd5e5ff, bounce: 0xe5ab79, skyPower: .84,
    fog: 0xf6c492, density: .0085, env: .52, exposure: 1,
    update() { /* Wind reads the palette clock. */ },
    setQuality(quality) {
      grains.visible = quality !== 'low'
      veils.geometry.setDrawRange(0, quality === 'low' ? 26 * 6 : Infinity)
    },
  }
}

function basin(p: Palette): Biome {
  const root = new THREE.Group()
  root.name = 'The extraction basin'
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1)
  blank.needsUpdate = true
  const local = { ...p, uniforms: { ...p.uniforms, lightingMap: { value: blank } } }
  const ground = new THREE.Mesh(groundGeometry(BASIN), groundMaterial(local))
  ground.receiveShadow = true
  const grains = blowingSand(local), veils = drift(local)
  root.add(basinRim(local), ground, skyDome(local), grains, veils)
  return {
    root, sun: 0xffdfba, sunPower: 5.15, sky: 0xd9e7ff, bounce: 0xfac08b, skyPower: .93,
    fog: 0xeac19a, density: .0068, env: .6, exposure: 1,
    update(_dt, camera) {
      grains.position.set(camera.position.x, 0, camera.position.z)
    },
    setQuality(q) { grains.visible = q !== 'low' },
    dispose() { blank.dispose() },
  }
}

function coast(p: Palette): Biome {
  const beach = tide(p)
  const storm = rain(p)
  beach.root.add(storm.root)
  return {
    ...beach,
    setQuality(quality) {
      beach.setQuality(quality)
      storm.setQuality(quality)
    },
    update(dt, camera) {
      beach.update(dt, camera)
      storm.update(dt, camera)
    },
  }
}

export function createWorld(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const previous = {
    fog: scene.fog, probe: scene.environment, intensity: scene.environmentIntensity,
    shadows: renderer.shadowMap.enabled, shadowMode: renderer.shadowMap.type,
    exposure: renderer.toneMappingExposure,
  }
  const world = new THREE.Group()
  world.name = 'Battlefields'
  const p = palette(renderer)
  const lighting = createLighting()
  const { sun, sky, probe } = lighting
  const fog = new THREE.FogExp2(0xf6c492, .0085)
  scene.fog = fog
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  world.add(sun, sun.target, sky)
  scene.add(world)

  // Build the two other worlds only on first preview. Keep the renderer,
  // shadow camera and fighters alive. A menu change is one atomic switch
  // before the next draw, including the light reflected off the equipment.
  const sites = new Map<Army | 'basin' | 'citadel', { biome: Biome; reflection: THREE.Texture }>()
  let active: Biome | undefined
  let overcast = false
  let level: WorldQuality = 'high'
  let disposed = false

  let openBasin = false
  let inAssault = false
  function setArmy(kind: Army | 'basin' | 'citadel' = 'guard') {
    if (disposed) return
    let site = sites.get(kind)
    if (!site) {
      const biome = kind === 'citadel' ? plateau(p) : kind === 'basin' ? basin(p) : kind === 'guard' ? desert(p) : kind === 'heavy' ? foundry(p) : coast(p)
      site = { biome, reflection: kind === 'guard' || kind === 'citadel' || kind === 'basin' ? probe : reflectedWorld(kind) }
      sites.set(kind, site)
      world.add(biome.root)
    }
    if (active === site.biome) return
    if (active) active.root.visible = false
    active = site.biome
    if (openBasin !== (kind === 'basin') || inAssault !== (kind === 'citadel')) {
      openBasin = kind === 'basin'
      inAssault = kind === 'citadel'
      const light = sun.shadow.camera
      Object.assign(light, inAssault
        ? { left: -53, right: 53, top: 39, bottom: -23, far: 285 }
        : openBasin
        ? { left: -42, right: 42, top: 32, bottom: -17, far: 190 }
        : { left: -28, right: 24, top: 14, bottom: -8, far: 109 })
      light.updateProjectionMatrix()
      sun.target.position.set(0, 0, 0)
      sun.position.copy(SUN_DIR).multiplyScalar(64)
    }
    overcast = kind === 'captain'
    lighting.setQuality(level, overcast)
    active.root.visible = true
    active.setQuality(level)
    sun.color.setHex(active.sun)
    sun.intensity = active.sunPower
    sky.color.setHex(active.sky)
    sky.groundColor.setHex(active.bounce)
    sky.intensity = active.skyPower
    fog.color.setHex(active.fog)
    fog.density = active.density
    scene.environment = site.reflection
    scene.environmentIntensity = active.env
    renderer.toneMappingExposure = previous.exposure * active.exposure
  }

  function setQuality(quality: WorldQuality) {
    level = quality
    lighting.setQuality(quality, overcast)
    p.uniforms.detail.value = quality === 'low' ? 0 : 1
    active?.setQuality(quality)
  }

  // Drop GPU resources while the old context is still current. All
  // previously visited sites can be drawn again after restoration.
  function release() {
    const materials = new Set<THREE.Material>()
    world.traverse(obj => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
        obj.geometry.dispose()
        obj.customDepthMaterial?.dispose()
        if (obj instanceof THREE.InstancedMesh) obj.dispose()
        if (Array.isArray(obj.material)) obj.material.forEach(material => materials.add(material))
        else materials.add(obj.material)
      }
    })
    for (const material of materials) material.dispose()
    sun.dispose()
    for (const { biome, reflection } of sites.values()) {
      reflection.dispose()
      biome.dispose?.()
    }
    p.release(disposed)
  }
  renderer.domElement.addEventListener('webglcontextlost', release)

  setArmy()
  setQuality('high')
  return {
    ready: p.ready,
    update(dt: number, camera: THREE.Camera, focus: THREE.Vector3) {
      if (disposed) return
      const elapsed = dt > 0 && Number.isFinite(dt) ? dt : 0
      p.uniforms.t.value += elapsed
      if (inAssault) {
        sun.target.position.set(focus.x, 0, focus.z)
        sun.position.copy(SUN_DIR).multiplyScalar(150).add(sun.target.position)
      } else if (openBasin) {
        sun.target.position.set(focus.x * .49, 0, focus.z * .46 - 6)
        sun.position.copy(SUN_DIR).multiplyScalar(107).add(sun.target.position)
      }
      active?.update(elapsed, camera)
      if (level === 'high') active?.reflect?.(renderer, scene, camera)
    },
    setArmy, setQuality,
    dispose() {
      if (disposed) return
      disposed = true
      renderer.domElement.removeEventListener('webglcontextlost', release)
      scene.remove(world)
      release()
      sites.clear()
      scene.environment = previous.probe
      scene.environmentIntensity = previous.intensity
      scene.fog = previous.fog
      renderer.toneMappingExposure = previous.exposure
      renderer.shadowMap.enabled = previous.shadows
      renderer.shadowMap.type = previous.shadowMode
    },
  }
}
