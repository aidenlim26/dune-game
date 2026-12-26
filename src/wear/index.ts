import { MathUtils, Vector3, type SkinnedMesh } from 'three'
import type { Actor, Attack, CombatEvent } from '../shared.ts'
import { brush, edgeProfile } from './paint.ts'
import { blade, chest, shoulder, size, surface } from './surface.ts'

// Older contacts have no height. Use the same fallback as the impact effects.
const strokes: Record<Attack, [fallback: number, angle: number, length: number]> = {
  cut: [1.24, -.24, 127], backcut: [1.19, 2.79, 113], thrust: [1.23, 2.45, 32],
  overhead: [1.49, -1.39, 122], heavy: [1.32, -.46, 157], rise: [1.08, .76, 151],
  kick: [1.15, 1.32, 48],
}

const up = new Vector3(0, 1, 0)
export function createWear(body: SkinnedMesh, view?: SkinnedMesh) {
  const layer = surface(body, view)
  const rig = body.skeleton
  const torso = rig.getBoneByName('chest')!, weapon = rig.getBoneByName('weapon')!
  const edge = edgeProfile(body.geometry, rig.bones.indexOf(weapon))
  let contacts = 0, blood = true, disposed = false

  function strike(e: CombatEvent, actor: Actor) {
    if (disposed || (e.type !== 'hit' && e.type !== 'break') || e.target === undefined) return
    const outgoing = actor.id === e.source
    const attack = e.attack ?? 'cut'
    if ((!outgoing && actor.id !== e.target) || (outgoing && attack === 'kick')) return
    const [fallback, angle, length] = strokes[attack]
    const joint = outgoing ? weapon : torso
    const local = new Vector3(e.x - actor.x, e.y ?? fallback, e.z - actor.z)
      .applyAxisAngle(up, -actor.yaw)
      .sub(body.position).applyQuaternion(body.quaternion.clone().invert())
      .sub(joint.position).applyQuaternion(joint.quaternion.clone().invert())
    const paint = brush(layer.pixels, 1947 + ++contacts * 9973 + actor.id * 457 + e.source * 631, blood)
    const { random } = paint
    const force = MathUtils.clamp(1 + ((e.damage ?? 35) - 35) * .007, .82, 1.26)
    if (outgoing) {
      // A thrust lands at the point. During a sweep the previous pose may
      // still be winding up, so keep contact on the sharpened span.
      const along = (local.y - blade.start) * blade.scale / edge.length
      const t = MathUtils.clamp(along + (random() - .5) * .08, attack === 'thrust' ? .9 : .28, .95)
      paint.weapon(edge, t * edge.length, force)
    } else {
      const azimuth = Math.atan2(local.x * chest.aspect, -local.z)
      // Clamp in the posed chest's own frame. A high swing or a low rise
      // stops on the nearest plate even when the fighter leans or crouches.
      const x = size * (.5 + azimuth / (2 * Math.PI)) + (random() - .5) * 22
      const plate = MathUtils.clamp(local.y + (random() - .5) * .026, .115, .37)
      const y = chest.base + chest.scale * plate
      const slope = angle + (random() - .5) * .46
      paint.armour(x, y, slope, length * (.91 + random() * .23), force, attack === 'kick')
      const nearShoulder = plate > .27 || (plate > .2 && (e.type === 'break' || Math.abs(local.x) > .18))
      if (attack !== 'kick' && nearShoulder) {
        const side = local.x > 0 ? shoulder.right : shoulder.left
        paint.pauldron(side + (local.z < 0 ? -1 : 1) * (25 + random() * 41),
          shoulder.middle - random() * 28, slope)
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
