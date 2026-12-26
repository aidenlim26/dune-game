import { Group } from 'three'
import type { Biome } from './biome.ts'
import type { Palette } from './materials.ts'
import { stormSky, weatherMap } from './tide-air.ts'
import { headlands } from './tide-stone.ts'
import { strand } from './tide-strand.ts'
import { ocean, spindrift } from './tide-surf.ts'
import { createPool } from './pool.ts'

/** The world owns the light rig, the simulation clock and mesh disposal.
 * The beach owns its two local maps and the reflection target. */
export function tide(p: Palette): Biome {
  const root = new Group()
  root.name = 'Enfeil · black strand'
  const { t, sun, noiseTex } = p.uniforms
  const weather = weatherMap()
  const uniforms = { t, sun, noiseTex, weather:{ value:weather }, fidelity:{ value:2 } }
  const { cliff, gravel, reefs, profile } = headlands(uniforms)
  const sea = ocean(uniforms)
  const spray = spindrift(uniforms, reefs)
  const ground = strand(uniforms, profile)
  const pool = createPool()
  root.add(ground, cliff, gravel, sea.mesh, stormSky(uniforms), spray.mesh)
  return {
    root,
    sun: 0xfff6e5, sunPower: 4.1,
    sky: 0xc3d7e9, bounce: 0x798992, skyPower: 1.13,
    fog: 0x93a9b6, density: .0104, env: .61, exposure: 1.06,
    update() {
      // Wave motion, rain rings and cloud drift all sample the shared clock.
    },
    reflect(renderer, scene, camera) {
      pool.draw(renderer, scene, camera)
      ground.material.uniforms.fighters.value = pool.texture
    },
    setQuality(quality) {
      const low = quality === 'low'
      uniforms.fidelity.value = low ? 0 : quality === 'medium' ? 1 : 2
      gravel.visible = !low
      sea.reduce(low)
      spray.mesh.geometry.setDrawRange(0,low ? spray.ambient : Infinity)
    },
    dispose() {
      pool.dispose()
      ground.material.uniforms.fighters.value = null
      weather.dispose()
      profile.dispose()
    },
  }
}
