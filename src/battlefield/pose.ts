import { Vector3 } from 'three'
import { boot, joint, sleeve, thigh } from './figure.ts'
import type { Warrior } from './motion.ts'

export type Height = (x: number, z: number) => number
const blend = (a: number, b: number, t: number) => a + t * (b - a)
const tau = 2 * Math.PI

/**
 * Scratch vectors serve all visible actors. Three RGBA texels per joint store
 * an affine transform in actor space. Each instance reads one row in the shader.
 */
export class Poses {
  readonly data: Float32Array
  private row = 0
  private readonly hips = new Vector3()
  private readonly neck = new Vector3()
  private readonly chestX = new Vector3()
  private readonly chestY = new Vector3()
  private readonly root = new Vector3()
  private readonly end = new Vector3()
  private readonly leftFoot = new Vector3()
  private readonly rightFoot = new Vector3()
  private readonly bend = new Vector3()
  private readonly contact = new Vector3()
  private readonly pole = new Vector3()
  private readonly x = new Vector3()
  private readonly y = new Vector3()
  private readonly z = new Vector3()

  constructor(count: number, private height: Height) {
    this.data = new Float32Array(12 * joint.count * count)
  }

  private frame(id: number, p: Vector3, x: Vector3, y: Vector3, width = 1, length = 1) {
    const z = this.z.crossVectors(x, y)
    const a = this.data
    const i = this.row + id * 12
    a[i] = x.x * width
    a[i + 1] = y.x * length
    a[i + 2] = z.x
    a[i + 3] = p.x
    a[i + 4] = x.y * width
    a[i + 5] = y.y * length
    a[i + 6] = z.y
    a[i + 7] = p.y
    a[i + 8] = x.z * width
    a[i + 9] = y.z * length
    a[i + 10] = z.z
    a[i + 11] = p.z
  }

  private segment(id: number, tip: Vector3, base: Vector3, restLength: number) {
    const y = this.y.subVectors(base, tip)
    const length = y.length()
    y.multiplyScalar(1 / length)
    // The cross-section faces forwards even as the knee bends.
    if (Math.abs(y.x) < 0.98) this.x.set(1, 0, 0)
    else this.x.set(0, 0, 1)
    this.x.addScaledVector(y, -y.dot(this.x)).normalize()
    this.frame(id, tip, this.x, y, 1, length / restLength)
  }

  /** Two equal lengths meet on a circle normal to the line between endpoints.
   * Project the desired knee/elbow direction onto that circle. */
  private limb(first: number, length: number, px: number, py: number, pz: number) {
    const { root, end, bend, pole } = this
    const axis = this.y.subVectors(end, root)
    const d2 = Math.max(0.0001, axis.lengthSq())
    pole.set(px, py, pz)
    pole.addScaledVector(axis, -axis.dot(pole) / d2).normalize()
    bend.lerpVectors(root, end, 0.5).addScaledVector(pole, Math.sqrt(Math.max(0.001, length ** 2 - d2 / 4)))
    this.segment(first, bend, root, length)
    this.segment(first + 1, end, bend, length)
  }

  private plant(w: Warrior, ground: number, side: number, id: number, foot: Vector3, time: number) {
    const { run, cut, flinch, scale } = w

    // The supporting boot moves backwards at ground speed. The heel folds up
    // on recovery, then reaches forward before the next footfall.
    const cycle = (w.stride / tau + (side > 0 ? 0 : 0.5)) % 1
    const swing = Math.max(0, (cycle - 0.29) / 0.71)
    const lift = Math.sin(Math.PI * swing)
    const heel = lift * (1 - swing)
    const runningZ = cycle < 0.29 ? 2.54 * (cycle - 0.145)
      : 0.3683 * Math.cos(Math.PI * swing) + 0.173 * Math.sin(tau * swing)
    // In the shuffle, compensate for root motion over the planted half of
    // each alternating step. The leading foot reaches first during a lunge.
    const step = (time / 0.81 + w.seed + (side > 0 ? 0 : 0.5)) % 1
    const phase = Math.max(0, 2 * step - 1)
    const air = phase * phase * (3 - 2 * phase)
    const offset = (0.25 - step + air) * 0.81 * (1 - 0.9 * cut) / scale
    const guardX = side * (0.177 + 0.029 * w.guard)
    const shift = ((side < 0 ? 0.274 : 0.355) * cut - 0.23 * flinch - 0.54 * w.lunge * Number(side > 0)) / scale
    const guardZ = -side * 0.257 + shift + (side < 0 ? 0.28 * flinch : 0)
    const x = blend(guardX + offset * (w.stepX - w.pivot * guardZ), side * 0.104, run)
    const z = blend(guardZ + offset * (w.stepZ + w.pivot * guardX), runningZ, run)
    const groundX = w.x + (-w.fz * x - w.fx * z) * scale
    const groundZ = w.z + (w.fx * x - w.fz * z) * scale
    const terrain = (this.height(groundX, groundZ) - ground) / scale
    const stepHeight = 0.22 * air * (1 - air) * (1 - cut - flinch)
    const push = side < 0 ? cut * 0.143 + flinch * (1 - flinch) * 0.27 : 0.34 * w.lunge * (1 - w.lunge)
    const y = 0.073 + terrain * (1 - lift * run) + blend(stepHeight + push, 0.46 * heel + 0.077 * lift, run)
    foot.set(x, y, z)
    const angle = blend(side < 0 ? -0.765 * cut : 0, -1.5 * heel, run)
    this.frame(id + boot, foot, this.x.set(1, 0, 0), this.y.set(0, Math.cos(angle), Math.sin(angle)))
    // Lower the hips on a falling slope instead of stretching the downhill leg.
    return y + Math.sqrt(0.879 ** 2 - z * z - (x - side * 0.098 * w.breadth) ** 2)
  }

