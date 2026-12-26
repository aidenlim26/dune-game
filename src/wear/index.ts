import { MathUtils, Vector3, type Bone, type SkinnedMesh } from 'three'
import type { Actor, Attack, CombatEvent } from '../shared.ts'
import { brush, edgeProfile } from './paint.ts'
import { belt, blade, chest, helmet, shoulder, size, surface } from './surface.ts'

// Only heightless events use the nominal strike height. Angles run across
// the unwrapped gear, with positive Y pointing up.
const strokes: Record<Attack, [fallback: number, angle: number, length: number]> = {
  cut: [1.24, -.24, 127], backcut: [1.19, 2.79, 113], thrust: [1.23, 2.45, 32],
  overhead: [1.49, -1.39, 122], heavy: [1.32, -.46, 157], rise: [1.08, .76, 151],
  sweep: [.98, .048, 203], reverse: [1.15, 3.43, 83], collar: [1.52, .012, 143],
  kick: [1.15, 1.32, 48],
}

const up = new Vector3(0, 1, 0)
export function createWear(body: SkinnedMesh, view?: SkinnedMesh) {
  const layer = surface(body, view)
  const rig = body.skeleton
  const torso = rig.getBoneByName('chest')!, weapon = rig.getBoneByName('weapon')!
  const hips = rig.getBoneByName('hips')!, head = rig.getBoneByName('head')!
  const left = rig.getBoneByName('upperL')!, right = rig.getBoneByName('upperR')!
  const edge = edgeProfile(body.geometry, rig.bones.indexOf(weapon))
  let contacts = 0, blood = true, disposed = false

  function strike(e: CombatEvent, actor: Actor) {
    if (disposed || (e.type !== 'hit' && e.type !== 'break') || e.target === undefined) return
    const outgoing = actor.id === e.source
    const attack = e.attack ?? 'cut'
    if ((!outgoing && actor.id !== e.target) || (outgoing && attack === 'kick')) return
    const [fallback, angle, length] = strokes[attack]
    // The rendered root may still interpolate the previous step. Use the
    // simulation root and the last posed joints, before the recoil starts.
    const inverse = body.quaternion.clone().invert()
    const point = new Vector3(e.x - actor.x, e.y ?? fallback, e.z - actor.z)
      .applyAxisAngle(up, -actor.yaw).sub(body.position).applyQuaternion(inverse).divide(body.scale)
    const relativeTo = (joint: Bone) => point.clone().sub(joint.position)
      .applyQuaternion(joint.quaternion.clone().invert()).divide(joint.scale)
    const paint = brush(layer.pixels, 1947 + ++contacts * 9973 + actor.id * 457 + e.source * 631, blood)
    const { random } = paint
    const force = MathUtils.clamp(1 + ((e.damage ?? 35) - 35) * .007, .82, 1.26)
    if (outgoing) {
      // A thrust lands at the point. During a sweep the previous pose may
      // still be winding up, so keep contact on the sharpened span.
      const along = (relativeTo(weapon).y - blade.start) * blade.scale / edge.length
      const t = MathUtils.clamp(along + (random() - .5) * .08, attack === 'thrust' ? .9 : .28, .95)
      paint.weapon(edge, t * edge.length, force, attack)
    } else {
      const plate = relativeTo(torso)
      const high = plate.y > .47 && actor.kind !== 'rider' && attack !== 'kick' ? relativeTo(head) : null
      // A raised shoulder can sit alongside the lower helmet during windup.
      // A lateral hit there catches the cap and collar, clear of the visor.
      const onHelmet = high && high.y >= -.122 && (Math.abs(high.x) < .165 || high.y > -.022)
      const part = onHelmet ? helmet : plate.y < .052 ? belt : chest
      const local = onHelmet ? high : part === belt ? relativeTo(hips) : plate
      const azimuth = Math.atan2(local.x * part.aspect, -local.z)
      const width = part === helmet ? helmet.width : size
      const x = size / 2 + width * azimuth / (2 * Math.PI)
      const height = part === chest ? Math.min(local.y, .466) : local.y
      const y = MathUtils.clamp(part.base + part.scale * height, part.bottom + 8, part.top - 9)
      const level = attack === 'collar' || attack === 'sweep'
      const slope = angle + (random() - .5) * (level ? .068 : .36)
      const span = length * (.94 + random() * .13)
      // A broad arc first meets a flank, then travels across the visible
      // face. Keep the measured point inside the stroke, even at the seam.
      let follow = 0
      if (level) {
        const joint = onHelmet ? head : part === belt ? hips : torso
        const incoming = new Vector3(Math.sin(e.yaw - actor.yaw), 0, Math.cos(e.yaw - actor.yaw))
          .applyQuaternion(inverse).applyQuaternion(joint.quaternion.clone().invert())
        const delta = Math.atan2(incoming.x * part.aspect, -incoming.z) - azimuth
        const reach = span * (onHelmet ? .14 : .31)
        follow = MathUtils.clamp(Math.atan2(Math.sin(delta), Math.cos(delta)) * width / (2 * Math.PI),
          -reach, reach)
      }
      paint.armour(part, x + follow, y + follow * Math.tan(slope), slope, span, force, attack)
      // Only extend a cut into the adjacent shoulder if the contact reaches
      // its cap. Project into that arm's frame so raising it keeps the scuff.
      if (part === chest && attack !== 'kick' && Math.abs(local.x) > .125 && local.y > .2) {
        const arm = relativeTo(local.x > 0 ? right : left)
        if (arm.y > -.18 && arm.y < .115 && Math.abs(arm.z) < .17) {
          const side = local.x > 0 ? shoulder.right : shoulder.left
          paint.pauldron(side, MathUtils.clamp(arm.z, -.111, .111), MathUtils.clamp(arm.y, -.12, .05), slope, level)
        }
      }
    }
    layer.upload()
  }

  function setVisible(enabled: boolean) {
    if (disposed || blood === enabled) return
    blood = enabled
    if (!blood && contacts) {
      // Match the particle setting. Leave dry scars in place and don't
      // bring old spots back when blood is enabled again.
      for (let i = 2; i < layer.pixels.length; i += 4) layer.pixels[i] = 0
      layer.upload()
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    layer.dispose()
  }
  return { strike, setVisible, release: layer.release, dispose }
}
