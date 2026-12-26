import { Camera, Vector3 } from 'three'
import { bladeYaw, CHARGE_TIME, MOVES } from '../combat/moves'
import { BLADE, BLADE_ROOT } from '../combat/path'
import type { Actor, Attack } from '../shared'
import { clamp, ease, rad, type Pose } from './choreography'
import { solveArms } from './kinematics'
import type { Rig } from './tailor'

// Camera space, before the view mesh's uniform scale. A grip is always the
// centre of the fist. The blade runs along local +Y, the pommel along -Y.
class Hold {
  readonly grip: Vector3
  readonly edge: Vector3
  readonly free: Vector3
  constructor(x: number, y: number, z: number, yaw: number, lift: number, roll: number,
    left: number, height: number, reach: number, public reverse = 0) {
    this.grip = new Vector3(x, y, z)
    this.edge = new Vector3(yaw, lift, roll)
    this.free = new Vector3(left, height, reach)
  }

  between(a: Hold, b: Hold, t: number, edge = t, hand = t) {
    this.grip.lerpVectors(a.grip, b.grip, t)
    this.edge.lerpVectors(a.edge, b.edge, edge)
    this.free.lerpVectors(a.free, b.free, hand)
    this.reverse = a.reverse + (b.reverse - a.reverse) * t
  }
}

const ready = () => new Hold(0.317, -0.13, -0.505, 16, 41, 13, -0.337, -0.205, -0.489)
const guard = new Hold(0.273, -0.202, -0.549, 62, 16, 4, -0.294, -0.153, -0.492)
const recoil = new Hold(0.375, -0.157, -0.409, -1, 26, -12, -0.36, -0.189, -0.386)
const tuck = new Hold(0.305, -0.256, -0.38, -14, 4, -26, -0.308, -0.244, -0.383)
const landing = new Hold(0.366, -0.214, -0.437, -6, 10, -23, -0.298, -0.337, -0.57)
const forehand = new Hold(0.383, -0.092, -0.383, -14, 27, -17, -0.292, -0.146, -0.57)
const across = new Hold(-0.146, -0.191, -0.414, 54, 4, -42, -0.358, -0.268, -0.359)
const high = new Hold(0.379, -0.057, -0.393, -19, 29, 26, -0.284, -0.143, -0.57)
const knee = new Hold(0.326, -0.151, -0.448, -4, 28, 7, -0.304, -0.172, -0.474)

// Draw, contact and follow-through. Shape the whole arm around the contact
// line. The forward point stays visible beside the knuckles at extension.
const strokes: Record<Attack, [Hold, Hold, Hold]> = {
  cut: [forehand, new Hold(0.076, -0.131, -0.648, 10, 10, -44, -0.367, -0.227, -0.437), across],
  backcut: [
    new Hold(-0.14, -0.176, -0.411, 53, 9, 19, -0.381, -0.266, -0.35),
    new Hold(0.089, -0.135, -0.648, 13, 12, 43, -0.353, -0.214, -0.441), high,
  ],
  sweep: [
    new Hold(0.411, -0.16, -0.403, -26, 6, -36, -0.292, -0.121, -0.568),
    new Hold(0.074, -0.201, -0.648, 9, 4, -58, -0.362, -0.247, -0.418),
    new Hold(-0.184, -0.166, -0.414, 65, 10, -56, -0.369, -0.297, -0.324),
  ],
  collar: [
    new Hold(0.345, -0.025, -0.423, -10, 13, -37, -0.29, -0.154, -0.54),
    new Hold(0.069, -0.028, -0.648, 8, 11, -53, -0.347, -0.21, -0.448),
    new Hold(-0.114, -0.045, -0.446, 46, 14, -48, -0.349, -0.255, -0.396),
  ],
  reverse: [
    new Hold(0.104, -0.048, -0.49, 51, -14, 12, -0.361, -0.234, -0.4, 1),
    new Hold(0.111, -0.036, -0.683, 17, -8, 33, -0.364, -0.246, -0.441, 1),
    new Hold(0.341, 0.057, -0.445, -19, -13, 26, -0.295, -0.14, -0.543, 1),
  ],
  heavy: [
    new Hold(0.38, 0.036, -0.396, -17, 42, -23, -0.273, -0.111, -0.551),
    new Hold(0.08, -0.138, -0.66, 11, 10, -52, -0.366, -0.22, -0.435),
    new Hold(-0.161, -0.227, -0.437, 61, -6, -47, -0.381, -0.266, -0.34),
  ],
  rise: [
    new Hold(0.339, -0.312, -0.411, -13, -10, -27, -0.316, -0.367, -0.497),
    new Hold(0.082, -0.186, -0.651, 11, 12, -47, -0.369, -0.251, -0.419),
    new Hold(-0.116, 0.047, -0.411, 54, 35, -33, -0.359, -0.213, -0.389),
  ],
  overhead: [
    new Hold(0.273, 0.165, -0.373, 5, 61, -5, -0.31, -0.107, -0.526),
    new Hold(0.064, -0.067, -0.651, 8, 5, -24, -0.36, -0.228, -0.42),
    new Hold(-0.063, -0.216, -0.458, 24, -19, -36, -0.373, -0.274, -0.385),
  ],
  thrust: [
    new Hold(0.311, -0.18, -0.373, 23, 9, -8, -0.272, -0.129, -0.539),
    new Hold(0.071, -0.121, -0.678, 8, 9, -24, -0.378, -0.235, -0.381),
    new Hold(0.213, -0.179, -0.48, 16, 14, -18, -0.32, -0.184, -0.457),
  ],
  kick: [knee, new Hold(0.385, -0.115, -0.41, -9, 19, -7, -0.356, -0.158, -0.406), knee],
}

