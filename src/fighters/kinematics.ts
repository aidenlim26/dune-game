import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Bone } from 'three'
import type { Actor } from '../shared'
import { clamp, ease, rad } from './choreography'
import type { Pose } from './choreography'
import type { Rig } from './tailor'
import type { Locomotion } from './locomotion'
export { Locomotion } from './locomotion'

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
const previous = new Vector3(), normal = new Vector3()
const lastGrip = new Quaternion(), edgeAim = new Quaternion(), inverse = new Quaternion()
const lastCheck = new Quaternion(), tilt = new Quaternion(), identity = new Quaternion()
const heel = new Vector3(), forearm = new Vector3()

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
function hinge(
  a: Bone, b: Bone, from: Vector3, to: Vector3, guide: Vector3,
  first: number, second: number, twist: number,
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
}

export function chain(
  a: Bone, b: Bone, from: Vector3, to: Vector3, guide: Vector3,
  lateral: Vector3, first: number, second: number, twist = Math.PI, hingeTwist = twist,
) {
  hinge(a, b, from, to, guide, first, second, hingeTwist)
  segment(a, from, middle, lateral, first, twist)
  segment(b, middle, to, lateral, second, twist)
}

export function armRoot(rig: Rig, sign: number, target: Vector3) {
  const { chest } = rig.joint
  return target.set(sign * 0.183, 0.408, -0.006).applyQuaternion(chest.quaternion).add(chest.position)
}

export function hipRoot(rig: Rig, sign: number, target: Vector3) {
  const { hips } = rig.joint
  return target.set(sign * 0.091, 0, 0).applyQuaternion(hips.quaternion).add(hips.position)
}

export function copyGrip(rig: Rig) {
  const { weapon, handR } = rig.joint
  weapon.position.copy(handR.position)
  weapon.quaternion.copy(handR.quaternion)
}

function elbowGuide(pose: Pose, s: number) {
  const lift = Math.max(0, pose.elbow)
  pole.set(
    s * (0.78 + 0.362 * pose.reach + 0.964 * pose.elbow),
    -1.26 + 0.54 * pose.tuck + lift * (s > 0 ? 1.32 : 0.92),
    0.76 + 0.23 * lift,
  )
  // On a running backswing the forearm points forward even when the
  // hand passes the hip. Keep the elbow guide behind that line.
  const backswing = Math.max(0, -pose.elbow) * (1 - pose.support)
  pole.y += 1.38 * backswing
  pole.z += 1.15 * backswing
  if (s < 0 && pose.support) {
    // The supporting arm crosses the chest. Guide that elbow forward,
    // clear of the rearward pole as it passes under the hilt.
    const open = clamp((pose.elbow + 0.83) / 1.85)
    pole.x += pose.support * (-0.27 - 0.38 * open - pole.x)
    pole.y += pose.support * (-1.26 + 1.386 * open - pole.y)
    pole.z += pose.support * (0.76 - 1.92 * open - pole.z)
  }
}

/** The heel of the fist must stay on the elbow side of the grip. Estimate
 * the elbow with the hand included in the lower segment, then turn the
 * knuckles around the hilt before solving the actual wrist and forearm.
 * At full extension the edge and forearm can be nearly parallel. Keep
 * the previous roll there instead of flipping the hand through 180°. */
function seatGrip(rig: Rig, pose: Pose, twist: number, elbowTurn: number) {
  const { upperR, lowerR, handR } = rig.joint
  armRoot(rig, 1, start)
  elbowGuide(pose, 1)
  hinge(upperR, lowerR, start, pose.knife, pole, upper, lower + 0.063, elbowTurn)
  forearm.subVectors(middle, pose.knife).normalize()
  inverse.copy(handR.quaternion).invert()
  lastGrip.premultiply(inverse)
  heel.copy(forearm).applyQuaternion(inverse)
  const target = Math.atan2(heel.x, heel.z) - Math.atan2(0.022, 0.056)
  const old = 2 * Math.atan2(lastGrip.y, lastGrip.w)
  const angle = Math.atan2(Math.sin(target - old), Math.cos(target - old))
  const gain = ease(0.011, 0.194, heel.x * heel.x + heel.z * heel.z)
  const step = twist * (1.33 - 0.86 * pose.support)
  handR.rotateY(twist >= Math.PI ? target : old + clamp(angle * gain, -step, step))
  heel.set(0.022, -0.037, 0.056).applyQuaternion(handR.quaternion).normalize()
  const flex = 0.32 + 0.42 * ease(0.79, -0.19, forearm.dot(heel))
  heel.lerp(forearm, flex).setLength(0.07)
}

// The free hand can pivot around the solved wrist. An extra elbow prediction
// here can choose the other bend direction when a frame spans a reversal.
function seatCheck(hand: Bone, elbow: Bone, wrist: Vector3) {
  forearm.subVectors(elbow.position, wrist).normalize()
  normal.copy(zAxis).applyQuaternion(hand.quaternion)
  if (normal.dot(forearm) < Math.SQRT1_2) {
    tilt.setFromUnitVectors(normal, forearm).rotateTowards(identity, Math.PI / 4)
    hand.quaternion.premultiply(tilt)
    hand.position.copy(wrist).sub(offset.set(0, 0, 0.026).applyQuaternion(hand.quaternion))
  }
}

