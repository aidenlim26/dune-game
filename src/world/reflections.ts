import {
  DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType,
  MathUtils, RGBAFormat, Vector3,
} from 'three'
import { SUN_DIR } from './field.ts'

// Roughness filtering turns the horizon into a broad wash on a wet cloak
// while retaining distinct strips of white sky on a blade and visor. These
// low-resolution, scene-linear maps remain fixed when the camera orbits.
export function reflectedWorld(kind: 'heavy' | 'captain') {
  const w = 256, h = 128
  const data = new Uint16Array(4 * w * h)
  const half = DataUtils.toHalfFloat
  const coast = kind === 'captain'
  const ray = new Vector3()
  const skylight = new Vector3(-.67, .46, .58).normalize()
  const edge = new Vector3(.93, .35, .03).normalize()
  const opening = new Vector3(-.88, .29, -.37).normalize()
  for (let y = 0; y < h; y++) {
    const elevation = ((y + .5) / h - .5) * Math.PI
    const up = Math.sin(elevation), length = Math.cos(elevation)
    for (let x = 0; x < w; x++) {
      const a = ((x + .5) / w - .5) * 2 * Math.PI
      ray.set(length * Math.cos(a), up, length * Math.sin(a))
      const sun = Math.max(0, ray.dot(SUN_DIR))
      const key = Math.max(0, ray.dot(skylight))
      const rim = Math.max(0, ray.dot(edge))
      const left = Math.max(0, ray.dot(opening))
      const i = 4 * (y * w + x)
      if (coast) {
        // Onshore light, dark headland and one soft opening in a bank of
        // low clouds. The lower hemisphere reflects the opening in the surf.
        const cliff = .04 + .14 * Math.max(0, Math.sin(2 * a)) + .03 * Math.cos(11 * a)
        const horizon = MathUtils.smoothstep(up, cliff - .04, cliff + .03)
        const cloud = .62 + .17 * Math.sin(19 * up + 2 * Math.cos(a * 5)) + .09 * Math.sin(38 * up + a * 4)
        const sky = .19 + cloud * (.9 - up * .39) + 1.9 * sun ** 12 + 3.2 * sun ** 125
        const mirage = Math.max(0, sun - 2 * up * SUN_DIR.y)
        const earth = .045 + .075 * (up + 1) + .86 * mirage ** 44
        const value = MathUtils.lerp(earth, sky, horizon)
        const glint = 4.8 * key ** 25 + 4.9 * rim ** 50 + 3.5 * left ** 56
        data[i] = half(.70 * value + .88 * glint)
        data[i + 1] = half(.89 * value + .95 * glint)
        data[i + 2] = half(1.14 * value + 1.06 * glint)
      } else {
        // Dark banks alternate with vertical windows of intense sky. A
        // narrow solar halo reflects around a light-absorbing disc.
        const slot = Math.sin(a * 6 - .38) + .18 * Math.sin(a * 23)
        const lip = .06 + .63 * MathUtils.smoothstep(slot, -.44, -.35)
        const open = MathUtils.smoothstep(up, lip, lip + .035)
        const ambient = MathUtils.lerp(.071 + Math.max(0, -up) * .048, 1.26 - .46 * up, open)
        const halo = 3.2 * sun ** 45 * (1 - MathUtils.smoothstep(sun, .994, .998))
        const strips = 6.8 * key ** 50 + 9.6 * rim ** 80 + 6.4 * left ** 42
        data[i] = data[i + 1] = data[i + 2] = half(ambient + halo + strips)
      }
      data[i + 3] = half(1)
    }
  }
  const texture = new DataTexture(data, w, h, RGBAFormat, HalfFloatType)
  texture.name = coast ? 'Breaking cloud and water' : 'Foundry light wells'
  texture.mapping = EquirectangularReflectionMapping
  texture.needsUpdate = true
  return texture
}
