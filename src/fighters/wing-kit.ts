import { Color, MathUtils } from 'three'
import type { Rig } from './tailor'
import { kit } from './wardrobe'

export type Wing = -1 | 1

const linen = new Color(kit.rider.textile[0])
const lining = new Color(kit.rider.lining[0])
const flax = new Color(0xe4c78d)
const turquoise = new Color(0x60cec1)
const dyes = {
  [-1]: { cloak: new Color(0x35635e), wrap: new Color(0x79a097), hood: linen },
  [1]: { cloak: new Color(0x506d80), wrap: new Color(0x293c4c), hood: new Color(0x384e5e) },
}

// Tailor's fold lighting and seam shade multiply all three channels equally.
// Match the original dye in linear space even on the dark side of the fold.
function matches(sample: Color, dye: Color) {
  const shade = sample.r / dye.r
  return Math.abs(sample.g - dye.g * shade) < 1e-6 && Math.abs(sample.b - dye.b * shade) < 1e-6
}

/** Dye one newly cut pattern, before its first upload. The diagonal bands
 * follow the cloak's rest coordinates through every span of the cloth chain. */
export function dyeWing(rig: Rig, side: Wing) {
  const { position, color, finish, skinIndex } = rig.mesh.geometry.attributes
  const { bones } = rig.mesh.skeleton
  const { cloak, wrap, hood } = dyes[side]
  const sample = new Color(), dye = new Color()
  for (let i = 0; i < color.count; i++) {
    if (finish.getX(i) < 0.76) continue // Woven surfaces only, as in costumeMaterial.
    const part = bones[skinIndex.getX(i)].name
    sample.fromBufferAttribute(color, i)
    let shade = sample.r / linen.r
    if (part.startsWith('cloth')) {
      // The wide bar rises towards the outside shoulder. A narrow second
      // pick follows it, separated by a strip of the original ground colour.
      const across = -position.getY(i) + side * 0.56 * position.getX(i)
      const bar = 1 - MathUtils.smoothstep(Math.abs(across - 0.44), 0.028, 0.055)
      const pick = 1 - MathUtils.smoothstep(Math.abs(across - 0.535), 0.004, 0.021)
      dye.copy(cloak).lerp(flax, Math.max(bar, pick))
    } else if (part.startsWith('tail')) {
      dye.copy(wrap)
      shade = sample.r / lining.r
    } else if (part === 'head' || part === 'chest') {
      if (matches(sample, linen)) dye.copy(part === 'head' ? hood : cloak)
      else if (matches(sample, lining)) dye.copy(part === 'head' ? cloak : turquoise)
      else continue
    } else if ((part === 'upperL' || part === 'upperR') && matches(sample, lining)) {
      shade = sample.r / lining.r
      dye.copy(turquoise)
    } else continue
    color.setXYZ(i, dye.r * shade, dye.g * shade, dye.b * shade)
  }
}