// Quadratic through all three poses. Move through the middle key at speed,
// without stopping or using a lag filter on the weapon during contact.
function arc(out: Vector3, from: Vector3, middle: Vector3, to: Vector3, u: number) {
  const bow = 4 * u * (1 - u)
  out.copy(from).multiplyScalar(1 - u - bow / 2)
    .addScaledVector(middle, bow).addScaledVector(to, u - bow / 2)
}

function release(out: Hold, attack: Attack, t: number) {
  const [start, hit, end] = strokes[attack]
  if (attack === 'thrust' || attack === 'kick') {
    if (t < 0.45) out.between(start, hit, ease(0, 0.45, t))
    else out.between(hit, end, ease(0.45, 1, t))
    return
  }
  const move = MOVES[attack]
  const u = move.sweep ? 0.5 + bladeYaw(move, t) / (2 * move.sweep * rad)
    : ease(0, 1, t / (9 / 11 + 2 / 11 * t)) // overhead reaches shoulder height at 45%
  arc(out.grip, start.grip, hit.grip, end.grip, u)
  arc(out.edge, start.edge, hit.edge, end.edge, u)
  arc(out.free, start.free, hit.free, end.free, u)
  out.reverse = hit.reverse
}

/** Independent camera-space targets for the rider's second skeleton. */
export class ViewMotion {
  private readonly current = ready()
  private readonly from = ready()
  private readonly rest = ready()
  private readonly catchPose = ready()
  private readonly point = new Vector3()
  private readonly grip = new Vector3()
  private readonly mount = {
    shoulder: new Vector3(0.251, -0.309, -0.106),
    wrist: new Vector3(0.026, -0.023, 0.005),
    extension: 0.076,
  }
  private side = 0
  private last = ''
  private elapsed = 0
  private charged = false

  private stance(p: Pose, a: Actor, dt: number) {
    const lateral = a.vx * Math.cos(a.yaw) - a.vz * Math.sin(a.yaw)
    this.side += (clamp(lateral / 4.25, -1, 1) - this.side) * (1 - Math.exp(-14 * dt))
    const { grip, free, edge } = this.rest
    // Keep the gait and breathing in phase with the body. Limit the long
    // backwards arm swing of a sprint to a short counterweight on screen.
    const n = p.neutral ** 3
    grip.set(0.317 + (p.knife.x - 0.412) * n * 0.55 - this.side * 0.026,
      -0.13 + (p.knife.y - 1.173) * n * 0.33, -0.505 + (p.knife.z + 0.297) * n * 0.24)
    free.set(-0.337 + (p.check.x + 0.23) * n * 0.63 - this.side * 0.015,
      -0.205 + (p.check.y - 1.242) * n * 0.38, -0.489 + (p.check.z + 0.481) * n * 0.23)
    edge.set(16 - (p.edge.x - 36) * n * 0.55 - 2 * this.side,
      41 + (p.edge.y - 34) * n * 0.56, 13 + (p.edge.z + 46) * n * 0.51 - 6 * this.side)
  }

