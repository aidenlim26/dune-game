import { Vector3 } from 'three'
import type { Actor } from '../shared'
import type { Rig } from './tailor'
import { clamp, ease, type Pose } from './choreography'
import { ankleY, chain, hipRoot, shin, thigh } from './kinematics'
import { FootLock, Pivot } from './pivot'
import { cyclesPerSecond } from './rhythm'

const twoPi = Math.PI * 2
const axisY = new Vector3(0, 1, 0), pole = new Vector3(), out = new Vector3()
const root = new Vector3(), end = new Vector3()

// During a reversal the feet can exchange their lead while a boot is
// anchored. Route the passing foot around the planted ankle in the hip
// plane, and leave the stride alone when the boots are apart fore and aft.
function separate(left: Vector3, right: Vector3, yaw: number, bias: number, passing: number) {
  const dx = right.x - left.x, dz = right.z - left.z
  const distance = Math.hypot(dx, dz)
  if (distance > 0.34) return 0
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const spread = 0.05 * (1 - ease(0.085, 0.34, distance))
  const toRight = spread * (0.5 + 0.5 * bias)
  right.x += c * toRight
  right.z -= s * toRight
  left.x -= c * (spread - toRight)
  left.z += s * (spread - toRight)
  const gap = Math.hypot(right.x - left.x, right.z - left.z)
  const clearance = 0.176 * (1 - ease(0.025, 0.289, gap))
  if (clearance <= 0) return 0
  // Keep the same passing foot through the crossover, even when a
  // reversal changes which ankle would be higher in the ordinary stride.
  if (!passing) passing = left.y > right.y ? -1 : 1
  if (passing < 0) left.y = Math.max(left.y, right.y + clearance)
  else right.y = Math.max(right.y, left.y + clearance)
  return passing
}

export class Locomotion {
  gait = 0
  move = 0
  run = 0
  lateral = 0
  forward = 1
  speed = 0
  twist = Math.PI
  private initialized = false
  readonly pivot = new Pivot()
  readonly origin = new Vector3()
  private readonly leftLock = new FootLock()
  private readonly rightLock = new FootLock()
  private yaw = 0
  private stride = 0.56
  private duty = 0.55
  private travelling = 0
  private free = false
  private brace = 0
  private recover = 0
  private momentumX = 0
  private momentumZ = 0
  private load = 0
  private pressure = 0
  private reach = 0
  private thrust = false
  private push = 0
  private passing = 0
  private braking = 0
  private stagger = -1
  private catchSide = 1
  private readonly catchStep = new Vector3()

  get turn() { return this.pivot.turn }
  get travelYaw() { return this.travelling }

