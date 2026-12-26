import { Vector3 } from 'three'
import { clamp, ease } from './choreography'
import type { Actor } from '../shared'

const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x))
const axis = new Vector3(0, 1, 0)
const scratch = new Vector3()

// A flick can move the camera half a turn in one frame. Limit the motion
// of each body segment in world space, never the actor or the view.
function follow(error: number, dt: number, response: number, speed: number) {
  return error - clamp(error * (1 - Math.exp(-response * dt)), -speed * dt, speed * dt)
}

/** Offsets from aim. Remove exactly the yaw delta from both planted feet.
 * A long turn needs several steps so the swinging foot never passes through
 * the supporting one. Angles stay continuous across the +/- pi seam. */
export class Pivot {
  head = 0
  chest = 0
  hips = 0
  turn = 0
  shift = 0
  private readonly angle = [0, 0]
  private yaw = Number.NaN
  private active = -1
  private previous = -1
  private phase = 0
  private amplitude = 0
  private duration = 0
  private lift = 0

  update(actor: Actor, dt: number, walk: number) {
    const delta = Number.isFinite(this.yaw) ? wrap(actor.yaw - this.yaw) : 0
    this.yaw = actor.yaw
    // During sustained spins let the stance yield as a unit once a boot
    // falls half a turn behind. Keep the separation between the two feet.
    const lo = Math.min(this.angle[0], this.angle[1], this.hips, this.chest)
    const hi = Math.max(this.angle[0], this.angle[1], this.hips, this.chest)
    const change = clamp(delta, hi - Math.PI, lo + Math.PI)
    const rate = dt > 0 ? clamp(delta / dt, -12, 12) : 0
    this.turn += (rate - this.turn) * (1 - Math.exp(-dt * 21))
    const free = actor.action === 'idle' || actor.action === 'guard'
    const align = free ? ease(0.08, 0.68, walk) : 1
    this.chest = follow(this.chest - change, dt, free ? 15 : 30, free ? 15 : 29)
    this.head = clamp(follow(this.head - change, dt, 32, 21), this.chest - 0.68, this.chest + 0.68)

    const relief = Math.exp(-dt * 19 * align)
    this.angle[0] = (this.angle[0] - change) * relief
    this.angle[1] = (this.angle[1] - change) * relief
    const error = Math.max(Math.abs(this.angle[0]), Math.abs(this.angle[1]))
    if (this.active < 0 && error > 0.26 && free && align < 0.65) {
      const first = this.previous < 0 ? Number(this.angle[0] > 0) : 1 - this.previous
      this.active = Math.abs(this.angle[first]) > 0.2 ? first : 1 - first
      this.amplitude = clamp(0.027 + error * 0.046, 0.039, 0.095)
      this.duration = clamp(0.175 - error * 0.044 - Math.abs(this.turn) * 0.004, 0.101, 0.16)
      this.phase = 0
    }
    this.shift = this.lift = 0
    if (this.active >= 0) {
      const i = this.active, other = this.angle[1 - i]
      const before = ease(0, 1, this.phase)
      this.phase = Math.min(1, this.phase + dt / this.duration * (1 + align))
      const step = (ease(0, 1, this.phase) - before) / Math.max(1e-7, 1 - before)
      const predict = clamp(this.turn * 0.027, -0.14, 0.14) * (1 - align)
      const target = clamp(predict, other - 1.53, other + 1.53)
      this.angle[i] += (target - this.angle[i]) * step
      this.lift = this.amplitude * Math.sin(this.phase * Math.PI) ** 2 * (1 - align)
      this.shift = (i ? -1 : 1) * this.lift * 0.49
      if (this.phase >= 1) {
        this.previous = i
        this.active = -1
      }
    } else if (error < 0.115) this.previous = -1

    // Let the pelvis take up the twist within a comfortable angle of the
    // stance. A run or a committed strike brings it back to the travel line.
    const middle = (this.angle[0] + this.angle[1]) * 0.5
    const target = (middle - clamp(middle * 0.62, -0.68, 0.68)) * (1 - align)
    this.hips = target + follow(this.hips - change - target, dt, 13 + 6 * align, 13 + 6 * align)
  }

  place(foot: Vector3, right: boolean, strength: number) {
    const i = right ? 1 : 0
    const yaw = this.angle[i] * strength
    if (i === this.active) {
      foot.y += this.lift * strength
      foot.x += (right ? 1 : -1) * this.lift * strength * 0.26
    }
    foot.applyAxisAngle(axis, yaw)
    return yaw
  }
}

/** Anchor each sole in world space for the loaded part of a step. If a
 * shove takes the target beyond reach, pay out only the excess and retire
 * the old anchor. Returning to the old spot must never pull the foot back. */
export class FootLock {
  load = 0
  private readonly anchor = new Vector3()
  private planted = false
  private heading = 0

  fit(point: Vector3, facing: number, root: Vector3, angle: number, lock: number) {
    this.load = lock
    if (lock <= 0) {
      this.planted = false
      return facing
    }
    if (!this.planted) {
      this.anchor.copy(point).applyAxisAngle(axis, angle).add(root)
      this.heading = angle + facing
      this.planted = true
      return facing
    }
    scratch.copy(this.anchor).sub(root).applyAxisAngle(axis, -angle)
    scratch.y = point.y
    const distance = point.distanceTo(scratch)
    if (distance > 0.435) {
      scratch.lerp(point, 1 - 0.435 / distance)
      this.anchor.copy(scratch).applyAxisAngle(axis, angle).add(root)
    }
    point.lerp(scratch, lock)
    const offset = clamp(wrap(this.heading - angle - facing), -0.79, 0.79)
    this.heading = angle + facing + offset
    return facing + offset * lock
  }
}