function arms(rig: Rig, pose: Pose, twist: number, actor: Actor) {
  // Bound elbow rotation during a long display frame without slowing the
  // wrist around its hilt. A fresh rig has no prior elbow to follow.
  const elbowTurn = twist >= Math.PI ? twist : Math.min(twist, 0.4)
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
  lastGrip.copy(handR.quaternion)
  handR.rotation.set(pitch, -yaw, 0, 'YXZ')
  handR.rotateY(pose.edge.z * rad)
  edgeAim.copy(handR.quaternion)
  if (pose.reverse) handR.rotateZ(Math.PI * pose.reverse)
  seatGrip(rig, pose, twist, elbowTurn)
  lastCheck.copy(handL.quaternion)
  handL.rotation.set(
    (-6 - pose.tuck * 24 + pose.protect * 49 - 18 * pose.checkTurn + 13 * pose.support) * rad,
    (-13 - pose.protect * 8 + pose.tuck * 26 + 24 * pose.checkTurn - 36 * pose.support) * rad,
    (-39 - pose.protect * 27 + pose.tuck * 29 + 17 * pose.reach - 101 * pose.support) * rad, 'YXZ',
  )
  if (twist < Math.PI) handL.quaternion.copy(lastCheck.rotateTowards(handL.quaternion, twist * 1.72))
  solveArms(rig, pose, pose.knife, pose.check, elbowTurn, undefined, heel)
  rig.joint.weapon.quaternion.copy(edgeAim)
}

export function solveArms(
  rig: Rig, pose: Pose, grip: Vector3, free: Vector3, twist: number,
  mount?: { shoulder: Vector3, wrist: Vector3, extension: number },
  palm?: Vector3,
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
      // Roll the pauldron up as the sword elbow opens. The chest's bare
      // lateral axis becomes parallel to that arm midway through levelling.
      out.set(1, right ? pose.support * (0.79 + 0.41 * pose.elbow) : 0, 0).applyQuaternion(j.chest.quaternion)
    }
    if (right && palm) offset.copy(palm)
    else offset.set(right ? 0.022 : 0, right ? -0.037 : 0, right ? 0.056 : 0.026).applyQuaternion(hand.quaternion)
    if (mount) {
      offset.x += s * mount.wrist.x
      offset.y += mount.wrist.y
      offset.z += mount.wrist.z
    }
    end.copy(right ? grip : free).add(offset)
    if (!mount) {
      // A shoulder blade glides around the cage before the elbow locks.
      // The shell overlaps the chest through this small extra reach.
      delta.subVectors(end, start)
      const span = delta.length()
      if (span > 0.487) start.addScaledVector(delta, 0.048 * ease(0.487, 0.66, span) / span)
    }
    // The chest can pull the arm up to its limit. Prevent disconnected wrists
    // on extreme poses, without snapping the hand back when nearly straight.
    const limit = upper + lower + (mount?.extension ?? 0.038)
    if (end.distanceToSquared(start) > limit ** 2) {
      end.sub(start).setLength(limit).add(start)
    }
    hand.position.copy(end).sub(offset)
    elbowGuide(pose, s)
    let turn = twist
    if (!right && !mount) {
      // When the new reach points along the old upper arm, the projected
      // elbow direction vanishes. Prefer the guide until it is stable again.
      previous.subVectors(lowerArm.position, upperArm.position)
      forearm.subVectors(end, start).normalize()
      turn += Math.PI * ease(0.82, 0.98, previous.dot(forearm) / upper)
    }
    chain(upperArm, lowerArm, start, end, pole, out, upper, lower, twist, turn)
    if (!right && !mount) seatCheck(hand, lowerArm, end)
    segment(right ? j.wristR : j.wristL, end, hand.position, out, 0.091, twist)
  }
  copyGrip(rig)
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
  const swivel = p.torso.y * 0.43 - 7 + p.pivot + 14 * Math.cos(gait.gait) * gait.move
  const hipYaw = swivel * rad + (gait.travelYaw + gait.pivot.hips) * tracking
  hips.rotation.set(-p.torso.x * 0.25 * rad, hipYaw, p.torso.z * 0.23 * rad, 'YXZ')
  chest.position.set(0, 0.131, 0).applyQuaternion(hips.quaternion).add(hips.position)
  const lean = (turn * 0.013 - gait.lateral * gait.move * 0.102) * tracking
  chest.rotation.set(-p.torso.x * rad, p.torso.y * rad + upperYaw, p.torso.z * rad + lean, 'YXZ')
  head.position.set(0, 0.621, -0.026).applyQuaternion(chest.quaternion).add(chest.position)
  const gaze = clamp(p.torso.y * 0.176 + turn * 0.84, -33, 33)
  const look = p.torso.x * 0.32 + 2 + p.tuck * 38
  head.rotation.set(
    -(look + p.flinch.x) * rad,
    (gaze + p.flinch.y) * rad + gait.pivot.head * tracking,
    (p.torso.z * 0.39 + p.flinch.z) * rad + lean * 0.54, 'YXZ',
  )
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

