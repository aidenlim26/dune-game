import { MathUtils, Vector3 } from 'three'
import type { PerspectiveCamera } from 'three'
import type { Match } from '../shared.ts'
import { clamp, heading, signedAngle } from '../combat/geometry.ts'

/** A separate lens for the final exchange. Track the two involved fighters,
 * not the nearest two. Never write to the live camera controls or the sim. */
export class Director {
  private center = new Vector3()
  private fresh = true
  private axis = 0
  private reach = 0
  private power = 1
  private arc = 0
  private elevation = .145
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
    this.elevation = clamp(this.elevation + dy * .0045, -.22, 1.15)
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
    this.fresh = false

    const radius = this.reach * this.power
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