  private leg(w: Warrior, side: number, id: number, foot: Vector3) {
    this.root.copy(this.hips)
    this.root.x += side * 0.098 * w.breadth
    this.end.copy(foot)
    this.limb(id + thigh, 0.441, side * 0.18, 0, -1)
  }

  private arm(w: Warrior, time: number, side: number, id: number, contactY: number) {
    const { root, end, hips, chestX, chestY } = this
    const { windup, cut, thrust, sweep, run, parry, flinch } = w
    root.copy(hips).addScaledVector(chestY, 0.482).addScaledVector(chestX, side * 0.224 * w.breadth)
    const swing = Math.cos(w.stride + 0.67) * side
    const sway = Math.sin(time * 3.16 + w.seed)
    const ready = 1 - windup - cut - parry
    let x: number, y: number, z: number
    if (side > 0) {
      x = (0.315 + 0.078 * sway) * ready + (sweep ? 0.757 : 0.361) * windup
        + 0.086 * cut + 0.124 * parry + 0.134 * flinch
      y = (1.13 + 0.056 * sway + 0.151 * w.guard) * ready + (thrust ? 1.08 : sweep ? 1.38 : 1.855) * windup
        + (thrust ? 1.263 : 1.207) * cut + 1.125 * parry - 0.17 * flinch
      z = (-0.405 + 0.065 * w.guard) * ready + (thrust ? -0.09 : 0.061) * windup
        - 0.787 * cut - 0.559 * parry + 0.063 * flinch
    } else {
      // The free arm counterbalances a cut and comes up behind a block.
      x = -0.27 - 0.238 * cut + 0.16 * parry - 0.15 * flinch
      y = 1.19 + 0.09 * sway + 0.155 * w.guard * ready + 0.14 * windup - 0.263 * cut - 0.24 * flinch
      z = -0.345 - 0.203 * windup + 0.45 * cut - 0.134 * parry
    }
    end.set(blend(x, side * 0.312, run),
      blend(y, 1.02 - 0.23 * swing, run),
      blend(z, -0.257 + 0.435 * swing, run))
    // Limit reach on transitional poses and for smaller builds.
    const reach = root.distanceTo(end)
    if (reach > 0.66) end.lerp(root, 1 - 0.66 / reach)
    this.limb(id + sleeve, 0.335, 0.46 * side, -1, 0.39)
    if (side < 0) return

    const guard = 0.51 + 0.151 * sway + 0.63 * w.guard
    const angle = blend(guard * ready + (thrust ? 0.25 : sweep ? 0.1 : 2.42) * windup
      + (thrust ? 0.025 : 0.36) * cut + 1.058 * parry + 0.45 * flinch,
      0.69 - 0.68 * swing + 0.5 * Math.sin(w.seed), run)
    const yaw = blend(-0.095 + (sweep ? 1.72 : 0.43) * windup - 0.124 * parry + 0.62 * flinch, 0.35, run)
    const forward = Math.cos(angle)
    this.y.set(Math.sin(yaw) * forward, Math.sin(angle), -Math.cos(yaw) * forward)
    // Aim the blades at a shared point 1.835 m across the closed stance.
    // The terrain on each side can place the two wrists at different heights.
    const meet = Math.max(cut, parry)
    if (meet > 0) {
      this.contact.set(0, contactY, -(cut > 0 ? 1.104 : 0.731) / w.scale).sub(end).normalize()
      this.y.lerp(this.contact, meet ** 2).normalize()
    }
    this.x.set(1, 0, 0).addScaledVector(this.y, -this.y.x).normalize()
    this.frame(joint.blade, end, this.x, this.y, 1, w.reach)
  }

  write(slot: number, w: Warrior, ground: number, otherGround: number, time: number) {
    this.row = slot * 12 * joint.count
    const { run, windup, cut, parry, flinch } = w
    const breath = Math.sin(3.37 * time + w.seed)
    const stance = 0.855 + 0.027 * breath - 0.033 * w.guard - 0.125 * cut - 0.052 * parry - 0.153 * flinch
    const bounce = 0.887 - 0.051 * Math.cos(2 * (w.stride - 0.85))
    const left = this.plant(w, ground, -1, joint.left, this.leftFoot, time)
    const right = this.plant(w, ground, 1, joint.right, this.rightFoot, time)
    this.hips.set(0, Math.min(left, right, blend(stance, bounce, run)), 0)
    const lean = blend(0.121 - 0.24 * windup + 0.265 * cut - 0.28 * flinch, 0.335, run)
    const twist = blend(0.119 + 0.109 * breath - 0.67 * windup + 0.56 * cut + 0.32 * parry,
      -0.32 * Math.cos(w.stride + 0.67), run)
    const c = Math.cos(lean), s = Math.sin(lean), turn = Math.sin(twist)
    this.chestX.set(Math.cos(twist), -s * turn, -c * turn)
    this.chestY.set(0, c, -s)
    this.frame(joint.body, this.hips, this.chestX, this.chestY, w.breadth)
    this.neck.copy(this.hips).addScaledVector(this.chestY, 0.567)
    this.neck.z -= 0.051
    const nod = 0.063 + 0.37 * lean + 0.18 * flinch
    this.frame(joint.head, this.neck, this.x.set(1, 0, 0), this.y.set(0, Math.cos(nod), -Math.sin(nod)))
    this.leg(w, -1, joint.left, this.leftFoot)
    this.leg(w, 1, joint.right, this.rightFoot)
    const contactY = ((w.thrust ? 1.302 : 1.42) + (otherGround - ground) * 0.5) / w.scale
    this.arm(w, time, -1, joint.left, contactY)
    this.arm(w, time, 1, joint.right, contactY)
  }
}
