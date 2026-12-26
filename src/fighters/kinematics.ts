import { Matrix4, Vector3 } from 'three'
import type { Bone } from 'three'
import type { Actor } from '../shared'
import { clamp, ease, rad } from './choreography'
import type { Pose } from './choreography'
import type { Rig } from './tailor'
import { FootLock, Pivot } from './pivot'

export const thigh = 0.441
export const shin = 0.442
export const upper = 0.316
export const lower = 0.27
export const ankleY = 0.089
const twoPi = Math.PI * 2
const zAxis = new Vector3(0, 0, 1), xAxis = new Vector3(1, 0, 0)

// Scratch vectors, reused across rigs. An update is synchronous and never yields.
const axisX = new Vector3(), axisY = new Vector3(), axisZ = new Vector3()
const work = new Matrix4()
const delta = new Vector3(), bend = new Vector3(), middle = new Vector3()
const start = new Vector3(), end = new Vector3(), pole = new Vector3(), out = new Vector3()
const offset = new Vector3()
const foot = new Vector3(), root = new Vector3()
const previous = new Vector3(), normal = new Vector3()

/** Transport the previous reference into the new plane before correcting
 * it. This prevents an instantaneous half-turn as the elbow passes the
 * shoulder line, where a projected pole has no well-defined direction. */
function followReference(value: Vector3, old: Vector3, axis: Vector3, limit: number) {
  if (limit >= Math.PI) return
  old.addScaledVector(axis, -old.dot(axis))
  if (old.lengthSq() < 0.00004) return
  old.normalize()
  const angle = Math.atan2(normal.crossVectors(old, value).dot(axis), old.dot(value))
  if (Math.abs(angle) <= limit) return
  value.copy(old).applyAxisAngle(axis, Math.sign(angle) * limit)
}

/** The rest axis for a long bone is -Y. Avoid any arbitrary twist from
 * setFromUnitVectors by carrying an explicit lateral reference. */
export function segment(
  bone: Bone, a: Vector3, b: Vector3, lateral: Vector3, length: number, twist = Math.PI,
) {
  bone.position.copy(a)
  axisY.subVectors(a, b)
  const d = axisY.length()
  if (d < 0.00001) return
  axisY.multiplyScalar(1 / d)
  axisZ.crossVectors(lateral, axisY)
  if (axisZ.lengthSq() < 0.0002) axisZ.crossVectors(Math.abs(axisY.z) > 0.9 ? xAxis : zAxis, axisY)
  axisZ.normalize()
  if (twist < Math.PI) followReference(axisZ, previous.copy(zAxis).applyQuaternion(bone.quaternion), axisY, twist)
  axisX.crossVectors(axisY, axisZ)
  bone.quaternion.setFromRotationMatrix(work.makeBasis(axisX, axisY, axisZ))
  bone.scale.y = Math.min(d / length, 1.14)
}

/** Two-segment inverse kinematics. The elbow or knee follows a pole direction,
 * preserving bend handedness at full extension and during reversals. */
function chain(
  a: Bone, b: Bone, from: Vector3, to: Vector3, guide: Vector3,
  lateral: Vector3, first: number, second: number, twist = Math.PI,
) {
  delta.subVectors(to, from)
  const d = Math.max(0.0001, delta.length())
  delta.multiplyScalar(1 / d)
  const stretch = Math.max(d / (first + second - 0.001), 1)
  const along = clamp((d * d + (first ** 2 - second ** 2) * stretch ** 2) / (2 * d), 0, first * stretch)
  const arc = Math.sqrt(Math.max(0, (first * stretch) ** 2 - along * along))
  bend.copy(guide).addScaledVector(delta, -guide.dot(delta))
  if (bend.lengthSq() < 0.0001) bend.copy(Math.abs(delta.x) < 0.9 ? xAxis : zAxis)
    .addScaledVector(delta, -bend.dot(delta))
  bend.normalize()
  if (twist < Math.PI) {
    // Near full extension the pole no longer controls a large arc. Let the
    // incoming guard choose a fresh direction as the arm folds again.
    const limit = twist * (1.17 + 1.96 * (1 - ease(0.008, 0.09, arc)))
    followReference(bend, previous.subVectors(b.position, a.position), delta, limit)
  }
  middle.copy(from).addScaledVector(delta, along).addScaledVector(bend, arc)
  segment(a, from, middle, lateral, first, twist)
  segment(b, middle, to, lateral, second, twist)
}

