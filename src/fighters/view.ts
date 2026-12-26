import { Vector3 } from 'three'
import type { Actor } from '../shared'
import { rad, type Pose } from './choreography'
import { solveArms } from './kinematics'
import type { Rig } from './tailor'

/** Camera-relative hands. This rig shares glove and weapon meshes with the
 * third-person body, but owns its own shoulder mounts and grip targets. */
export class ViewMotion {
  private readonly grip = new Vector3()
  private readonly free = new Vector3()
  private readonly mount = {
    shoulder: new Vector3(0.309, -0.36, 0.051),
    wrist: new Vector3(0.012, -0.023, 0.005),
    extension: 0.076,
  }

  update(rig: Rig, pose: Pose, twist: number, _actor: Actor, _dt: number, _time: number) {
    const { handR, handL } = rig.joint
    const { knife, check, edge } = pose
    // Compress the reach in camera space, keeping the blade out of the near
    // plane even when the world-space actor lifts a hand behind the ear.
    this.grip.set(
      knife.x * 0.717 + 0.113 - pose.neutral * 0.048,
      (knife.y - 1.433) * 0.624 + pose.tuck * 0.37 - pose.neutral * 0.016,
      knife.z * 0.662 - 0.219 - pose.protect * 0.062 - pose.neutral * 0.037,
    )
    this.free.set(
      check.x * 0.751 - 0.168, (check.y - 1.552) * 0.738 + pose.tuck * 0.489,
      Math.min(-0.188, check.z * 0.792 - 0.127),
    )
    const pitch = (edge.y - 81 - pose.protect * 12) * rad
    const yaw = (-edge.x + 27 - pose.reach * 14 - pose.protect * 12 + 25 * pose.neutral) * rad
    handR.rotation.set(pitch, yaw, 0, 'YXZ')
    handR.rotateY((edge.z - 11 + 52 * pose.neutral) * rad)
    handL.rotation.set(
      (-6 - pose.tuck * 24 + pose.protect * 49) * rad,
      (-13 - pose.protect * 8 + pose.tuck * 26) * rad,
      (-39 - pose.protect * 27 + pose.tuck * 29) * rad, 'YXZ',
    )
    solveArms(rig, pose, this.grip, this.free, twist, this.mount)
    rig.mesh.position.set(0, -pose.tuck * 0.125 + pose.sink * 0.337, 0)
    rig.mesh.rotation.z = Math.sin(pose.roll * Math.PI * 2) * -0.234
  }
}
