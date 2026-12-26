import { MathUtils, Vector3 } from 'three'
import type { PerspectiveCamera } from 'three'
import { companion, type Actor, type Match } from '../shared.ts'
import { BODY_RADIUS } from '../combat/moves.ts'
import { clamp, heading, signedAngle } from '../combat/geometry.ts'

const restPitch = .145
const maxPitch = 1.15
const headroom = 2.02

// From a performer's chest towards the unraised lens, find the closest
// point on the sightline. A soft edge starts the lift before a crossing.
// Using the original sightline avoids lowering straight back into the shot.
function overShoulder(subject: Actor | Vector3, other: Actor, base: Vector3, arm: number) {
  const dx = base.x - subject.x, dz = base.z - subject.z
  const x = other.x - subject.x, z = other.z - subject.z
  const length = Math.hypot(dx, dz)
  const t = (x * dx + z * dz) / Math.max(.001, length * length)
  if (t <= 0 || t > 1) return restPitch
  const miss = Math.hypot(x - t * dx, z - t * dz)
  const weight = 1 - MathUtils.smoothstep(miss, BODY_RADIUS, .8)
  if (!weight) return restPitch
  // Clear the helmet at the near shoulder, allowing for either fighter
  // being closer to the camera than the point between them.
  const chest = 1.08
  const height = chest + (headroom - chest) * length / Math.max(.1, length * t - .26)
  const pitch = Math.min(maxPitch, Math.atan2(height - base.y, arm))
  return MathUtils.lerp(restPitch, pitch, weight)
}

/** A separate lens for the final exchange. Track the two involved fighters,
 * not the nearest two. Never write to the live camera controls or the sim. */
export class Director {
  private center = new Vector3()
  private base = new Vector3()
  private fresh = true
  private axis = 0
  private reach = 0
  private power = 1
  private arc = 0
  private elevation = restPitch
  private lensTime = 0
  private adjusted = false

  constructor(
    private attacker: number,
    private victim: number,
    private motion: number,
  ) {}

  orbit(dx: number, dy: number) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return
    this.arc -= dx * .0055
    this.elevation = clamp(this.elevation + dy * .0045, -.22, maxPitch)
    this.adjusted = true
  }

  zoom(delta: number) {
    if (!Number.isFinite(delta)) return
    this.power = clamp(this.power * Math.exp(clamp(delta, -250, 250) * .0013), .46, 1.8)
  }

  compose(cam: PerspectiveCamera, focus: Vector3, match: Match, elapsed: number) {
    const a = match.actors.find(item => item.id === this.attacker) ?? match.player
    const b = match.actors.find(item => item.id === this.victim) ?? match.player
    const dx = b.x - a.x, dz = b.z - a.z
    const gap = Math.hypot(dx, dz)
    const fall = b.hp <= 0 ? MathUtils.smoothstep(b.elapsed, .02, .85) : 0
    const low = a.action === 'burrow' || a.action === 'roll'
    const damp = this.fresh ? 1 : 1 - Math.exp(-13 * elapsed)
    const turn = this.fresh ? 1 : 1 - Math.exp(-3.4 * elapsed)
    const axis = gap < .05 ? a.yaw : heading(dx, dz)
    if (this.fresh || (!this.adjusted && b.hp > 0 && gap > .75)) {
      this.axis += signedAngle(axis - this.axis) * turn
    }
    // Moving the mouse takes over the orbit completely, including on pause.
    if (!this.adjusted) this.lensTime += elapsed * this.motion
    const yaw = this.axis + 1.08 + this.arc + .115 * this.lensTime
    this.center.x += (a.x + dx * .5 - this.center.x) * damp
    this.center.y += (1.12 - fall * .38 - (low ? .19 : 0) - this.center.y) * damp
    this.center.z += (a.z + dz * .5 - this.center.z) * damp
    // Allow for the attacker being nearer to the lens at a three-quarter angle.
    const minimum = (gap + 2.24) / (.76 * Math.max(.46, cam.aspect)) + .12 * Math.max(0, gap - 3)
    const reach = Math.max(2.98 + fall * .45, minimum)
    this.reach += (reach - this.reach) * (this.fresh ? 1 : 1 - Math.exp(-8 * elapsed))
    const radius = this.reach * this.power
    if (!this.adjusted && (this.fresh || elapsed > 0) && match.actors.some(companion)) {
      const sin = Math.sin(yaw), cos = Math.cos(yaw)
      const arm = radius * Math.cos(restPitch)
      const base = this.base.set(this.center.x + arm * sin, this.center.y, this.center.z + arm * cos)
      const above = Math.max(restPitch, Math.asin(clamp((headroom - this.center.y) / radius)))
      const inner = radius * Math.cos(above)
      let wanted = restPitch, floor = restPitch
      for (const other of match.actors) {
        if (other === a || other === b || (other.hp <= 0 && other.elapsed > .5)) continue
        // A diving rider is below the sand. Ease in clearance as they
        // approach their landing, before the first visible rise frame.
        const visible = other.action === 'burrow' && other.progress > .32
          ? MathUtils.smoothstep(other.progress, .72, 1) : 1
        if (!visible) continue
        // A fast crossing can outrun the damped tilt. Reserve space for
        // the lens itself, including its inward travel as it rises.
        const x = other.x - this.center.x, z = other.z - this.center.z
        const along = clamp(x * sin + z * cos, inner, arm)
        const near = Math.hypot(x - along * sin, z - along * cos)
        const clearance = 1 - MathUtils.smoothstep(near, BODY_RADIUS + .06, 1.1)
        floor = Math.max(floor, MathUtils.lerp(restPitch, above, clearance * visible))
        // Once in blade range, protect the space between the two as well.
        const pitch = Math.max(overShoulder(a, other, base, arm), overShoulder(b, other, base, arm),
          gap < 2.2 ? overShoulder(this.center, other, base, arm) : restPitch)
        wanted = Math.max(wanted, MathUtils.lerp(restPitch, pitch, visible))
      }
      // Pick the opening shot immediately. Ease up promptly, then let the
      // lens settle more slowly so a passing shoulder cannot pump the view.
      const lift = Math.max(floor, wanted) - this.elevation
      const step = lift * (1 - Math.exp(-(lift > 0 ? 14 : 4) * elapsed))
      const limit = Math.min(1.6 + .8 * this.motion, 7 / radius) * elapsed
      const change = this.fresh ? lift : clamp(step, -limit * .45, limit)
      this.elevation = Math.max(floor, this.elevation + change)
    }
    this.fresh = false
    const pitch = Math.max(Math.asin(clamp((.17 - this.center.y) / radius, -1, 1)), this.elevation)
    const distance = Math.cos(pitch) * radius
    cam.position.set(
      this.center.x + distance * Math.sin(yaw), this.center.y + radius * Math.sin(pitch),
      this.center.z + distance * Math.cos(yaw),
    )
    focus.copy(this.center)
    if (cam.fov !== 46) {
      cam.fov = 46
      cam.updateProjectionMatrix()
    }
    cam.rotation.set(-pitch, yaw, 0, 'YXZ')
    cam.updateMatrixWorld()
    // Even while orbiting across the action axis, both performers stay in focus.
    return radius + .5 * gap * Math.abs(Math.cos(yaw - axis))
  }
}
