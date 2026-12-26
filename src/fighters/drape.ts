import { MathUtils, Quaternion, Vector3 } from 'three'
import { cutMantle, lengths } from './mantle'
import type { Part, Rig, Tailor } from './tailor'
import type { Army, Kind } from '../shared'

const down = new Vector3(0, -1, 0)
const axisX = new Vector3(1, 0, 0)
const axisY = new Vector3(0, 1, 0)
const axisZ = new Vector3(0, 0, 1)
const chains = ['cloth', 'tail'] as const

export function drape(g: Tailor, kind: Kind) {
  if (kind === 'rider' || kind === 'heavy') cutMantle(g, kind)
}

// Exact damped spring in units of the span's response time. For yaw the
// target itself rotates at a steady rate over the sample. Keep the angular
// error in the moving frame and the velocity in the stationary frame.
class Spring {
  private value = 0
  private velocity = 0

  // Start a newly visible garment already in the wind.
  seed(value: number) { this.value = value }

  advance(goal: number, c: number, s: number, rate = 0) {
    const error = this.value - goal
    this.value = goal + (c + s) * error + s * this.velocity + (c - 1) * rate
    this.velocity = (c - s) * this.velocity - 2 * s * error + (1 - c - s) * rate
    return this.value
  }
}

function spans(name: keyof typeof lengths) {
  const tail = name === 'tail'
  return Array.from({ length: 5 }, (_, index) => {
    const t = (index + 1) / 5
    return {
      joint: (name + (index + 1)) as Part, t,
      response: (22 - 14 * t) * (tail ? 1.12 : 1),
      exposure: (0.56 + 0.44 * t) * (tail ? 1.19 : 1),
      loose: Math.min(1, t * t * (3 - 2 * t) * (tail ? 1.55 : 1.24)),
      curl: 1.64 * MathUtils.smoothstep(t * lengths[name], 0.385, 0.91),
      drag: new Spring(), sway: new Spring(), yaw: new Spring(),
    }
  })
}

/** The collar is sewn to the coat. Motion reaches the lower spans later
 * and the lighter end of the shoulder wrap moves independently. */
export class DrapeMotion {
  constructor(private readonly kind: Kind = 'rider') {}

  private readonly motion = { cloth: spans('cloth'), tail: spans('tail') }
  private previousYaw?: number
  private previousBearing?: number
  private army?: Army
  private facing = 0
  private readonly air = new Vector3()
  private fold = 0
  private readonly pos = new Vector3()
  private readonly roll = new Quaternion()
  private readonly folded = new Quaternion()
  private readonly axis = new Vector3()
  private readonly normal = new Vector3()
  private readonly belt = new Vector3()
  private readonly offset = new Vector3()

  /** Use the arena's weather and the fighter's world yaw. */
  setWeather(army: Army | undefined, heading: number) {
    this.army = army
    this.facing = Number.isFinite(heading) ? heading : 0
  }

  private pressure(time: number, dt: number, yaw: number) {
    if (this.army !== 'heavy' && this.army !== 'captain') {
      this.previousBearing = undefined
      return this.air.set(0, 0, 0)
    }
    // Sample halfway through the turn, including across ±π. Averaging
    // endpoint vectors instead would weaken the load during fast turns.
    const bearing = this.facing + yaw
    const delta = bearing - (this.previousBearing ?? bearing)
    const midpoint = bearing - 0.5 * Math.atan2(Math.sin(delta), Math.cos(delta))
    if (this.previousBearing !== undefined) time -= dt * 0.5
    this.previousBearing = bearing
    if (this.army === 'heavy') {
      // Match the -X bend of the flue gas and the drift of loose ash.
      const eddy = 2.19 * time + 0.71 * Math.sin(1.24 * time)
      const load = 0.32 + 0.12 * Math.sin(eddy) + 0.074 * Math.sin(4.37 * time + 1.2)
      this.air.set(-load, 0, load * .18)
    } else {
      // The central rain streaks sweep towards -X and a little +Z. Only
      // the crests of the two overlapping swells lift the soaked folds.
      const swell = Math.sin(0.87 * time) + 0.69 * Math.sin(1.57 * time)
      const load = 0.06 + 0.43 * MathUtils.smoothstep(swell, -0.12, 1.34)
      this.air.set(-load, 0, load * (0.21 + 0.13 * Math.sin(1.11 * time)))
    }
    return this.air.applyAxisAngle(axisY, -midpoint)
  }

