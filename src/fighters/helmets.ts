import type { Kind } from '../shared'
import type { Tailor } from './tailor'
import { ash } from './helm-ash'
import { court } from './helm-court'
import { ivory } from './helm-ivory'

const designs = { guard: ivory, heavy: ash, captain: court }

/** Each helmet is one part of the fighter's baked and skinned geometry.
 * Use the native shell colour for the crown so rank marks follow its curve. */
export function helmet(g: Tailor, kind: Exclude<Kind, 'rider'>) {
  g.at('head')
  designs[kind](g)
}