export function armRoot(rig: Rig, sign: number, target: Vector3) {
  const { chest } = rig.joint
  return target.set(sign * 0.203, 0.408, -0.006).applyQuaternion(chest.quaternion).add(chest.position)
}

export function hipRoot(rig: Rig, sign: number, target: Vector3) {
  const { hips } = rig.joint
  return target.set(sign * 0.098, 0, 0).applyQuaternion(hips.quaternion).add(hips.position)
}

export function copyGrip(rig: Rig) {
  const { weapon, handR } = rig.joint
  weapon.position.copy(handR.position)
  weapon.quaternion.copy(handR.quaternion)
}

function arms(rig: Rig, pose: Pose, twist: number, actor: Actor) {
  const { handL, handR } = rig.joint
  let yaw = pose.edge.x * rad, pitch = (pose.edge.y - 90) * rad
  if (actor.action === 'roll') {
    // Carry the blade parallel to the shoulder-roll axis. The same fixed
    // grip for a side roll would bury the point on the low shoulder.
    const direction = actor.moveYaw - actor.yaw
    const across = (Math.PI / 2 - direction) % Math.PI
    const target = across < 0 ? across + Math.PI : across
    yaw += (target - 117 * rad) * pose.tuck
    pitch -= 4 * rad * pose.tuck
  }
  handR.rotation.set(pitch, -yaw, 0, 'YXZ')
  handR.rotateY(pose.edge.z * rad)
  handL.rotation.set(
    (-6 - pose.tuck * 24 + pose.protect * 49) * rad,
    (-13 - pose.protect * 8 + pose.tuck * 26) * rad,
    (-39 - pose.protect * 27 + pose.tuck * 29) * rad, 'YXZ',
  )
  solveArms(rig, pose, pose.knife, pose.check, twist)
}