  private attack(attack: Attack, a: Actor) {
    const p = this.current
    const [start, , end] = strokes[attack]
    let t = a.phaseT
    if (a.phase === 'active') return release(p, attack, t)
    if (a.phase === 'windup') {
      // A held cut is already drawn when it becomes a heavy. Use only the
      // remaining preparation and raise the hand through the change of side.
      if (this.charged) t = clamp((a.elapsed - CHARGE_TIME) / (MOVES.heavy.windup - CHARGE_TIME))
      p.between(this.from, start, ease(0, 0.88, t), ease(0.06, 0.96, t), ease(0, 0.76, t))
      const pull = Math.sin(Math.PI * ease(0, 1, t))
      p.grip.z += 0.027 * pull
      p.grip.y += (this.charged ? 0.039 : -0.019) * pull
      p.edge.y += (this.charged ? 16 : 4) * pull
    } else {
      // Brake at the far shoulder. Bring the elbow back underneath first.
      p.between(end, this.rest, ease(0.04, 0.96, t), ease(0.1, 1, t), ease(0, 0.86, t))
      const drop = Math.sin(Math.PI * ease(0, 0.86, t))
      p.grip.y -= 0.045 * drop
      p.grip.z -= 0.033 * drop
      p.edge.y -= 10 * drop
    }
  }

  private defend(rig: Rig, pose: Pose, a: Actor, time: number) {
    const p = this.current
    const raise = ease(0, 0.084, a.elapsed)
    p.between(this.from, guard, raise, ease(0, 0.099, a.elapsed))
    const press = Math.sin(Math.PI * ease(0, 0.193, a.elapsed))
    p.grip.y += 0.036 * press + raise * 0.004 * Math.sin(2.3 * time)
    p.grip.z -= 0.047 * press
    p.free.x -= 0.021 * this.side * raise
    p.edge.z -= 6 * press + 4 * this.side * raise
    const target = a.guardIntercept
    if (!target || !pose.intercept) return
    // Convert the forecast crossing to the camera's actual pitch and yaw.
    // The pose viewer can also run this skeleton without a camera parent.
    const camera = rig.mesh.parent?.parent
    const point = this.point
    if (camera instanceof Camera) {
      const c = Math.cos(a.yaw), s = Math.sin(a.yaw)
      point.set(a.x + c * target.x + s * target.z, target.y, a.z + c * target.z - s * target.x)
        .applyMatrix4(camera.matrixWorldInverse)
    } else point.set(target.x, target.y - 1.61, target.z + 0.045)
    point.divideScalar(rig.mesh.scale.x)
    // For far or off-axis swings keep the crossing inside the rider's reach.
    const x = clamp(point.x, -0.37, 0.324), y = clamp(point.y, -0.31, 0.225)
    const z = clamp(point.z, -0.875, -0.521)
    const catchPose = this.catchPose
    const dx = clamp(0.25 - x * 0.72, 0.075, 0.487)
    const dy = clamp(y + 0.229, 0.054, 0.302), dz = clamp(-z - 0.482, 0.092, 0.315)
    const length = Math.hypot(dx, dy, dz)
    const yaw = Math.atan2(dx, dz), pitch = Math.asin(dy / length)
    const blade = BLADE.rider
    const factor = Math.min(1, (blade.length - .028) / length)
    const u = clamp((factor * length - BLADE_ROOT) / (blade.length - BLADE_ROOT))
    const bend = blade.point * u ** 3 - blade.bend * Math.sin(u * Math.PI)
    catchPose.edge.set(yaw / rad, pitch / rad, 0)
    catchPose.grip.set(x + factor*dx - bend * Math.sin(yaw) * Math.sin(pitch),
      y - factor*dy - bend * Math.cos(pitch), z + factor*dz - bend * Math.cos(yaw) * Math.sin(pitch))
    catchPose.free.set(-0.321, -0.182, -0.438)
    p.between(p, catchPose, pose.intercept)
  }

