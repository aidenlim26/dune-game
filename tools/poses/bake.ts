import { Vector3 } from 'three'
import type { Group, Object3D } from 'three'
import { STEP } from '../../src/shared.ts'
import type { Actor } from '../../src/shared.ts'
import type { Take } from './timeline.ts'

interface Model {
  root: Group
  viewModel?: Group
  bladeBase: Object3D
  bladeTip: Object3D
  update(actor: Actor, dt: number, time: number): void
}

/**
 * Cloth and blends depend on earlier frames. Run the model forward once, then
 * scrub its local transforms. Only the current take is kept in memory. This
 * uses the public hierarchy, without relying on the fighter's joint names.
 */
export function bake(model: Model, take: Take) {
  const nodes: Object3D[] = []
  model.root.traverse(node => nodes.push(node))
  model.viewModel?.traverse(node => nodes.push(node))
  const stride = 11 * nodes.length
  const poses = new Float32Array(take.frames.length * stride)
  const tips: Vector3[] = []
  const bases: Vector3[] = []

  for (const [i, actor] of take.frames.entries()) {
    model.root.position.set(actor.x, 0, actor.z)
    model.root.rotation.y = actor.yaw
    model.update(actor, STEP, i * STEP)
    tips.push(model.bladeTip.getWorldPosition(new Vector3()))
    bases.push(model.bladeBase.getWorldPosition(new Vector3()))
    let offset = i * stride
    for (const node of nodes) {
      node.position.toArray(poses, offset)
      node.quaternion.toArray(poses, offset + 3)
      node.scale.toArray(poses, offset + 7)
      poses[offset + 10] = Number(node.visible)
      offset += 11
    }
  }

  function show(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= take.frames.length) {
      throw new RangeError('Frame outside the current take: ' + index)
    }
    let offset = index * stride
    for (const node of nodes) {
      node.position.fromArray(poses, offset)
      node.quaternion.fromArray(poses, offset + 3)
      node.scale.fromArray(poses, offset + 7)
      node.visible = !!poses[offset + 10]
      offset += 11
    }
  }
  // Use the rig's actual tip in world space, including reverse grips and
  // lunges. The collision ray starts at the moving root on the same tick.
  function measure(index: number) {
    const actor = take.frames[index], tip = tips[index], ray = take.rays[index]
    const x = tip.x - actor.x, z = tip.z - actor.z
    const gap = ray && actor.attack !== 'kick' ? Math.hypot(x - ray.x, z - ray.z) : null
    return { tipY: tip.y, reach: Math.hypot(x, z), gap }
  }
  return { show, tips, bases, measure }
}