export function solveArms(
  rig: Rig, pose: Pose, grip: Vector3, free: Vector3, twist: number,
  mount?: { shoulder: Vector3, wrist: Vector3, extension: number },
) {
  const j = rig.joint
  const { handL, handR } = j
  for (const s of [-1, 1]) {
    const right = s === 1, hand = right ? handR : handL
    const upperArm = right ? j.upperR : j.upperL, lowerArm = right ? j.lowerR : j.lowerL
    if (mount) {
      start.copy(mount.shoulder)
      start.x *= s
      out.set(1, 0, 0)
    } else {
      armRoot(rig, s, start)
      out.set(1, 0, 0).applyQuaternion(j.chest.quaternion)
    }
    offset.set(right ? 0.022 : 0, right ? -0.037 : 0, right ? 0.056 : 0.026).applyQuaternion(hand.quaternion)
    if (mount) {
      offset.x += s * mount.wrist.x
      offset.y += mount.wrist.y
      offset.z += mount.wrist.z
    }
    end.copy(right ? grip : free).add(offset)
    // The chest can pull the arm up to its limit. Prevent disconnected wrists
    // on extreme poses, without snapping the hand back when nearly straight.
    const limit = upper + lower + (mount?.extension ?? 0.038)
    if (end.distanceToSquared(start) > limit ** 2) {
      end.sub(start).setLength(limit).add(start)
    }
    hand.position.copy(end).sub(offset)
    pole.set(s * (0.78 + 0.362 * pose.reach), -1.26 + 0.54 * pose.tuck, 0.76)
    chain(upperArm, lowerArm, start, end, pole, out, upper, lower, twist)
    segment(right ? j.wristR : j.wristL, end, hand.position, out, 0.091, twist)
  }
  copyGrip(rig)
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
  private stride = 0.84
  private travelling = 0
  private free = false
  private brace = 0
  private recover = 0

  get turn() { return this.pivot.turn }
  get travelYaw() { return this.travelling }

  advance(a: Actor, dt: number) {
    this.twist = this.initialized ? 19.5 * dt : Math.PI
    this.initialized = true
    const speed = Math.hypot(a.vx, a.vz)
    const walking = a.action === 'idle' || a.action === 'guard' || a.action === 'attack'
    // Root-motion lunges are authored separately from the travelling gait.
    const attacking = a.action === 'attack'
    this.recover = attacking && a.phase === 'recover' ? a.phaseT : 0
    this.brace = !attacking ? 0 : a.phase === 'windup' ? ease(0.26, 0.563, a.phaseT)
      : 1 - ease(0.55, 0.941, this.recover)
    const moving = walking && this.brace < 0.79
    const goal = moving ? Math.min(a.sprinting ? 8.5 : 4.6, speed) : 0
    const blend = 1 - Math.exp(-dt * 15)
    const yaw = a.yaw
    this.yaw = yaw
    this.origin.set(a.x, 0, a.z)
    this.free = a.action === 'idle' || a.action === 'guard'
    this.pivot.update(a, dt, this.move)
    this.speed += blend * (goal - this.speed)
    this.run += blend * ((a.sprinting ? ease(2, 6.3, speed) : 0) - this.run)
    this.move += blend * (ease(0, 1.71, goal) - this.move)
    if (goal > 0.12) {
      const x = (a.vx * Math.cos(yaw) - a.vz * Math.sin(yaw)) / speed
      const z = -(a.vx * Math.sin(yaw) + a.vz * Math.cos(yaw)) / speed
      const align = 1 - Math.exp(-dt * 29)
      this.lateral += align * (x - this.lateral)
      this.forward += align * (z - this.forward)
    }
    const heading = -Math.atan2(this.lateral, Math.max(0.147, Math.abs(this.forward)))
    const strideYaw = heading * (0.625 + this.run * 0.27) * this.move * (this.free ? 1 : 0.22)
    this.travelling += (strideYaw - this.travelling) * (1 - Math.exp(-dt * 13))
    const span = 0.56 + 0.234 * ease(0, 4, this.speed) + 0.176 * this.run
    this.stride = span
    const duty = 0.55 - 0.207 * ease(1, 4.3, this.speed) - 0.088 * this.run
    this.gait = (this.gait + dt * this.speed * twoPi * duty / span) % twoPi
  }

  legs(rig: Rig, p: Pose) {
    const { joint: j } = rig
    const duty = 0.55 - 0.207 * ease(1, 4.3, this.speed) - 0.088 * this.run
    const weight = this.move * (1 - p.tuck) * (1 - p.kick) * (1 - p.step * 0.86) * (1 - this.brace)
    const travelYaw = this.travelling * (1 - p.tuck) * (1 - p.kick) * (1 - p.step)
    for (const s of [-1, 1]) {
      const right = s === 1
      const boot = right ? j.footR : j.footL
      hipRoot(rig, s, root)
      const phase = (this.gait / twoPi + (right ? 0 : 0.5)) % 1
      const swing = clamp((phase - duty) / (1 - duty))
      const lift = Math.sin(swing * Math.PI)
      const swingZ = phase < duty ? 0.5 - phase / duty : ease(0, 1, swing) - 0.5
      const travel = this.stride * swingZ * weight
      // The rear foot holds the lunge, then takes its recovery step before
      // the front foot lifts. No two-foot hop during a stationary cut.
      const recover = ease(0.013, 0.296, this.recover)
      const shift = right ? p.step : p.step * (1 - recover)
      const advance = right ? -0.497 : 0.363
      const side = s * (0.187 - 0.054 * weight - 0.062 * p.tuck)
      const step = right ? Math.sin(Math.PI * shift) : Math.sin(Math.PI * recover) * p.step
      foot.set(
        side * Math.cos(travelYaw) + this.lateral * travel * 0.956 - shift * 0.045,
        ankleY + weight * lift * (0.137 + 0.176 * this.run) * (1.4 - swing)
          + (right ? 0.081 : 0.038) * step,
        (s * 0.157 + advance * shift) * (1 - weight) * (1 - p.tuck) - this.forward * travel
          - side * Math.sin(travelYaw),
      )
      let toe = weight * lift * (swing * 1.49 - 1.017) + step * (right ? 0.164 : -0.102)
      let yaw = -(0.258 - 0.15 * weight) * s + travelYaw
      yaw += this.pivot.place(foot, right, (1 - weight) * (1 - p.tuck) * (1 - p.step))
      const support = this.free && phase < duty ? ease(0.31, 0.8, weight) * (1 - ease(0.777, 1, phase / duty))
        : this.brace * (right ? ease(0.874, 1, p.step) : 1 - recover) * (1 - p.tuck)
      yaw = (right ? this.rightLock : this.leftLock).fit(foot, yaw, this.origin, this.yaw, support)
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
      // Restrict the projected step to the distance available from hip height.
      // This preserves the sole's ground contact when a long stride turns.
      const dx = foot.x - root.x, dz = foot.z - root.z
      const span = Math.hypot(dx, dz)
      const budget = Math.sqrt(Math.max(0.009, 0.899 ** 2 - (foot.y - root.y) ** 2))
      if (span > budget && p.kick < 0.5) {
        foot.x = root.x + dx * budget / span
        foot.z = root.z + dz * budget / span
      }
      out.set(1, 0, 0).applyQuaternion(j.hips.quaternion)
      pole.set(s * (0.278 + 0.28 * p.tuck), 0.03, -1)
      pole.applyAxisAngle(axisY.set(0, 1, 0), travelYaw + this.pivot.hips * (1 - p.tuck) * (1 - p.step))
      chain(right ? j.thighR : j.thighL, right ? j.shinR : j.shinL, root, foot, pole, out, thigh, shin)
      boot.position.copy(foot)
      boot.rotation.set(toe, yaw, s * 0.052 * lift * weight, 'YXZ')
    }
  }
}

