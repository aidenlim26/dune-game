import * as THREE from 'three'
import { SUN_DIR } from './field.ts'
import { skyProbe } from './sky.ts'

/** Add two broad reflections to the linear sky before Three filters it for
 * roughness. The pass opens to cool sky on one side and sunlit sand below.
 * Both stay fixed in the landscape, even in a close orbit around the rider. */
function reflectedSky() {
  const probe = skyProbe()
  const { data, width, height } = probe.image
  if (!(data instanceof Uint16Array)) return probe
  const { fromHalfFloat, toHalfFloat } = THREE.DataUtils
  const opening = new THREE.Vector3(-.95, .43, -.09).normalize()
  const bank = new THREE.Vector3(-.52, -.14, .83).normalize()
  const skylight = [5.6, 8, 10.6]
  const sand = [5.6, 4.2, 2.9]
  const ray = new THREE.Vector3()
  for (let y = 0; y < height; y++) {
    const elevation = ((y + .5) / height - .5) * Math.PI
    const radius = Math.cos(elevation)
    const up = Math.sin(elevation)
    for (let x = 0; x < width; x++) {
      const angle = ((x + .5) / width - .5) * 2 * Math.PI
      ray.set(radius * Math.cos(angle), up, radius * Math.sin(angle))
      const cool = Math.max(0, ray.dot(opening)) ** 26
      const warm = Math.max(0, ray.dot(bank)) ** 27
      if (cool === 0 && warm === 0) continue
      const i = 4 * (y * width + x)
      for (let c = 0; c < 3; c++) {
        data[i + c] = toHalfFloat(fromHalfFloat(data[i + c]) + cool * skylight[c] + warm * sand[c])
      }
    }
  }
  return probe
}

// Keep the filter footprint small at boot contact. Coarser maps need
// slightly more clearance for the two-sided cloth on grazing surfaces.
const settings = {
  high:   { size: 2048, radius: 1.05, normalBias: .011, bias: -.000067 },
  medium: { size: 1536, radius: .93, normalBias: .013, bias: -.000078 },
  low:    { size: 1024, radius: .82, normalBias: .016, bias: -.0001 },
}
export type WorldQuality = keyof typeof settings

export function createLighting() {
  const sun = new THREE.DirectionalLight(0xffdeb1, 5.05)
  sun.name = 'Low sun'
  sun.position.copy(SUN_DIR).multiplyScalar(64)
  sun.castShadow = true
  const shadow = sun.shadow
  // In light space the standards span x = -26.8 to 21.3, y = -6.6 to
  // 13.3 m. Leave room for the wind without following the player camera.
  Object.assign(shadow.camera, { left: -28, right: 24, top: 14, bottom: -8, near: 1, far: 109 })
  shadow.camera.updateProjectionMatrix()
  const sky = new THREE.HemisphereLight(0xd5e5ff, 0xe5ab79, .84)
  sky.name = 'Sky and bounce'

  function setQuality(quality: WorldQuality, overcast = false) {
    const { size, radius, normalBias, bias } = settings[quality]
    shadow.mapSize.set(size, size)
    shadow.radius = radius * (overcast ? 2.45 : 1)
    shadow.normalBias = normalBias
    shadow.bias = bias
  }
  return { sun, sky, probe: reflectedSky(), setQuality }
}
