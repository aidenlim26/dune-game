import type { Object3D, Scene } from 'three'
import type { Actor } from '../shared.ts'
import type { Spray } from './spray.ts'

/** The stage has already posed each visible rig and updated its world matrices.
 * Associate it once, allowing for a single tick of root interpolation. Hidden
 * portraits and distant fighters with the same costume must never drive a print. */
export function findContacts(scene: Scene, a: Actor) {
  let root: Object3D | undefined
  let nearest = 0.18 ** 2
  for (const o of scene.children) {
    if (o.name !== a.kind || !o.visible) continue
    const d = (a.x - o.position.x) ** 2 + (a.z - o.position.z) ** 2
    if (d < nearest) {
      nearest = d
      root = o
    }
  }
  if (!root) return null
  const left = root.getObjectByName('footL'), right = root.getObjectByName('footR')
  const hips = root.getObjectByName('hips'), head = root.getObjectByName('head')
  const armL = root.getObjectByName('upperL'), armR = root.getObjectByName('upperR')
  if (!left || !right || !hips || !head || !armL || !armR) return null
  return { left, right, hips, head, armL, armR }
}

export type Contacts = ReturnType<typeof findContacts>

/** Only the first substantial mass to hit the floor starts the plume. A light
 * arm tap or dropped sword should not make the whole body appear to land. */
export function impact(spray: Spray, a: Actor, joints: Contacts, now: number, fallback: number, distanceSq: number) {
  if (!joints) {
    if (now < fallback) return false
    spray.fall(a.x - Math.sin(a.hitYaw) * 0.68, a.z - Math.cos(a.hitYaw) * 0.68,
      a.hitYaw, fallback, a, false, distanceSq)
    return true
  }
  const hip = joints.hips.matrixWorld.elements, head = joints.head.matrixWorld.elements
  const shoulder = Math.min(joints.armL.matrixWorld.elements[13], joints.armR.matrixWorld.elements[13])
  const hipFirst = hip[13] <= 0.177
  if (!hipFirst && head[13] > 0.16 && shoulder > 0.128) return false
  const dx = head[12] - hip[12], dz = head[14] - hip[14]
  const yaw = dx * dx + dz * dz > 0.04 ? Math.atan2(-dx, -dz) : a.hitYaw
  spray.fall(hip[12] + dx * 0.39, hip[14] + dz * 0.39, yaw, now, a, hipFirst, distanceSq)
  return true
}
