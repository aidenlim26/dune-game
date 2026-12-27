import {
  BufferGeometry, DataTexture, DynamicDrawUsage, FloatType, InstancedBufferAttribute, Matrix4,
  Mesh, MeshStandardMaterial, RGBAFormat, Vector3, type Bone, type Scene,
} from 'three'
import type { Actor } from '../shared'
import { joint, makeFigure } from '../battlefield/figure'
import { selectCompany, warriorMaterial } from '../battlefield/material'
import { recruit } from '../battlefield/motion'
import { Poses } from '../battlefield/pose'
import { BLADE } from '../combat/path'
import { Choreography, ease, Pose } from '../fighters/choreography'
import { animateBody, Locomotion } from '../fighters/kinematics'
import { dress } from '../fighters/tailor'

const capacity = 128

function soldier(a: Actor) {
  const gait = new Locomotion()
  // Cohorts march together. Attackers each find their own footing.
  if (a.kind === 'rider') gait.gait = (a.id * 2.4) % (2 * Math.PI)
  return { gait, motion: new Choreography(a.kind), figure: recruit(a.id * 1.74, a.kind) }
}

/** Pack live combatants into the battlefield shader's 13 rigid joints.
 * The normal IK and contact clocks run with one shared, unrendered scaffold.
 * A joint row is three affine vectors, each stored in a single RGBA texel.
 */
