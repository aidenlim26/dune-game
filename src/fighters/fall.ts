import { Matrix4, Quaternion, Vector3 } from 'three'
import { MOVES } from '../combat/moves'
import { STEP, type Actor } from '../shared'
import { clamp, ease } from './choreography'
import { digits, fingers } from './digits'
import { lower, segment, shin, thigh, upper } from './kinematics'
import type { Part, Rig } from './tailor'
import { bladeEnd } from './weapon'

interface PointMass {
  pos: Vector3
  old: Vector3
  origin: Vector3
  previous: Vector3
  radius: number
  inverseMass: number
}

interface Link {
  a: PointMass
  b: PointMass
  distance: number
  strength: number
  minimumOnly: boolean
  posture: boolean
}

const xAxis = new Vector3(), yAxis = new Vector3(), zAxis = new Vector3(), tmp = new Vector3()
const lateral = new Vector3(), centre = new Vector3(), shoulder = new Vector3()
const work = new Matrix4(), turn = new Quaternion()
const last = new Quaternion()
const identity = new Quaternion()
const up = new Vector3(0, 1, 0)
const ankleAxis = new Vector3()
const toeOffset = new Vector3(0, -0.052, -0.199)
const solePitch = Math.atan2(-toeOffset.y, -toeOffset.z)
const twist = 18 * STEP
const sides = [-1, 1] as const

function orient(q: Quaternion, x: Vector3, y: Vector3) {
  yAxis.copy(y).normalize()
  zAxis.crossVectors(x, yAxis).normalize()
  xAxis.crossVectors(yAxis, zAxis)
  q.setFromRotationMatrix(work.makeBasis(xAxis, yAxis, zAxis))
}

// A distance link alone also permits the knee to fold backwards. Project
// against the moving plane of the pelvis and leg. Let the hip rotate out
// when the leg opens sideways and that plane becomes poorly conditioned.
function hinge(hip: Vector3, knee: Vector3, ankle: Vector3, toe: Vector3, load: number) {
  const pole = centre.crossVectors(lateral, tmp.subVectors(ankle, hip))
  const bend = pole.dot(tmp.subVectors(knee, hip))
  if (bend < 0) {
    const adjust = Math.min(0.00087, -0.084 * bend) * load
    knee.addScaledVector(pole, adjust)
    ankle.addScaledVector(pole, -0.61 * adjust)
    hip.addScaledVector(pole, -0.5 * adjust)
  }
  pole.crossVectors(lateral, tmp.subVectors(ankle, knee))
  const forward = pole.dot(tmp.subVectors(toe, ankle))
  if (forward < 0) toe.addScaledVector(pole, Math.min(0.0015, -0.16 * forward) * load)
}

// The match still moves the root on impact. Carry only the incoming stride
// into the rig. A collision correction must never become a launch velocity.
function response(a: Actor) {
  const attack = a.fallMotion?.attack ?? a.hitAttack ?? 'thrust'
  const { vx, vz } = a.fallMotion ?? (a.elapsed <= STEP ? a : { vx: 0, vz: 0 })
  const c = Math.cos(a.yaw), s = Math.sin(a.yaw)
  const stride = new Vector3(vx * c - vz * s, 0, vx * s + vz * c).multiplyScalar(0.61).clampLength(0, 2.95)
  const angle = a.hitYaw - a.yaw
  const force = clamp(a.hitPower)
  const away = new Vector3(-Math.sin(angle), 0, -Math.cos(angle)).multiplyScalar(force)
  // Positive sweep travels left in the attacker's frame. Project that tangent
  // into the victim's frame, including on flank hits and hits from behind.
  const arc = MOVES[attack].sweep / MOVES.cut.sweep
  const cut = new Vector3(away.z, 0, -away.x).multiplyScalar(arc)
  const low = attack === 'sweep' || attack === 'reverse' || attack === 'kick'
  const high = attack === 'collar'
  const vertical = force * (attack === 'overhead' ? -1.48 : attack === 'rise' ? 0.47 : -0.11)
  const drive = attack === 'thrust' ? 2.26 : low ? 0.64 : 1.43
  const pelvis = away.clone().multiplyScalar(low ? 1.16 : 0.42).addScaledVector(cut, low ? 1.14 : 0.11)
  pelvis.y = low ? -0.47 : -0.18
  const chest = away.clone().multiplyScalar(drive).addScaledVector(cut, low ? 0.07 : high ? 1.94 : 1.5)
  chest.y = vertical
  return { stride, away, cut, pelvis, chest, torque: arc * force }
}

