import { Color, MathUtils } from 'three'
import type { Kind, Rank } from '../shared'
import type { Rig } from './tailor'
import { brass, earth, kit } from './wardrobe'

const livery = {
  guard:   { field: new Color(0x852e25), trim: new Color(0xd9a455) },
  heavy:   { field: new Color(0xc16c3b), trim: new Color(0xddd2b9) },
  captain: { field: new Color(0xc43b20), trim: new Color(0xeec16a) },
  rider:   { field: new Color(0x349c90), trim: new Color(0xecd29b) },
}

// The two leather overlays in arms.pauldron and the slate hood from dyeWing.
// The other wing keeps the rider's undyed linen hood.
const leftHide = new Color(0x393532), rightHide = new Color(0x423935)
const slate = new Color(0x384e5e)

// Fold lighting and seam occlusion scale all three linear channels equally.
// Recover that multiplier only on panels cut from the specified colour.
function shade(sample: Color, source: Color) {
  const scale = sample.r / source.r
  return Math.abs(sample.g - source.g * scale) < 1e-6 && Math.abs(sample.b - source.b * scale) < 1e-6
    ? scale : 0
}

/** On a fresh pattern after any wing dye, before the first upload. */
export function markRank(rig: Rig, kind: Kind, rank: Rank): void {
  if (rank === 0) return
  const { color, position, skinIndex } = rig.mesh.geometry.attributes
  const { bones } = rig.mesh.skeleton
  const { field, trim } = livery[kind]
  const rider = kind === 'rider', champion = rank === 2
  const p = kit[kind]
  const shell = new Color(p.shell[0])
  const crown = rider ? new Color(p.textile[0]) : shell
  const binding = new Color((kind === 'captain' ? brass : rider ? earth : p.edge)[0])
  const width = champion ? 0.47 : 0.22
  const sample = new Color(), dye = new Color()
  for (let i = 0; i < color.count; i++) {
    const part = bones[skinIndex.getX(i)].name
    if (part === 'head') {
      // Follow the angle around the dome so the stripe tapers at the crown.
      // A small minimum depth keeps the two halves joined at the apex.
      if (position.getY(i) < 0.04) continue
      const depth = Math.max(0.018, Math.abs(position.getZ(i) - 0.012))
      const across = Math.abs(position.getX(i)) / depth
      if (across >= width + 0.11) continue
      sample.fromBufferAttribute(color, i)
      const light = shade(sample, crown) || (rider ? shade(sample, slate) : 0)
      if (!light) continue
      dye.copy(field)
      if (champion) dye.lerp(trim, 1 - MathUtils.smoothstep(across, 0.025, 0.13))
      dye.multiplyScalar(light).lerp(sample, MathUtils.smoothstep(across, width - 0.11, width + 0.11))
    } else if (part === 'upperL' || (champion && part === 'upperR')) {
      // One decorated pauldron for veterans, a matched pair for champions.
      sample.fromBufferAttribute(color, i)
      const plate = shade(sample, shell) || (rider ? shade(sample, part === 'upperL' ? leftHide : rightHide) : 0)
      const light = plate || shade(sample, binding)
      if (!light) continue
      dye.copy(plate ? field : trim).multiplyScalar(light)
    } else continue
    color.setXYZ(i, dye.r, dye.g, dye.b)
  }
}