  advance(a: Actor, dt: number) {
    this.twist = this.initialized ? 19.5 * dt : Math.PI
    this.initialized = true
    this.yaw = a.yaw
    this.origin.set(a.x, 0, a.z)
    this.free = a.action === 'idle' || a.action === 'guard' || a.action === 'slip'
    this.pivot.update(a, dt, this.move)
    if (a.action === 'stagger') {
      // Select a foot on impact and keep that choice even if the player
      // turns the mouse mid-step. hitYaw points away from the attacker.
      const direction = a.hitYaw - a.yaw
      this.catchStep.set(-Math.sin(direction), 0, -Math.cos(direction))
      const step = Math.max(a.progress, Math.min(0.41, a.elapsed * 3.5))
      if (this.stagger < 0 || step < this.stagger) {
        this.catchSide = this.catchStep.x * 0.187 + this.catchStep.z * 0.157 > 0 ? 1 : -1
      }
      this.catchStep.multiplyScalar(0.107 + 0.102 * a.hitPower)
      this.stagger = step
    } else this.stagger = -1
    // The action clock supplies the lunge. Do not count it as another
    // running stride while the front foot is receiving the rider's weight.
    const attacking = a.action === 'attack'
    this.recover = attacking && a.phase === 'recover' ? a.phaseT : 0
    this.brace = !attacking ? 0 : a.phase === 'windup' ? ease(0.26, 0.563, a.phaseT)
      : 1 - ease(0.55, 0.941, this.recover)
    this.thrust = a.attack === 'thrust'
    this.push = this.thrust && a.phase === 'active' ? ease(0.18, 0.58, a.phaseT) : 0
    // Keep the lead ankle inside the leg's reach when the sweep uncoils.
    this.reach = a.attack === 'sweep' ? 0.012 : this.thrust ? 0.087 :
      a.attack === 'rise' ? -0.165 : a.attack === 'reverse' ? -0.067 : a.attack === 'collar' ? -0.033 : 0
    const speed = Math.hypot(a.vx, a.vz)
    const moving = this.free || (attacking && this.brace < 0.79)
    const goal = moving ? Math.min(a.sprinting ? 8.5 : 4.6, speed) : 0
    const blend = 1 - Math.exp(-dt * 15)
    this.speed += blend * (goal - this.speed)
    this.run += blend * ((a.sprinting ? ease(2, 6.3, speed) : 0) - this.run)
    const drive = Math.max(goal, this.speed * 0.47)
    this.move += blend * (ease(0.22, 1.71, drive) - this.move)

    // A stop closes the free foot first. Keep the loaded foot in place
    // until weight has transferred. The decaying gait blend times both.
    if (!this.free || goal > 0.86 || this.move < 0.025) this.braking = 0
    else if (!this.braking && goal < this.speed * 0.78 && this.move > 0.43 && this.move < 0.8) {
      this.braking = this.gait < Math.PI ? 1 : -1
    }

    // Express motion in the turning pelvis frame. A reversal passes through
    // zero drive. A camera flick can rotate the view before the next step.
    const basis = a.yaw + this.pivot.hips
    const c = Math.cos(basis), s = Math.sin(basis)
    if (goal > 0.12) {
      const x = (a.vx * c - a.vz * s) / speed
      const z = -(a.vx * s + a.vz * c) / speed
      const align = 1 - Math.exp(-dt * (x * this.lateral + z * this.forward < 0 ? 13 : 25))
      this.lateral += align * (x - this.lateral)
      this.forward += align * (z - this.forward)
    }
    // On a diagonal retreat the knees open away from the travelling side.
    // Keep the upper body looking down the aim line while the hips steer.
    const heading = -Math.atan2(this.lateral, Math.max(0.14, Math.abs(this.forward)))
    const retreat = ease(0.07, 0.61, -this.forward)
    const strideYaw = heading * (1 - 2 * retreat) * (0.69 + this.run * 0.21) * this.move
    this.travelling += (strideYaw * (this.free ? 1 : 0.22) - this.travelling) * (1 - Math.exp(-dt * 14))

    // World velocity lag gives a short load on acceleration, hard braking
    // and direction changes. A mouse turn alone never creates a false push.
    const dx = (this.free ? a.vx : 0) - this.momentumX
    const dz = (this.free ? a.vz : 0) - this.momentumZ
    const follow = 1 - Math.exp(-dt * 10)
    this.momentumX += dx * follow
    this.momentumZ += dz * follow
    this.load += blend * ((this.free ? clamp(Math.hypot(dx, dz) / 4.5) : 0) - this.load)
    this.pressure += blend * ((this.free ? clamp((c * dx - s * dz) / 4.5, -1, 1) : 0) - this.pressure)
    this.pivot.shift -= 0.053 * this.pressure

    // Sound and sand observe the same right/left half-cycle crossings.
    this.stride = 0.56 + 0.234 * ease(0, 4, this.speed) + 0.176 * this.run
    const frequency = cyclesPerSecond(this.speed, this.run)
    this.duty = this.speed > .001 ? this.stride * frequency / this.speed : .55
    this.gait = (this.gait + dt * twoPi * frequency) % twoPi
  }