/**
 * Start from the interrupted animation. Integrate both the particles and the
 * bone frames at match rate so a replay seek takes the same path as live play.
 */
export class Fall {
  private readonly particles: PointMass[] = []
  private readonly links: Link[] = []
  private readonly parts: Partial<Record<Part, PointMass>> = {}
  private readonly initial = new Map<Part, { pos: Vector3, q: Quaternion, scale: number }>()
  private readonly toes: PointMass[] = []
  private readonly pommel: PointMass
  private readonly tip: PointMass
  private readonly butt: Vector3
  private readonly chord: Vector3
  private readonly roll: number
  private readonly sink: number
  private readonly centre: PointMass
  private readonly pelvis: PointMass
  private readonly skull: PointMass
  private readonly headTurn: number
  private readonly rig: Rig
  private steps = 0

  constructor(rig: Rig, actor: Actor) {
    this.rig = rig
    const { joint: j, mesh } = rig
    const { stride, away, cut, pelvis: hipKick, chest: recoil, torque } = response(actor)
    this.headTurn = clamp(-torque * 0.55 - away.x * 0.39, -0.68, 0.68)
    this.roll = torque * 2.4 + 0.64

    const add = (pos: Vector3, radius: number, mass: number, speed: Vector3, carry = 1): PointMass => {
      const old = pos.clone().addScaledVector(speed, -STEP).addScaledVector(stride, -STEP * carry)
      const point = { pos, old, origin: pos.clone(), previous: old.clone(), radius, inverseMass: 1 / mass }
      this.particles.push(point)
      return point
    }
    // Bake a partial roll into the body, leaving the palm-relative digits
    // alone. Keep any burrow offset outside the ground solver. Projecting
    // buried joints out of the sand in one tick would launch the fighter.
    const transformed = !mesh.quaternion.equals(identity)
    this.sink = transformed ? 0 : mesh.position.y
    const capture = (part: Part) => {
      const bone = j[part]
      if (transformed && bone.parent === mesh) {
        bone.position.applyQuaternion(mesh.quaternion).add(mesh.position)
        bone.quaternion.premultiply(mesh.quaternion)
      }
      this.initial.set(part, { pos: bone.position.clone(), q: bone.quaternion.clone(), scale: bone.scale.y })
      return bone
    }
    const joint = (part: Part, radius: number, mass: number, speed: Vector3, carry = 1) =>
      this.parts[part] = add(capture(part).position.clone(), radius, mass, speed, carry)
    const link = (a: PointMass, b: PointMass, strength = 1, limit?: number | 'posture') => {
      // Never force a close guard open on the first tick. Only prevent the
      // joints getting closer than their initial separation or the clearance.
      const span = a.pos.distanceTo(b.pos)
      this.links.push({
        a, b, strength, distance: typeof limit === 'number' ? Math.min(limit, span) : span,
        minimumOnly: typeof limit === 'number', posture: limit === 'posture',
      })
    }
    for (const name of digits) capture(name)
    j.eyes.scale.y = 0.008
    const pelvis = this.pelvis = joint('hips', 0.156, 10, hipKick, 0.86)
    const skull = this.skull = joint('head', 0.144, 5, recoil.clone().multiplyScalar(0.74), 1.32)
    const spine = capture('chest')
    const chest = this.centre = add(
      new Vector3(0, 0.238, 0).applyQuaternion(spine.quaternion).add(spine.position), 0.171, 11, recoil, 1.21,
    )
    link(chest, pelvis)
    link(skull, chest, 0.79)
    link(skull, pelvis, 0.12)

    for (const s of sides) {
      const side = s < 0 ? 'L' : 'R'
      const hip = joint(`thigh${side}`, 0.109, 3, hipKick, 0.86)
      // A loaded boot drags in the sand. An airborne boot finishes its
      // swing while the knee gives way under the moving pelvis.
      const foot = `foot${side}` as const
      const swing = ease(0.09, 0.26, j[foot].position.y)
      const knee = joint(`shin${side}`, 0.102, 3, new Vector3(s * 0.19, -0.48, -0.52), 0.59 + 0.32 * swing)
      const slip = new Vector3(s * 0.12, -0.32 * swing, 0).addScaledVector(away, -0.23)
      const ankle = joint(foot, 0.087, 2, slip, 0.09 + 0.74 * swing)
      const toe = add(toeOffset.clone().applyQuaternion(j[foot].quaternion).add(ankle.pos),
        0.037, 0.7, slip, 0.09 + 0.74 * swing)
      this.toes.push(toe)
      // The blade pulls one shoulder through first. Forearms and open fingers
      // trail the rib cage, with a little more reach on the checking side.
      const pull = recoil.clone().multiplyScalar(1.28).addScaledVector(away, s * torque * 0.61)
      pull.y -= s * (cut.x + away.x) * 0.39
      const shoulder = joint(`upper${side}`, 0.121, 4, pull, 1.23)
      const elbow = joint(`lower${side}`, 0.083, 2.4, new Vector3(s * 0.88, -0.36, 0).addScaledVector(recoil, 0.46))
      const drop = new Vector3(s * 0.97, s < 0 ? -0.88 : -0.49, -0.12).addScaledVector(recoil, 0.15)
      const wrist = joint(`wrist${side}`, 0.047, 0.8, drop)
      const hand = joint(`hand${side}`, s < 0 ? 0.043 : 0.058, 0.8, drop)

      link(hip, pelvis)
      link(hip, chest)
      link(hip, shoulder, 0.22)
      link(hip, knee)
      link(knee, ankle)
      link(ankle, toe)
      link(knee, toe, 0.36)
      link(hip, ankle, 0.0015, 'posture')
      link(hip, ankle, 0.8, 0.31)
      link(knee, chest, 0.67, 0.325)
      link(knee, skull, 0.74, 0.37)
      link(shoulder, chest)
      link(shoulder, pelvis, 0.79)
      link(shoulder, skull, 0.57)
      link(shoulder, elbow)
      link(elbow, wrist)
      link(wrist, hand)
      link(elbow, hand, 0.38)
      link(shoulder, wrist, 0.001, 'posture')
      link(shoulder, wrist, 0.74, 0.18)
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
    link(p.shinL!, p.shinR!, 0.001, 'posture')
    link(p.footL!, p.footR!, 0.0007, 'posture')
    link(p.shinL!, p.footR!, 0.61, 0.2)
    link(p.shinR!, p.footL!, 0.61, 0.2)
    link(p.handL!, p.handR!, 0.8, 0.124)
    link(p.lowerL!, p.lowerR!, 0.8, 0.18)
    link(p.lowerL!, p.thighL!, 0.67, 0.206)
    link(p.lowerR!, p.thighR!, 0.67, 0.206)

    // The grip origin is inside the fist. Simulate the actual butt and curved
    // point so both ends can touch down, even with a reversed grip.
    const weapon = capture('weapon')
    this.butt = new Vector3(0, actor.kind === 'captain' ? -0.21 : actor.kind === 'heavy' ? -0.14 : -0.12, 0)
    const end = new Vector3(...bladeEnd(actor.kind))
    this.chord = end.clone().sub(this.butt).normalize()
    const release = new Vector3(1.26, 0.08, -0.24).addScaledVector(cut, 0.22)
    this.pommel = add(this.butt.clone().applyQuaternion(weapon.quaternion).add(weapon.position),
      0.025, 0.46, release)
    this.tip = add(end.applyQuaternion(weapon.quaternion).add(weapon.position),
      0.007, 0.31, release.add(new Vector3(0.49, -0.94, -0.14)))
    link(this.pommel, this.tip)
    mesh.position.set(0, this.sink, 0)
    mesh.quaternion.identity()
  }

  private advance() {
    const p = this.parts
    const relaxed = 1 - ease(0.24, 0.61, Math.min(this.centre.pos.y, this.pelvis.pos.y + 0.068))
    const resting = 1 - ease(0.17, 0.35, Math.max(this.skull.pos.y, this.pelvis.pos.y))
    for (const { pos, old } of this.particles) {
      tmp.subVectors(pos, old).multiplyScalar(0.995 - 0.016 * relaxed - 0.012 * resting)
      old.copy(pos)
      pos.add(tmp)
      pos.y -= 9.81 * STEP ** 2
    }
    // Project distance constraints, resolving ground contact last each pass.
    for (let i = 0; i < 7; i++) {
      for (const { a, b, distance, strength, minimumOnly, posture } of this.links) {
        tmp.subVectors(b.pos, a.pos)
        const length = Math.max(0.0001, tmp.length())
        if (minimumOnly && length >= distance) continue
        // Once the hips or chest land, remove the springs toward the original
        // stance. Keeping those loaded can pull a boot across the sand.
        const stiffness = posture ? strength * (1 - relaxed) : strength
        const adjust = stiffness * (1 - distance / length) / (a.inverseMass + b.inverseMass)
        a.pos.addScaledVector(tmp, adjust * a.inverseMass)
        b.pos.addScaledVector(tmp, -adjust * b.inverseMass)
      }
      lateral.subVectors(p.thighR!.pos, p.thighL!.pos).normalize()
      hinge(p.thighL!.pos, p.shinL!.pos, p.footL!.pos, this.toes[0].pos, 1 - relaxed)
      hinge(p.thighR!.pos, p.shinR!.pos, p.footR!.pos, this.toes[1].pos, 1 - relaxed)
      for (const { pos, old, radius } of this.particles) {
        if (pos.y > radius) continue
        const fall = Math.max(0, old.y - pos.y)
        pos.y = radius
        if (i === 6) {
          // Lose most of the vertical velocity in the sand. Tangential motion
          // is damped separately, leaving a short slide on the first contact.
          old.lerp(pos, 0.13 + 0.09 * relaxed)
          old.y = radius - Math.min(0.006, fall * 0.119)
        }
      }
    }
  }

  update(seconds: number) {
    const target = Math.round(clamp(seconds, 0, 1.98) / STEP)
    if (target < this.steps) {
      for (const p of this.particles) {
        p.pos.copy(p.origin)
        p.old.copy(p.previous)
      }
      for (const [key, { pos, q, scale }] of this.initial) {
        const bone = this.rig.joint[key]
        bone.position.copy(pos)
        bone.quaternion.copy(q)
        bone.scale.y = scale
      }
      this.rig.mesh.position.y = this.sink
      this.steps = 0
    }
    while (this.steps < target) {
      this.advance()
      this.pose(++this.steps * STEP)
    }
  }

  private pose(seconds: number) {
    this.rig.mesh.position.y = this.sink * (1 - ease(0, 0.32, seconds))
    const p = this.parts, jig = this.rig.joint
    const settle = ease(0, 0.129, seconds)
    const blend = (part: Part) => jig[part].quaternion.slerp(this.initial.get(part)!.q, 1 - settle)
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
    // A lunging shoulder can be several centimetres ahead of its socket.
    jig.chest.position.lerp(tmp.set(0, -0.238, 0).applyQuaternion(jig.chest.quaternion)
      .add(this.centre.pos), 1 - settle)
    jig.head.position.copy(this.skull.pos)
    orient(jig.head.quaternion, lateral, tmp.subVectors(this.skull.pos, this.centre.pos))
    jig.head.rotateY(this.headTurn * ease(0.03, 0.37, seconds))
    blend('head')
    for (const s of sides) {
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
      segment(jig[`thigh${side}`], hip, knee, lateral, thigh, twist)
      segment(jig[`shin${side}`], knee, ankle, lateral, shin, twist)
      foot.position.copy(ankle)
      const dir = tmp.subVectors(this.toes[s < 0 ? 0 : 1].pos, ankle).normalize()
      const leg = centre.subVectors(knee, ankle).normalize()
      ankleAxis.crossVectors(dir, leg)
      if (ankleAxis.lengthSq() < 0.008) ankleAxis.copy(lateral)
      orient(foot.quaternion, ankleAxis, centre.crossVectors(ankleAxis, dir))
      foot.rotateX(solePitch)
      blend(`foot${side}`)
      lateral.subVectors(p.upperR!.pos, p.upperL!.pos).normalize()
      segment(jig[`upper${side}`], start, elbow, lateral, upper, twist)
      segment(jig[`lower${side}`], elbow, wrist, lateral, lower, twist)
      const cuff = jig[`wrist${side}`]
      last.copy(cuff.quaternion)
      segment(cuff, wrist, hand, lateral, 0.091, twist)
      cuff.quaternion.copy(last.rotateTowards(cuff.quaternion, twist))
      palm.position.copy(hand)
      last.copy(palm.quaternion)
      palm.quaternion.copy(jig[`lower${side}`].quaternion)
      palm.rotateX(-Math.PI / 2)
      blend(`hand${side}`)
      if (s < 0) this.relaxHand(seconds, last)
      palm.quaternion.copy(last.rotateTowards(palm.quaternion, twist))
    }
    this.dropBlade()
  }

  private relaxHand(seconds: number, previous: Quaternion) {
    const j = this.rig.joint
    const grounded = 1 - ease(0.07, 0.32, j.handL.position.y)
    // Align the palm with the sand as the forearm comes to rest.
    if (grounded > 0) {
      const normal = tmp.copy(up).applyQuaternion(j.handL.quaternion)
      if (centre.copy(up).applyQuaternion(previous).y < 0) normal.negate()
      turn.setFromUnitVectors(normal, up)
      turn.slerp(identity, 1 - grounded)
      j.handL.quaternion.premultiply(turn)
    }
    for (const { name, end, i } of fingers) {
      const t = seconds - i * 0.014
      const open = ease(0.015, 0.164, t)
      const rest = ease(0.22, 0.76, t)
      const curl = (0.27 + 0.054 * i) * rest * (1 - 0.62 * grounded)
      j[name].rotation.set(0.092 - curl, (i - 1.5) * (0.078 - 0.061 * rest), 0)
      j[end].rotation.set(0.11 - curl * 1.45, 0, 0)
      j[name].quaternion.slerp(this.initial.get(name)!.q, 1 - open)
      j[end].quaternion.slerp(this.initial.get(end)!.q, 1 - open)
    }
    const rest = ease(0.2, 0.66, seconds)
    j.thumbL.rotation.set(0.036 - rest * 0.22, -0.21 + rest * 0.27, 0)
    j.thumbL.quaternion.slerp(this.initial.get('thumbL')!.q, 1 - ease(0.02, 0.18, seconds))
  }

  private dropBlade() {
    const { weapon } = this.rig.joint
    const q = weapon.quaternion
    const aim = tmp.subVectors(this.tip.pos, this.pommel.pos).normalize()
    // Transport the old flat around the true chord. As the crossguard
    // descends, lose spin and roll onto the nearer face.
    q.premultiply(turn.setFromUnitVectors(centre.copy(this.chord).applyQuaternion(q), aim))
    const flat = lateral.set(1, 0, 0).applyQuaternion(q)
    let angle = Math.atan2(centre.crossVectors(aim, flat).y, flat.y)
    if (Math.abs(angle) > Math.PI / 2) angle -= Math.sign(angle) * Math.PI
    const free = ease(0.03, 0.46, this.pommel.pos.y)
    weapon.rotateOnAxis(this.chord, this.roll * STEP * free + clamp(angle, -twist, twist) * (1 - free))
    weapon.position.copy(this.pommel.pos).sub(tmp.copy(this.butt).applyQuaternion(q))
  }
}
