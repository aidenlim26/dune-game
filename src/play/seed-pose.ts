import type { EulerOrder } from 'three'
import type { Rig } from '../fighters/tailor.ts'
import type { Actor, Kind } from '../shared.ts'

interface Seed {
  kind: Kind
  transforms: Float64Array
  orders: EulerOrder[]
}

const stride = 10 // Local position, quaternion and scale.

/** Keep only the interrupted pose for each death in the current wave. The
 * replay buffer already owns world placement, impact motion and fall time. */
export class FallSeeds {
  private readonly poses = new Map<number, Seed>()
  private wave = 0
  private mode: 'capture' | 'restore' | 'off' = 'off'

  // Stage resets also happen on replay and replay-again. Only a fresh live
  // battle or wave retires the previous poses. A clip can only read them once.
  beginFrame(wave: number, replay: boolean, first: boolean) {
    if (replay) {
      this.mode = first && wave === this.wave ? 'restore' : 'off'
      return
    }
    if (first || this.wave !== wave) this.poses.clear()
    this.wave = wave
    this.mode = 'capture'
  }

  capture(actor: Actor, { mesh }: Rig) {
    if (this.mode !== 'capture' || actor.action !== 'dead' || this.poses.has(actor.id)) return
    // Include the mesh pivot of a partial roll and all palm-local digits.
    // Keep double precision so repeated constraints follow the same path.
    const nodes = [mesh, ...mesh.skeleton.bones]
    const transforms = new Float64Array(nodes.length * stride)
    const orders = nodes.map((node, i) => {
      const offset = i * stride
      node.position.toArray(transforms, offset)
      node.quaternion.toArray(transforms, offset + 3)
      node.scale.toArray(transforms, offset + 7)
      return node.rotation.order
    })
    this.poses.set(actor.id, { kind: actor.kind, transforms, orders })
  }

  restore(actor: Actor, { mesh }: Rig): boolean {
    if (this.mode !== 'restore' || actor.action !== 'dead') return false
    const seed = this.poses.get(actor.id)
    if (!seed || seed.kind !== actor.kind || seed.orders.length !== mesh.skeleton.bones.length + 1) return false
    const nodes = [mesh, ...mesh.skeleton.bones]
    for (const [i, node] of nodes.entries()) {
      const offset = i * stride
      node.position.fromArray(seed.transforms, offset)
      // Cloth reads chest Euler angles. Set the order before loading the
      // quaternion so the fresh rig reports the same angles as the live rig.
      node.rotation.order = seed.orders[i]
      node.quaternion.fromArray(seed.transforms, offset + 3)
      node.scale.fromArray(seed.transforms, offset + 7)
    }
    return true
  }
}
