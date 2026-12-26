import * as THREE from 'three'
import { RADIUS } from '../shared.ts'
import type { Biome } from './biome.ts'
import type { Palette } from './materials.ts'
import { groundGeometry, ramp } from './field.ts'
import { lightField, MAP_WIDTH } from './horizon.ts'
import { ashBanks, eclipse, exhaust } from './foundry-air.ts'
import { clinker, foundryCity } from './foundry-city.ts'
import { aggregateMap, atmosphere, iron, pitch } from './foundry-surfaces.ts'

// Project the fixed roofline once onto the shared terrain vertices. Retain
// only their visibility, so no shadow atlas or desert material is needed.
function bakeWorksShadow(geometry: THREE.BufferGeometry, works: THREE.Mesh) {
  const atlas = lightField([works], [])
  const { width, height, data } = atlas.image
  atlas.dispose()
  if (!data) return
  const verts = geometry.getAttribute('position')
  const lit = geometry.getAttribute('visibility')
  // Integrate a soft edge before sampling onto the coarser outer rings.
  const stride = Math.max(1, Math.round(.75 * width / MAP_WIDTH))
  const margin = .5 - stride / Math.min(width, height)
  for (let i = 0; i < verts.count; i++) {
    // No interpolated building shadows across the large triangles under
    // fighters. That area is covered by the live sun shadow map.
    const bank = ramp(RADIUS + .01, RADIUS + 7, Math.hypot(verts.getX(i), verts.getZ(i)))
    if (!bank) continue
    const x = verts.getX(i) / MAP_WIDTH, z = verts.getZ(i) / MAP_WIDTH
    const edge = Math.max(Math.abs(x), Math.abs(z))
    if (edge >= margin) continue
    const pixel = Math.floor((x+.5)*width) + width * Math.floor((z+.5)*height)
    const y = verts.getY(i)
    let covered = 0
    for (let v = -1; v <= 1; v++) {
      for (let u = -1; u <= 1; u++) {
        const tap = pixel + stride * (u + v*width)
        const weight = (2 - Math.abs(u)) * (2 - Math.abs(v))
        covered += weight * ramp(0, 1.5, data[2*tap] / 4 - 2 - y)
      }
    }
    const opacity = covered / 16 * (1 - ramp(.41, margin, edge))
    lit.setX(i, lit.getX(i) * (1 - .87 * opacity * bank))
  }
}

export function foundry(p: Palette): Biome {
  const root = new THREE.Group()
  root.name = 'The Quench'
  const level = { value: 1 }
  const air = atmosphere(p, level)
  const chips = aggregateMap()
  const floor = new THREE.Mesh(groundGeometry(), pitch(air, chips))
  floor.name = 'Ash and pitch'
  floor.receiveShadow = true

  const cast = iron(air)
  const [near, far] = foundryCity()
  const works = new THREE.Mesh(near, cast)
  works.name = 'Transfer arches and pouring halls'
  bakeWorksShadow(floor.geometry, works)
  const skyline = new THREE.Mesh(far, cast)
  skyline.name = 'Distant moulds'
  const slag = new THREE.Mesh(clinker(), cast)
  slag.name = 'Broken slag'
  const mist = ashBanks(air)
  root.add(floor, works, skyline, slag, eclipse(air), exhaust(air), mist)

  return {
    root,
    sun: 0xfffefa, sunPower: 5.8,
    sky: 0xf8fbff, bounce: 0x979697, skyPower: 1.12,
    fog: 0xf0f0ee, density: .0092, env: .54, exposure: 1,
    update() { /* wind and smoke read the palette clock in the shaders */ },
    setQuality(quality) {
      level.value = quality === 'low' ? 0 : 1
      slag.visible = quality === 'high'
      mist.visible = quality !== 'low'
      skyline.visible = quality !== 'low'
    },
    dispose() { chips.dispose() },
  }
}
