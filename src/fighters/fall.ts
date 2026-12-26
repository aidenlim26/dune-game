import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Actor } from '../shared'
import { STEP } from '../shared'
import { clamp, ease } from './choreography'
import { lower, segment, shin, thigh, upper } from './kinematics'
import type { Part, Rig } from './tailor'
import { bladeEnd } from './weapon'

interface PointMass {
  pos: Vector3
  old: Vector3
  radius: number
  inverseMass: number
}

interface Link {
  a: PointMass
  b: PointMass
  distance: number
  strength: number
  minimumOnly: boolean
}

const xAxis = new Vector3(), yAxis = new Vector3(), zAxis = new Vector3(), tmp = new Vector3()
const lateral = new Vector3(), centre = new Vector3(), shoulder = new Vector3()
const work = new Matrix4(), turn = new Quaternion()
const up = new Vector3(0, 1, 0)
const ankleAxis = new Vector3()

function orient(q: Quaternion, x: Vector3, y: Vector3) {
  yAxis.copy(y).normalize()
  zAxis.crossVectors(x, yAxis).normalize()
  xAxis.crossVectors(yAxis, zAxis)
  q.setFromRotationMatrix(work.makeBasis(xAxis, yAxis, zAxis))
}

/**
 * The final pose starts at the last animated joints, without resetting to a
 * neutral stance. A small position-based solver handles limbs, ground friction
 * and the released blade. Its clock belongs to the match, so hit-stop and
 * replay affect it exactly as they do live fighters.
 */
export class Fall {
  private readonly particles: PointMass[] = []
  private readonly links: Link[] = []
  private readonly parts: Partial<Record<Part, PointMass>> = {}
  private readonly initial = new Map<Part, Quaternion>()
  private readonly toes: PointMass[] = []
  private readonly pommel: PointMass
  private readonly tip: PointMass
  private readonly centre: PointMass
  private readonly pelvis: PointMass
  private readonly skull: PointMass
  private readonly headTurn: number
  private readonly rig: Rig
  private steps = 0