export function animateBody(rig: Rig, p: Pose, gait: Locomotion, a: Actor) {
  const { hips, chest, head } = rig.joint
  const free = a.action === 'idle' || a.action === 'guard'
  const tracking = free ? 1 - p.intercept : a.phase === 'windup' ? 1 - ease(0.01, 0.68, a.phaseT) : 0
  const turn = gait.turn * tracking
  const upperYaw = (gait.pivot.chest + gait.travelYaw * (0.266 + 0.181 * gait.run)) * tracking
  hips.position.copy(p.hips)
  hips.position.x += gait.pivot.shift * tracking
  hips.position.y -= Math.abs(gait.pivot.shift) * 0.51 * tracking
  const swivel = p.torso.y * 0.43 - 7 + 14 * Math.cos(gait.gait) * gait.move
  const hipYaw = swivel * rad + (gait.travelYaw + gait.pivot.hips) * tracking
  hips.rotation.set(-p.torso.x * 0.25 * rad, hipYaw, p.torso.z * 0.23 * rad, 'YXZ')
  chest.position.set(0, 0.131, 0).applyQuaternion(hips.quaternion).add(hips.position)
  const lean = (turn * 0.013 - gait.lateral * gait.move * 0.102) * tracking
  chest.rotation.set(-p.torso.x * rad, p.torso.y * rad + upperYaw, p.torso.z * rad + lean, 'YXZ')
  head.position.set(0, 0.621, -0.026).applyQuaternion(chest.quaternion).add(chest.position)
  const gaze = clamp(p.torso.y * 0.176 + turn * 0.84, -33, 33)
  const look = p.torso.x * 0.32 + 2 + p.tuck * 38
  head.rotation.set(-look * rad, gaze * rad + gait.pivot.head * tracking, p.torso.z * rad * 0.39 + lean * 0.54, 'YXZ')
  gait.legs(rig, p)
  // Rotate the IK targets with the shoulder line. Undo the transform before
  // evaluating first-person hands in camera coordinates.
  if (upperYaw) {
    axisY.set(0, 1, 0)
    p.knife.applyAxisAngle(axisY, upperYaw)
    p.check.applyAxisAngle(axisY, upperYaw)
    p.edge.x -= upperYaw / rad
  }
  arms(rig, p, gait.twist, a)
  if (upperYaw) {
    axisY.set(0, 1, 0)
    p.knife.applyAxisAngle(axisY, -upperYaw)
    p.check.applyAxisAngle(axisY, -upperYaw)
    p.edge.x += upperYaw / rad
  }
  const mesh = rig.mesh
  mesh.position.set(0, p.sink, 0)
  mesh.quaternion.identity()
  if (p.roll !== 0 && p.roll < 1) {
    const dir = a.moveYaw - a.yaw
    const axis = axisX.set(Math.cos(dir), 0, -Math.sin(dir))
    mesh.quaternion.setFromAxisAngle(axis, -twoPi * p.roll)
    const pivot = p.hips.y + 0.091
    mesh.position.set(0, -pivot, 0).applyQuaternion(mesh.quaternion)
    mesh.position.y += pivot
    // Support the tucked roll on whichever shoulder, boot or hip is lowest.
    let lowest = Infinity
    for (const key of rollSupport) {
      const y = offset.copy(rig.joint[key].position).applyQuaternion(mesh.quaternion).y + mesh.position.y
      const radius = key === 'head' ? 0.142 : key === 'hips' || key === 'chest' ? 0.188 : 0.081
      lowest = Math.min(lowest, y - radius)
    }
    mesh.position.y -= lowest * Math.min(1, p.tuck * 1.25)
  }
}

const rollSupport = ['head', 'hips', 'chest', 'upperL', 'upperR', 'footL', 'footR',
  'handL', 'handR', 'shinL', 'shinR'] as const