  update(rig: Rig, time: number, dt: number, speed: number, lateral: number, turn: number, tuck: number) {
    const { chest, hips } = rig.joint
    const first = this.previousYaw === undefined
    if (first) this.fold = tuck
    else if (dt <= 0) return
    // The torso turns independently of aim during a strike. Unwrap before
    // adding the pivot rate and limit one-frame camera flicks.
    const heading = chest.rotation.y
    const change = heading - (this.previousYaw ?? heading)
    const spin = dt > 0 ? Math.atan2(Math.sin(change), Math.cos(change)) / dt : 0
    const rate = MathUtils.clamp(spin + turn, -18, 18)
    this.previousYaw = heading
    const yaw = heading - 0.46 * Math.sin(heading)
    const drive = Math.min(1, speed / 7.15)
    const drift = MathUtils.clamp(-lateral * 0.076, -0.58, 0.58)
    const air = this.pressure(time, dt, yaw)
    const wet = this.army === 'captain'
    const mobility = wet ? 0.64 : 1
    // Air crossing an edge bellies the panel away from the back. Wind
    // from behind can flatten it but the body shields the lower lining.
    const billow = Math.max(-0.06 - drive * 0.17, air.z) + Math.abs(air.x) * (wet ? 0.42 : 0.23)
    const crosswind = air.x * (1 - 0.32 * drive)
    const flutter = air.length() * (1 - 0.32 * drive) * 0.62
    // Gather as the shoulders curl. Limit a sudden tuck on knockdown,
    // then let the cloth unroll more slowly when the rider stands up.
    this.fold = tuck > this.fold ? Math.min(tuck, this.fold + dt * 16)
      : MathUtils.damp(this.fold, tuck, 15, dt)
    const gather = this.fold * MathUtils.smoothstep(-chest.rotation.x, 0.16, 1.08)
    this.belt.set(0, 0.061, 0).applyQuaternion(hips.quaternion).add(hips.position)
    for (const name of chains) {
      const tail = name === 'tail'
      const step = lengths[name] / 5
      // The loose wrap already sits above the cloak. Draw it closer to
      // the lining when the lower spans bend around the hips.
      const clearance = (this.kind === 'heavy' ? .247 : .249) - gather * (tail ? 0.067 : 0.018)
      this.pos.set(-.008, .49, this.kind === 'heavy' ? .184 : .186).applyQuaternion(chest.quaternion).add(chest.position)
      const root = rig.joint[tail ? 'tail0' : 'cloth0']
      root.quaternion.copy(chest.quaternion)
      root.position.copy(this.pos)
      this.axis.copy(down).applyQuaternion(chest.quaternion)
      this.pos.addScaledVector(this.axis, step * 0.5)
      for (let i = 1; i < 6; i++) {
        const span = this.motion[name][i - 1], bone = rig.joint[span.joint]
        const { t, exposure } = span
        const response = span.response * (wet ? 0.73 : 1)
        const h = dt * response, decay = Math.exp(-h)
        const c = decay * Math.cos(h), s = decay * Math.sin(h)
        const pull = billow * exposure * (1 - 0.72 * drive)
        const push = crosswind * exposure
        if (first) {
          span.drag.seed(pull)
          span.sway.seed(push)
        }
        const drag = span.drag.advance(drive * mobility + pull, c, s)
        const sway = span.sway.advance(drift * mobility + push, c, s)
        const lag = 0.84 * Math.tanh(span.yaw.advance(0, c, s, rate / response))
        const wind = (0.24 + 0.76 * Math.min(1, drag + lag * lag + flutter * exposure)) * (wet ? 0.44 : 1)
        const gust = Math.sin(2.53 * time - 3.8 * t + (tail ? 0.64 : 0))
        const ripple = Math.sin(time * (tail ? 6.8 : 4.7) - t * 6.1)
          + 0.36 * Math.sin(9.6 * time - t * 9.9)
        const pitch = (tail ? 0.3 : 0.21) + drag * 0.82 + lag * lag * 0.3 - t * 0.14
          + wind * t * (gust * 0.14 + ripple * (tail ? 0.18 : 0.1))
        const side = sway + 0.27 * lag - (tail ? 0.396 : 0.179) * mobility
          + wind * (0.137 * gust + 0.085 * ripple * t)
        const twist = yaw + lag + (tail ? -0.075 : 0.08) + wind * t * (0.23 * gust - 0.18 * ripple)
        this.folded.copy(chest.quaternion)
        if (gather > 1e-6 && span.curl > 0) this.folded.multiply(this.roll.setFromAxisAngle(axisX, gather * span.curl))
        bone.quaternion.setFromAxisAngle(axisY, twist)
          .multiply(this.roll.setFromAxisAngle(axisZ, side))
          .multiply(this.roll.setFromAxisAngle(axisX, -pitch))
          .slerp(this.folded, 1 - span.loose * (1 - this.fold))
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
          const lift = MathUtils.clamp(clearance - this.offset.dot(this.normal), 0, 0.14)
          this.pos.addScaledVector(this.normal, near * lift)
        }
        bone.position.copy(this.pos).addScaledVector(this.axis, -i * step)
        this.pos.addScaledVector(this.axis, step * 0.5)
      }
    }
  }
}