  constructor(rig: Rig, actor: Actor) {
    this.rig = rig
    const { joint: j, mesh } = rig
    const power = clamp(actor.hitPower, 0.48, 1)
    const direction = actor.hitYaw - actor.yaw
    const dx = -Math.sin(direction) * power, dz = -Math.cos(direction) * power
    const spin = actor.id % 2 ? 1 : -1
    this.headTurn = spin * (0.197 + 0.214 * power)

    const add = (
      pos: Vector3, radius: number, mass: number, impulse: number,
      lift: number, lateralKick: number,
    ): PointMass => {
      const speed = new Vector3(dx * impulse + lateralKick, lift, dz * impulse)
      const point = { pos, old: pos.clone().addScaledVector(speed, -STEP), radius, inverseMass: 1 / mass }
      this.particles.push(point)
      return point
    }
    const joint = (
      part: Part, radius: number, mass: number, impulse: number,
      lift: number, lateralKick: number,
    ) => {
      const pos = j[part].position.clone().applyQuaternion(mesh.quaternion).add(mesh.position)
      const p = add(pos, radius, mass, impulse, lift, lateralKick)
      this.parts[part] = p
      this.initial.set(part, j[part].quaternion.clone().premultiply(mesh.quaternion))
      return p
    }
    const link = (a: PointMass, b: PointMass, strength = 1, minimum?: number) => {
      this.links.push({
        a, b, distance: minimum ?? a.pos.distanceTo(b.pos), strength, minimumOnly: minimum !== undefined,
      })
    }
    const pelvis = this.pelvis = joint('hips', 0.156, 10, 0.52, 0.13, spin * 0.123)
    const skull = this.skull = joint('head', 0.144, 5, 3.42, 0.186, spin * 0.12)
    const chest = this.centre = add(
      j.chest.position.clone().add(new Vector3(0, 0.238, 0).applyQuaternion(j.chest.quaternion))
        .applyQuaternion(mesh.quaternion).add(mesh.position),
      0.171, 11, 2.43, 0.23, -spin * 0.207,
    )
    this.initial.set('chest', j.chest.quaternion.clone().premultiply(mesh.quaternion))
    link(chest, pelvis)
    link(skull, chest, 0.79)
    link(skull, pelvis, 0.12)

    for (const s of [-1, 1]) {
      const side = s < 0 ? 'L' : 'R'
      const hip = joint(`thigh${side}`, 0.109, 3, 0.54, 0, s * 0.05)
      const knee = joint(`shin${side}`, 0.102, 3, -0.19, 0.13, s * 0.41)
      const ankle = joint(`foot${side}`, 0.081, 2, -0.94, 0.084, s * 0.18)
      const toe = add(ankle.pos.clone().add(new Vector3(0, -0.057, -0.192)
        .applyQuaternion(this.initial.get(`foot${side}`)!)), 0.029, 0.7, -0.53, 0, s * 0.25)
      this.toes.push(toe)
      const shoulder = joint(`upper${side}`, 0.111, 4, 2.96 + s * spin * 0.68, 0.15, s * 0.45)
      const elbow = joint(`lower${side}`, 0.083, 2.4, 1.09, 0.05, s * 0.75)
      const wrist = joint(`wrist${side}`, 0.047, 0.8, 0.21, -0.12, s * 0.66)
      const hand = joint(`hand${side}`, 0.049, 0.8, 0.06, -0.11, s * 0.72)

      link(hip, pelvis)
      link(hip, chest)
      link(hip, shoulder, 0.22)
      link(hip, knee)
      link(knee, ankle)
      link(ankle, toe)
      link(knee, toe, 0.36)
      link(hip, ankle, 0.019)
      link(shoulder, chest)
      link(shoulder, pelvis, 0.79)
      link(shoulder, skull, 0.57)
      link(shoulder, elbow)
      link(elbow, wrist)
      link(wrist, hand)
      link(elbow, hand, 0.38)
      link(shoulder, wrist, 0.011)
      for (const distal of [elbow, wrist, hand]) {
        link(distal, pelvis, 0.73, 0.221)
        link(distal, chest, 0.84, 0.228)
        link(distal, skull, 0.67, 0.208)
        link(distal, knee, 0.57, 0.165)
      }
    }
    const p = this.parts
    link(p.upperL!, p.upperR!)
    link(p.thighL!, p.thighR!)
    link(p.upperL!, p.thighR!, 0.22)
    link(p.upperR!, p.thighL!, 0.22)
    link(p.shinL!, p.shinR!, 0.67, 0.196)
    link(p.footL!, p.footR!, 0.63, 0.168)
    const pommel = this.pommel = joint('weapon', 0.037, 0.46, -0.19, 0.612, 1.01)
    this.tip = add(pommel.pos.clone().add(new Vector3(...bladeEnd(actor.kind))
      .applyQuaternion(this.initial.get('weapon')!)), 0.011, 0.31, -0.48, -0.41, 1.36)
    link(pommel, this.tip)
    mesh.position.set(0, 0, 0)
    mesh.quaternion.identity()
  }

  private advance() {
    for (const { pos, old } of this.particles) {
      tmp.subVectors(pos, old).multiplyScalar(0.995)
      old.copy(pos)
      pos.add(tmp)
      pos.y -= 9.81 * STEP ** 2
    }
    // Project distance constraints, resolving ground contact last each pass.
    for (let i = 0; i < 7; i++) {
      for (const { a, b, distance, strength, minimumOnly } of this.links) {
        tmp.subVectors(b.pos, a.pos)
        const length = Math.max(0.0001, tmp.length())
        if (minimumOnly && length >= distance) continue
        const adjust = strength * (1 - distance / length) / (a.inverseMass + b.inverseMass)
        a.pos.addScaledVector(tmp, adjust * a.inverseMass)
        b.pos.addScaledVector(tmp, -adjust * b.inverseMass)
      }
      for (const { pos, old, radius } of this.particles) {
        if (pos.y > radius) continue
        const fall = Math.max(0, old.y - pos.y)
        pos.y = radius
        if (i === 6) {
          // Lose most of the vertical velocity in the sand. Tangential motion
          // is damped separately, leaving a short slide on the first contact.
          old.lerp(pos, 0.167)
          old.y = radius - Math.min(0.006, fall * 0.119)
        }
      }
    }
  }