  update(rig: Rig, pose: Pose, twist: number, a: Actor, dt: number, time: number) {
    const p = this.current
    const state = a.attack ?? a.action
    // A buffered repeat can return to the same attack without an idle tick.
    if (this.last !== state || a.elapsed < this.elapsed) {
      this.from.between(p, p, 0)
      this.charged = state === 'heavy' && (this.last === 'cut' || this.last === 'backcut')
      this.last = state
    }
    this.elapsed = a.elapsed
    this.stance(pose, a, dt)
    if (a.bladeClash) {
      const { attack, phaseT } = a.bladeClash
      release(p, attack, phaseT)
      const parried = a.action === 'stagger'
      p.between(p, parried ? recoil : this.rest, ease(0.014, parried ? 0.196 : 0.296, a.hitAge))
      const spring = Math.sin(Math.PI * ease(0, parried ? 0.204 : 0.259, a.hitAge))
      p.grip.x += (MOVES[attack].sweep < 0 ? -1 : 1) * 0.072 * spring
      p.grip.z += 0.087 * spring
      p.edge.y += 17 * spring
      if (parried) p.between(p, this.rest, ease(0.37, 1, a.progress))
    } else if (a.action === 'attack' && a.attack) this.attack(a.attack, a)
    else if (a.action === 'guard') this.defend(rig, pose, a, time)
    else if (a.action === 'stagger') {
      p.between(this.from, recoil, ease(0, 0.091, a.elapsed))
      p.between(p, this.rest, ease(0.35, 1, a.progress))
    } else if (a.action === 'roll' || a.action === 'burrow') {
      p.between(this.rest, tuck, pose.tuck)
      p.between(p, landing, pose.landing)
      p.between(this.from, p, ease(0, 0.098, a.elapsed))
    } else p.between(this.from, this.rest, ease(0, 0.107, a.elapsed))

    if (!a.bladeClash && a.hitAge < 0.26 && (a.action === 'guard' || a.action === 'stagger')) {
      const force = a.hitPower * ease(0, 0.046, a.hitAge) * (1 - ease(0.046, 0.26, a.hitAge))
      const side = -Math.sin(a.hitYaw - a.yaw)
      p.grip.x += 0.053 * side * force
      p.grip.z += 0.084 * force
      p.free.z += 0.112 * force
      p.edge.z -= (12 + 14 * side) * force
      p.edge.y += 9 * force
    }
    const { handR, handL, weapon } = rig.joint
    handR.rotation.set((p.edge.y - 90) * rad, p.edge.x * rad, 0, 'YXZ')
    handR.rotateY(p.edge.z * rad)
    // The grip rolls below the sightline. Turn the back of the glove to
    // camera and keep the blade on its own continuous arc through the draw.
    const turn = Math.sin(Math.PI * p.reverse)
    this.grip.copy(p.grip)
    if (p.reverse) {
      this.grip.x += 0.044 * turn
      this.grip.y -= 0.095 * turn
      handR.rotateY(-0.99 * turn)
      handR.rotateZ(-Math.PI * p.reverse)
    }
    handL.rotation.set(
      (-3 - pose.tuck * 21 + pose.protect * 39 - pose.reach * 13 - pose.checkTurn * 6) * rad,
      (-12 - pose.protect * 9 + pose.tuck * 22 + 5 * this.side + pose.checkTurn * 10) * rad,
      (-43 - pose.protect * 21 + pose.tuck * 28 + pose.reach * 15) * rad, 'YXZ',
    )
    solveArms(rig, pose, this.grip, p.free, twist, this.mount)
    if (p.reverse) weapon.rotateZ(Math.PI * p.reverse).rotateY(0.99 * turn)
    rig.mesh.position.set(0, -pose.tuck * 0.105 + pose.sink * 0.337, 0)
    rig.mesh.rotation.z = Math.sin(pose.roll * Math.PI * 2) * -0.15
  }
}
