import type { Fighter } from './fighter.ts'

/** One soldier's current travel destination and preferred opponent.
 * Speed is a movement limit in metres per second. Only mayAttack grants
 * licence to initiate a strike. A soldier can always defend or escape. */
export interface Order {
  target: Fighter | null
  x: number
  z: number
  speed: number
  mayAttack: boolean
  advancing: boolean
  flank: boolean
  /** A posted sword line may commit early against an approaching sprint. */
  brace?: boolean
}
