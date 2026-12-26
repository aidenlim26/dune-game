import { MathUtils, Quaternion, Vector3 } from 'three'
import { cutMantle, lengths } from './mantle'
import type { Part, Rig, Tailor } from './tailor'
import type { Kind } from '../shared'

const down = new Vector3(0, -1, 0)
const axisX = new Vector3(1, 0, 0)
const axisY = new Vector3(0, 1, 0)
const axisZ = new Vector3(0, 0, 1)
const chains = ['cloth', 'tail'] as const

export function drape(g: Tailor, kind: Kind) {
  if (kind === 'rider' || kind === 'captain') cutMantle(g, kind)
}

/** The first sample is sewn to the coat. Each subsequent sample blends
 * between the coat and a wind-driven tangent in the actor's frame. */
export class DrapeMotion {
  private drag = 0
  private sway = 0
  private readonly pos = new Vector3()
  private readonly roll = new Quaternion()
  private readonly axis = new Vector3()
  private readonly normal = new Vector3()
  private readonly belt = new Vector3()
  private readonly offset = new Vector3()

  update(rig: Rig, time: number, dt: number, speed: number, lateral: number, turn: number, tuck: number) {
    const { chest, hips } = rig.joint
    this.belt.set(0, 0.061, 0).applyQuaternion(hips.quaternion).add(hips.position)
    // A deep lean or a twisting cut pulls the cloth taut across the ribs.
    const tension = MathUtils.smoothstep(1 - chest.quaternion.w ** 2, 0.046, 0.33)
    const drift = Math.max(-0.58, Math.min(0.58, -lateral * 0.067 - turn * 0.028))
    this.drag += (Math.min(1, speed / 6.6) - this.drag) * (1 - Math.exp(-dt * 6.5))
    this.sway += (drift - this.sway) * (1 - Math.exp(-dt * 5))
    for (const name of chains) {
      const tail = name === 'tail'
      const step = lengths[name] / 5
      this.pos.set(-0.008, 0.49, 0.24).applyQuaternion(chest.quaternion).add(chest.position)
      const root = rig.joint[tail ? 'tail0' : 'cloth0']
      root.quaternion.copy(chest.quaternion)
      root.position.copy(this.pos)
      this.axis.copy(down).applyQuaternion(chest.quaternion)
      this.pos.addScaledVector(this.axis, step * 0.5)
      for (let i = 1; i < 6; i++) {
        const t = i / 5, bone = rig.joint[(name + i) as Part]
        const gust = Math.sin(2.53 * time - 3.8 * t + (tail ? 0.64 : 0))
        const ripple = Math.sin(time * (tail ? 6.8 : 4.7) - t * 6.1)
          + 0.36 * Math.sin(9.6 * time - t * 9.9)
        const pitch = (tail ? 0.3 : 0.197) + this.drag * 0.78 - t * 0.14
          + t * (gust * 0.14 + ripple * (tail ? 0.18 : 0.1))
        const side = this.sway - (tail ? 0.396 : 0.179) + 0.137 * gust + 0.085 * ripple * t
        const twist = (tail ? -0.075 : 0.08) + t * (0.23 * gust - 0.18 * ripple)
        const loose = Math.min(1, t * t * (3 - 2 * t) * (tail ? 1.55 : 1.24))
          * (1 - tuck) * (1 - tension * (0.97 - 0.35 * t * t))
        bone.quaternion.setFromAxisAngle(axisY, twist)
          .multiply(this.roll.setFromAxisAngle(axisZ, side))
          .multiply(this.roll.setFromAxisAngle(axisX, -pitch))
          .slerp(chest.quaternion, 1 - loose)
        // Integrate both ends of each span. Skinning then bends around its
        // midpoint without pulling the hem apart when the torso turns.
        this.axis.copy(down).applyQuaternion(bone.quaternion)
        this.pos.addScaledVector(this.axis, step * 0.5)
        // Keep the cloth plane outside the belt and pouches. Only the
        // middle spans can reach them. Carry any lift down to the hem.
        if (i >= 2 && i <= 4) {
          this.normal.copy(axisZ).applyQuaternion(bone.quaternion)
          this.offset.subVectors(this.pos, this.belt)
          const along = Math.abs(this.offset.dot(this.axis))
          const near = 1 - MathUtils.smoothstep(along, 0.11, 0.38)
          const lift = MathUtils.clamp(0.308 - this.offset.dot(this.normal), 0, 0.14)
          this.pos.addScaledVector(this.normal, near * lift)
        }
        bone.position.copy(this.pos).addScaledVector(this.axis, -i * step)
        this.pos.addScaledVector(this.axis, step * 0.5)
      }
    }
  }
}
