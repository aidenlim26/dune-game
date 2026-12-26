import { Vector3 } from 'three'
import { clamp, ease } from './choreography'
import type { Actor } from '../shared'

const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x))
const axis = new Vector3(0, 1, 0)
const scratch = new Vector3()

/** World-space stance anchors expressed as local headings. As the camera
 * turns, leave one boot planted while the other swings into the new line. */
export class Pivot {
  head = 0
  chest = 0
  hips = 0
  turn = 0
  shift = 0
  private readonly angle = [0, 0]
  private readonly lift = [0, 0]
  private yaw = Number.NaN
  private active = -1
  private previous = -1
  private phase = 0
  private amplitude = 0
  private duration = 0.16

  update(actor: Actor, dt: number, walk: number) {
    const change = Number.isFinite(this.yaw) ? wrap(actor.yaw - this.yaw) : 0
    this.yaw = actor.yaw
    const rate = dt > 0 ? clamp(change / dt, -12, 12) : 0
    this.turn += (rate - this.turn) * (1 - Math.exp(-dt * 21))
    const free = actor.action === 'idle' || actor.action === 'guard'
    // Turn the head before the ribcage. Preserve the actual strike line when
    // combat starts, even if the preceding camera turn was still settling.
    this.chest = clamp((this.chest - change) * Math.exp(-dt * (free ? 15 : 27)), -2.48, 2.48)
    this.head = clamp((this.head - change) * Math.exp(-dt * 31), this.chest - 0.63, this.chest + 0.63)
    const moving = ease(0.1, 0.66, walk)
    const align = free ? moving : 1
    this.hips = clamp((this.hips - change) * Math.exp(-dt * (10 + 6 * align)), -2.72, 2.72)
    const relief = Math.exp(-dt * 19 * align)
    this.angle[0] = clamp((this.angle[0] - change) * relief, -2.73, 2.73)
    this.angle[1] = clamp((this.angle[1] - change) * relief, -2.73, 2.73)
    const error = Math.max(Math.abs(this.angle[0]), Math.abs(this.angle[1]))
    if (this.active < 0 && error > 0.303 && free && moving < 0.65) {
      // Open the leading foot first, then let the other catch up.
      const leftFirst = this.previous < 0 ? this.angle[0] < 0 : this.previous !== 0
      const side = leftFirst ? 0 : 1
      this.active = Math.abs(this.angle[side]) > 0.26 ? side : 1 - side
      this.amplitude = clamp(error * 0.083, 0.035, 0.118)
      this.duration = clamp(0.177 - error * 0.054, 0.093, 0.17)
      this.phase = 0
    }
    this.shift = 0
    if (this.active >= 0) {
      const i = this.active, before = ease(0, 1, this.phase)
      this.phase = Math.min(1, this.phase + dt / this.duration * (1 + align))
      const step = (ease(0, 1, this.phase) - before) / Math.max(1e-7, 1 - before)
      const predict = clamp(this.turn * 0.028, -0.15, 0.15) * (1 - align)
      this.angle[i] += (predict - this.angle[i]) * step
      this.lift[i] = this.amplitude * Math.sin(this.phase * Math.PI) * (1 - align)
      this.shift = (i ? -1 : 1) * this.lift[i] * 0.39
      if (this.phase >= 1) {
        this.previous = i
        this.active = -1
        this.lift[i] = 0
      }
    } else if (error < 0.152) this.previous = -1
    // Under small mouse corrections the feet hold and the pelvis shares a
    // fraction of their rotation instead of sliding the entire silhouette.
    this.hips += ((this.angle[0] + this.angle[1]) * 0.5 - this.hips) *
      (1 - Math.exp(-dt * 8)) * (1 - align)
  }

  place(foot: Vector3, right: boolean, strength: number) {
    const i = right ? 1 : 0
    const yaw = this.angle[i] * strength
    foot.applyAxisAngle(axis, yaw)
    foot.y += this.lift[i] * strength
    return yaw
  }
}

/** A planted shoe keeps its world contact through stance. Yield if the
 * simulated body is pushed or turns farther than the leg can accommodate. */
export class FootLock {
  private readonly anchor = new Vector3()
  private planted = false
  private heading = 0

  fit(point: Vector3, facing: number, root: Vector3, angle: number, lock: number) {
    if (lock <= 0) {
      this.planted = false
      return facing
    }
    if (!this.planted) {
      this.anchor.copy(point).applyAxisAngle(axis, angle).add(root)
      this.heading = angle + facing
      this.planted = true
    } else {
      scratch.copy(this.anchor).sub(root).applyAxisAngle(axis, -angle)
      scratch.y = point.y
      const distance = point.distanceTo(scratch)
      const amount = lock * (1 - ease(0.13, 0.347, distance))
      point.lerp(scratch, amount)
      facing += clamp(wrap(this.heading - angle - facing), -0.46, 0.46) * amount
    }
    return facing
  }
}