export function createColumn(scene: Scene) {
  const poses = new Poses(capacity, () => 0)
  const bones = new DataTexture(poses.data, joint.count * 3, capacity, RGBAFormat, FloatType)
  const geometry = makeFigure()
  function instances(key: string) {
    const attribute = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    geometry.setAttribute(key, attribute.setUsage(DynamicDrawUsage))
    return attribute
  }
  const anchor = instances('anchor'), facing = instances('facing')
  const cloth = instances('cloth'), state = instances('state')
  const figures = new Mesh(geometry, warriorMaterial(bones))
  selectCompany(figures.material, 'guard')
  // A pale cuirass against the charcoal undersuit reads even in shade.
  const ivory = figures.material.uniforms.armour.value
  ivory[0].setHex(0x544f49)
  ivory[1].setHex(0xf4f0e3)
  ivory[4].setHex(0xeeeadd)
  ivory[5].setHex(0x17171b)
  ivory[7].setHex(0xcfcbc1)
  figures.name = 'Citadel companies'
  figures.frustumCulled = false
  figures.visible = false
  scene.add(figures)

  const rig = dress(new BufferGeometry(), new MeshStandardMaterial())
  const j = rig.joint, matrix = new Matrix4(), scale = new Vector3()
  const crew = new Map<number, ReturnType<typeof soldier>>()
  const stance = new Pose(), still = new Locomotion()
  let time = 0, dt = 0, count = 0, disposed = false

  // The light figure's limbs run from the distal joint up to the socket,
  // unlike the close rig's proximal pivots. Preserve the original joint axes.
  function pack(id: number, at: Vector3, bone: Bone, length = 1, width = 1) {
    const a = poses.data, i = (count * joint.count + id) * 12
    matrix.compose(at, bone.quaternion, scale.set(width, length, width))
    if (rig.mesh.quaternion.w !== 1 || rig.mesh.position.y) matrix.premultiply(rig.mesh.matrix)
    const e = matrix.elements
    for (let k = 0; k < 3; k++) {
      a[i + 4 * k] = e[k]
      a[i + 4 * k + 1] = e[k + 4]
      a[i + 4 * k + 2] = e[k + 8]
      a[i + 4 * k + 3] = e[k + 12]
    }
  }

  const neck = new Vector3()
  function write(a: Actor, riding: boolean) {
    rig.mesh.updateMatrix()
    pack(joint.body, j.hips.position, j.chest, 1.08)
    neck.set(0, .61, -.032).applyQuaternion(j.chest.quaternion).add(j.hips.position)
    pack(joint.head, neck, j.head, 1.05, 1.11)
    pack(joint.left, j.shinL.position, j.thighL, j.thighL.scale.y)
    pack(joint.left + 1, j.footL.position, j.shinL, j.shinL.scale.y)
    pack(joint.left + 2, j.footL.position, j.footL)
    pack(joint.right, j.shinR.position, j.thighR, j.thighR.scale.y)
    pack(joint.right + 1, j.footR.position, j.shinR, j.shinR.scale.y)
    pack(joint.right + 2, j.footR.position, j.footR)
    pack(joint.left + 3, j.lowerL.position, j.upperL, .944 * j.upperL.scale.y)
    pack(joint.left + 4, j.handL.position, j.lowerL, .96 * j.lowerL.scale.y)
    pack(joint.right + 3, j.lowerR.position, j.upperR, .944 * j.upperR.scale.y)
    pack(joint.right + 4, j.handR.position, j.lowerR, .98 * j.lowerR.scale.y)
    pack(joint.blade, j.handR.position, j.weapon, riding ? .001 : BLADE[a.kind].length / 1.05, riding ? .001 : 1)
  }

  function begin(now: number) {
    if (now < time || (now === 0 && count === 0)) crew.clear()
    dt = Math.min(.1, Math.max(0, now - time))
    time = now
    count = 0
  }

  function add(a: Actor, y: number, riding: boolean, armed=false) {
    if (disposed) return
    if (count >= capacity) throw new RangeError('Citadel companies exceeded the pose texture capacity')
    let member = crew.get(a.id)
    if (!member || member.figure.troop !== a.kind) {
      member = soldier(a)
      crew.set(a.id, member)
    }
    const { gait, motion, figure } = member
    const fallen = a.action === 'dead'
    const fall = fallen ? ease(.02, .74, a.elapsed) : 0
    const impact = a.hitYaw - a.yaw - Math.PI
    const yaw = fallen ? a.yaw + fall * Math.atan2(Math.sin(impact), Math.cos(impact)) : a.yaw
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw)
    if (fallen) {
      // Solve on the local tangent plane, then let the anchor supply height.
      figure.fall = fall
      figure.scale = 1
      figure.fx = fx
      figure.fz = fz
      poses.write(count, figure, 0, 0, time)
    } else if (riding || armed) {
      const wave = Math.sin(time * 3.5 + figure.seed)
      stance.hips.y = .822 - .035 * wave
      stance.torso.set(11 + 2 * wave, 17, 4 * Math.sin(time * 2.8 + figure.seed))
      stance.knife.set(.248, 1.2, -.33)
      stance.check.set(.105, 1.31, -.546)
      if (armed) {
        gait.advance(a,dt)
        stance.hips.y=.91
        stance.knife.set(.224,1.27,-.32)
      }
      animateBody(rig, stance, armed ? gait : still, a)
      write(a, true)
    } else {
      gait.advance(a, dt)
      // No carry-over from a different soldier's wrist in the shared rig.
      gait.twist = Math.PI
      const pose = motion.update(a, dt, time, gait.gait, gait.move, gait.run)
      animateBody(rig, pose, gait, a)
      write(a, false)
    }
    anchor.setXYZW(count, a.x, y, a.z, 1)
    facing.setXYZW(count, fx, fz, Number(figure.pale), .89 + .13 * figure.tint)
    cloth.setXYZW(count, figure.seed, figure.cape, riding ? 1 : gait.move, a.phase === 'active' ? 1 : 0)
    state.setXYZW(count, fall, 1, a.id % 2, 0)
    count++
  }

  function flush() {
    figures.visible = !disposed && count > 0
    geometry.instanceCount = count
    if (!figures.visible) return
    anchor.needsUpdate = facing.needsUpdate = cloth.needsUpdate = state.needsUpdate = true
    figures.material.uniforms.clock.value = time
    bones.needsUpdate = true
  }

  function dispose() {
    if (disposed) return
    disposed = true
    crew.clear()
    figures.removeFromParent()
    geometry.dispose()
    figures.material.dispose()
    bones.dispose()
    rig.mesh.geometry.dispose()
    rig.mesh.material.dispose()
    rig.mesh.skeleton.dispose()
  }

  return { begin, add, flush, dispose }
}
