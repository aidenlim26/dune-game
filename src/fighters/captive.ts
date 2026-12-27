import { Vector3 } from 'three'
import { Pose } from './choreography.ts'
import { articulate } from './digits.ts'
import { hipRoot, segment, shin, solveArms, thigh } from './kinematics.ts'
import type { Rig } from './tailor.ts'

const pose = new Pose()
const hip = new Vector3(), knee = new Vector3(), lateral = new Vector3(1, 0, 0)

// Kneel on two fixed knees, wrists drawn together. The arm solver keeps the
// bindings still while breathing and looking up move the shoulder line.
export function kneel(rig: Rig, time: number) {
  const j = rig.joint
  const breath = Math.sin(time * 2.37)
  const glance = Math.max(0, Math.sin(time * .91)) ** 3
  j.hips.position.set(0, .405, 0)
  j.chest.position.set(0, .536, 0)
  j.chest.rotation.x = -.29 + .025 * breath + glance * .044
  j.head.position.set(0, .621, -.026).applyQuaternion(j.chest.quaternion).add(j.chest.position)
  j.head.rotation.set(-.52 + .42 * glance, .18 * Math.sin(time * 1.21), .06 * breath)
  for (const side of [-1, 1]) {
    const right = side > 0
    hipRoot(rig, side, hip)
    knee.set(.148 * side, .091, -.305)
    const foot = right ? j.footR : j.footL
    foot.position.set(.157 * side, .093, .137)
    foot.rotation.set(-1.45, .11 * side, 0)
    segment(right ? j.thighR : j.thighL, hip, knee, lateral, thigh)
    segment(right ? j.shinR : j.shinL, knee, foot.position, lateral, shin)
  }
  pose.knife.set(.057, .565, -.392)
  pose.check.set(-.057, .56, -.396)
  j.handL.rotation.set(-.25, -.2, -.86)
  j.handR.rotation.set(-.22, .2, .86)
  solveArms(rig, pose, pose.knife, pose.check, Math.PI)
  j.weapon.scale.setScalar(0)
  articulate(rig, pose, time, 0)
}