  update(seconds: number) {
    const target = Math.round(clamp(seconds, 0, 1.98) / STEP)
    if (target === this.steps && target > 0) return
    while (this.steps < target) {
      this.advance()
      this.steps++
    }
    const p = this.parts, jig = this.rig.joint
    const settle = ease(0, 0.129, seconds)
    const blend = (part: Part) => jig[part].quaternion.slerp(this.initial.get(part)!, 1 - settle)
    const hip = this.pelvis.pos
    jig.hips.position.copy(hip)
    lateral.subVectors(p.thighR!.pos, p.thighL!.pos)
    orient(jig.hips.quaternion, lateral, tmp.subVectors(this.centre.pos, hip))
    blend('hips')
    shoulder.addVectors(p.upperL!.pos, p.upperR!.pos).multiplyScalar(0.5)
    lateral.subVectors(p.upperR!.pos, p.upperL!.pos)
    centre.subVectors(shoulder, hip).normalize()
    orient(jig.chest.quaternion, lateral, centre)
    blend('chest')
    jig.chest.position.copy(shoulder).add(tmp.set(0, -0.408, 0.006).applyQuaternion(jig.chest.quaternion))
    jig.head.position.copy(this.skull.pos)
    orient(jig.head.quaternion, lateral, tmp.subVectors(this.skull.pos, this.centre.pos))
    jig.head.rotateY(this.headTurn)
    blend('head')
    for (const s of [-1, 1]) {
      const side = s < 0 ? 'L' : 'R'
      const hip = p[`thigh${side}`]!.pos
      const knee = p[`shin${side}`]!.pos
      const ankle = p[`foot${side}`]!.pos
      const start = p[`upper${side}`]!.pos
      const elbow = p[`lower${side}`]!.pos
      const wrist = p[`wrist${side}`]!.pos
      const hand = p[`hand${side}`]!.pos
      const foot = jig[`foot${side}`]
      const palm = jig[`hand${side}`]
      lateral.subVectors(p.thighR!.pos, p.thighL!.pos).normalize()
      segment(jig[`thigh${side}`], hip, knee, lateral, thigh)
      segment(jig[`shin${side}`], knee, ankle, lateral, shin)
      foot.position.copy(ankle)
      const dir = tmp.subVectors(this.toes[s < 0 ? 0 : 1].pos, ankle).normalize()
      const leg = centre.subVectors(knee, ankle).normalize()
      ankleAxis.crossVectors(dir, leg)
      if (ankleAxis.lengthSq() < 0.008) ankleAxis.copy(lateral)
      orient(foot.quaternion, ankleAxis, leg)
      blend(`foot${side}`)
      lateral.subVectors(p.upperR!.pos, p.upperL!.pos).normalize()
      segment(jig[`upper${side}`], start, elbow, lateral, upper)
      segment(jig[`lower${side}`], elbow, wrist, lateral, lower)
      segment(jig[`wrist${side}`], wrist, hand, lateral, 0.091)
      palm.position.copy(hand)
      palm.quaternion.copy(jig[`lower${side}`].quaternion)
      palm.rotateX(-Math.PI / 2)
      blend(`hand${side}`)
      blend(`upper${side}`)
      blend(`lower${side}`)
      blend(`thigh${side}`)
      blend(`shin${side}`)
    }
    jig.weapon.position.copy(this.pommel.pos)
    const aim = tmp.subVectors(this.tip.pos, this.pommel.pos).normalize()
    const initial = this.initial.get('weapon')!
    jig.weapon.quaternion.copy(turn.setFromUnitVectors(centre.copy(up).applyQuaternion(initial), aim))
      .multiply(initial)
    jig.weapon.rotateY((seconds < 0.83 ? seconds : 0.83) * 4.11)
  }
}