  legs(rig: Rig, p: Pose) {
    const { joint: j } = rig
    const catchUp = ease(0, 0.41, this.stagger)
    const gather = ease(0.41, 0.63, this.stagger)
    const weight = (1 - catchUp) * this.move * (1 - p.tuck) * (1 - p.kick) * (1 - p.step * 0.86) * (1 - this.brace)
    const travelYaw = this.travelling * (1 - p.tuck) * (1 - p.kick) * (1 - p.step)
    const steering = ease(0.16, 0.76, weight)
    const lateral = Math.abs(this.lateral)
    const retreat = Math.max(0, -this.forward)
    const jog = ease(1.5, 4.25, this.speed)
    const driveLine = jog * ease(.46, .97, this.forward) * (1 - lateral)
    const extent = 0.982 - 0.042 * jog - 0.048 * this.run - 0.038 * lateral
    const stance = this.duty * extent
    const height = (0.099 + 0.105 * jog + 0.174 * this.run) * (1 - 0.32 * lateral - 0.39 * retreat)
    const recover = ease(0.013, 0.296, this.recover)
    // In the long thrust the pelvis travels beyond the grounded rear leg.
    // Land early, then roll the trailing heel off before reaching full span.
    const drive = this.thrust && this.recover === 0
    const lead = drive ? Math.min(1, p.step / 0.665) : p.step
    const push = this.push
    if (this.free) {
      const compress = (0.055 * this.load + 0.014 * lateral * weight + .049 * retreat * this.run) * (1 - p.intercept)
      j.hips.position.y -= compress
      j.chest.position.y -= compress
      j.head.position.y -= compress
    }
    for (let s = -1; s <= 1; s += 2) {
      const right = s === 1
      const boot = right ? j.footR : j.footL
      const foot = boot.position
      const phase = (this.gait / twoPi + (right ? 0 : 0.5)) % 1
      const swing = clamp((phase - stance) / (1 - stance))
      const lift = Math.sin(swing * Math.PI)
      // Hermite tangents match the backward stance velocity at both ends.
      // The heel folds up behind the knee, then reaches forward and draws
      // back just before contact. The leading foot clears the passing leg.
      const tangent = swing * (1 - swing) * (1 - 2 * swing) * (1 - stance) / this.duty
      const along = phase < stance ? extent * 0.5 - phase / this.duty :
        (ease(0, 1, swing) - 0.5) * extent - tangent
      // Strike closer to the pelvis. With the ankle tucked behind the
      // thigh in recovery, carry the knee through before unfolding the shin.
      const tuckBack = driveLine * (.038 + .072 * this.run) * Math.cos(twoPi * swing)
      const travel = (this.stride * along - tuckBack) * weight
      const side = s * (0.187 - (0.054 + 0.046 * driveLine) * weight - 0.062 * p.tuck + lift * weight * (0.017 + 0.048 * lateral))

      // Receive the lunge on the forward boot. Gather the rear boot first
      // so the lead can recover without a two-foot hop.
      const shift = right ? lead : p.step * (1 - recover)
      const advance = right ? -0.497 - this.reach : 0.363 + this.reach
      const step = right ? Math.sin(Math.PI * shift) : Math.sin(Math.PI * (recover + push)) * p.step
      foot.set(
        side * Math.cos(travelYaw) + this.lateral * travel * 0.956 - shift * 0.045,
        ankleY + weight * lift * height * (1.41 - 0.95 * swing + driveLine * (.44 - .53 * swing)) + (right ? 0.087 : 0.049) * step,
        ((right ? 0.141 : -0.157) + advance * shift) * (1 - weight) * (1 - p.tuck) - this.forward * travel
          - side * Math.sin(travelYaw),
      )
      const runningYaw = this.pivot.hips * steering
      foot.applyAxisAngle(axisY, runningYaw)
      let toe = weight * lift * (swing * 1.42 - 1.12) * (1 - 0.36 * lateral - 0.47 * retreat)
        + step * (right ? 0.183 : -0.145)
      let yaw = -(0.258 - 0.15 * weight) * s + travelYaw + runningYaw
      yaw += this.pivot.place(foot, right, (1 - steering) * (1 - p.tuck) * (1 - p.step))
      // Keep the world anchor through toe-off. Fade its correction while
      // the foot is airborne, so a change of heading cannot drag the sole.
      let support = this.free ? ease(0.045, 0.45, weight) * (1 - ease(0, 0.31, swing))
        : this.brace * (right ? ease(0.98, 1, lead) : 1 - recover - push) * (1 - p.tuck)
      if (this.braking) {
        const loaded = s === this.braking
        const close = loaded ? ease(0.39, 0.04, this.move) : ease(0.77, 0.39, this.move)
        foot.lerp(end.set(s * 0.187, ankleY, s * 0.157), close)
        foot.y += Math.sin(Math.PI * close) * (loaded ? 0.087 : 0.048)
        toe *= 1 - close
        yaw += (-s * 0.258 - yaw) * close
        support = loaded ? 1 - close : ease(0.98, 1, close)
      }
      if (this.stagger >= 0) {
        if (s === this.catchSide) {
          const reach = catchUp * (1 - ease(0.63, 1, this.stagger))
          const lift = Math.sin(reach * Math.PI)
          foot.addScaledVector(this.catchStep, reach)
          foot.y += 0.071 * lift
          toe += 0.13 * lift
          support = ease(0.98, 1, reach)
        } else {
          // Keep the other sole down until the catch, then draw it under
          // the hips before bringing the leading foot back to stance.
          foot.y += 0.046 * Math.sin(gather * Math.PI)
          support = 1 - gather
        }
      }
      yaw = (right ? this.rightLock : this.leftLock).fit(foot, yaw, this.origin, this.yaw, support)
      // After flat support, lift the heel around the stationary toe.
      // The heel starts rolling before the swing so the shin can extend
      // without dragging the ball of the foot backwards across the ground.
      if (this.free && driveLine > 0 && !this.braking && this.stagger < 0) {
        const rollOff = driveLine * weight * ease(.91 * stance, stance + .05, phase)
          * (1 - ease(.045, .42, swing))
        const angle = -.51 * rollOff
        const arc = .221 * (Math.cos(angle) - 1) + ankleY * Math.sin(angle)
        foot.x += Math.sin(yaw) * arc
        foot.z += Math.cos(yaw) * arc
        toe += angle
      }
      if (p.kick > 0) {
        const chamber = ease(0, 0.5, p.kick), extend = ease(0.5, 1, p.kick)
        if (right) {
          foot.lerp(end.set(0.057, 0.456 + 0.392 * extend, -0.277 - 0.723 * extend), chamber)
          toe = chamber * (-0.78 + extend * 1.97)
          yaw *= 1 - chamber
        } else {
          foot.lerp(end.set(-0.166, ankleY, 0.046), chamber)
          yaw += (0.548 - yaw) * chamber
        }
      }
      if (p.landing > 0) {
        foot.lerp(right ? end.set(0.247, ankleY, -0.312) : end.set(-0.189, 0.166, 0.497), p.landing)
        toe -= (right ? 0 : 0.91) * p.landing
        yaw += (right ? -0.09 : 0.326) * p.landing
      }
      if (p.tuck > 0) {
        foot.y += p.tuck * 0.056
        foot.z += p.tuck * 0.184
        toe -= 0.631 * p.tuck
      }
      // Heel and toe are unequal distances from the ankle. Keep the
      // descending edge of the tread above the sand during a running swing.
      const roll = s * 0.052 * lift * weight
      if (this.free && (lift > 0 || (driveLine > 0 && toe < 0 && this.stagger < 0))) {
        const edge = toe < 0 ? -0.221 : 0.077
        const minimum = ankleY * Math.cos(toe) + edge * Math.sin(toe) + Math.abs(roll) * 0.066
        foot.y = Math.max(foot.y, minimum)
      }
      boot.rotation.set(toe, yaw, roll, 'YXZ')
    }
    this.passing = this.free && weight > 0.01
      ? separate(j.footL.position, j.footR.position, travelYaw + this.pivot.hips,
        this.leftLock.load - this.rightLock.load, this.passing)
      : 0
    out.set(1, 0, 0).applyQuaternion(j.hips.quaternion)
    for (let s = -1; s <= 1; s += 2) {
      const right = s === 1
      const foot = (right ? j.footR : j.footL).position
      hipRoot(rig, s, root)
      // Restrict the projected step to the distance available from hip height.
      // This preserves the sole's ground contact when a long stride turns.
      const dx = foot.x - root.x, dz = foot.z - root.z
      const span = Math.hypot(dx, dz)
      const budget = Math.sqrt(Math.max(0.009, 0.899 ** 2 - (foot.y - root.y) ** 2))
      if (span > budget && p.kick < 0.5) {
        foot.x = root.x + dx * budget / span
        foot.z = root.z + dz * budget / span
      }
      pole.set(s * (0.278 - 0.19 * weight * driveLine + 0.28 * p.tuck), 0.03, -1)
      pole.applyAxisAngle(axisY, travelYaw + this.pivot.hips * (1 - p.tuck) * (1 - p.step)
        + p.pivot * 0.009 * p.step)
      chain(right ? j.thighR : j.thighL, right ? j.shinR : j.shinL, root, foot, pole, out, thigh, shin)
    }
  }
}
