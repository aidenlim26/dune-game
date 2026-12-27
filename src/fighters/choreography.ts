import { Vector3 } from 'three'
import { MOVES } from '../combat/moves'
import { BLADE, BLADE_ROOT, bladePose } from '../combat/path'
import type { Actor, Attack, Kind } from '../shared'
import { advance } from './stance'

export const rad = Math.PI / 180
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
export function ease(a: number, b: number, x: number) {
  const k = clamp((x - a) / (b - a))
  return k * k * (3 - 2 * k)
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/**
 * Actor-local control targets. The right hand holds the grip, the left hand
 * checks and clears. Twist leads the weapon by several frames during a cut.
 */
export class Pose {
  readonly hips = new Vector3(0, 0.89, 0)
  readonly torso = new Vector3(10, -12, 0) // pitch forward, turn left, lean left (degrees)
  readonly flinch = new Vector3() // independent neck pitch, yaw and roll
  readonly knife = new Vector3(0.34, 1.14, -0.354)
  readonly edge = new Vector3(11, 35, 6) // swing right, elevate, roll (degrees)
  readonly check = new Vector3(-0.23, 1.242, -0.481)
  step = 0
  kick = 0
  tuck = 0
  sink = 0
  roll = 0
  protect = 0
  reach = 0
  neutral = 0
  landing = 0
  intercept = 0
  reverse = 0
  pivot = 0
  checkTurn = 0
  support = 0
  elbow = 0

  blend(to: Pose, t: number) {
    this.hips.lerp(to.hips, t)
    this.torso.lerp(to.torso, t)
    this.flinch.lerp(to.flinch, t)
    this.knife.lerp(to.knife, t)
    this.edge.lerp(to.edge, t)
    this.check.lerp(to.check, t)
    this.step = mix(this.step, to.step, t)
    this.kick = mix(this.kick, to.kick, t)
    this.tuck = mix(this.tuck, to.tuck, t)
    this.sink = mix(this.sink, to.sink, t)
    this.roll = mix(this.roll, to.roll, t)
    this.protect = mix(this.protect, to.protect, t)
    this.reach = mix(this.reach, to.reach, t)
    this.neutral = mix(this.neutral, to.neutral, t)
    this.landing = mix(this.landing, to.landing, t)
    this.intercept = mix(this.intercept, to.intercept, t)
    this.reverse = mix(this.reverse, to.reverse, t)
    this.pivot = mix(this.pivot, to.pivot, t)
    this.checkTurn = mix(this.checkTurn, to.checkTurn, t)
    this.support = mix(this.support, to.support, t)
    this.elbow = mix(this.elbow, to.elbow, t)
    return this
  }
}

function ready(kind: Kind) {
  const p = new Pose()
  p.neutral = 1
  // Rest over the balls of the feet. With the shallow front shell the
  // weight is forward of the ankle midpoint, especially in a high guard.
  p.hips.z = kind === 'rider' ? -0.054 : kind === 'guard' ? -0.039 : -0.022
  if (kind === 'guard') {
    p.hips.y = 0.925
    p.torso.set(6, -22, -2)
    p.knife.set(0.28, 1.06, -0.28)
    p.edge.set(5, 54, 8)
    p.check.set(-0.265, 1.315, -0.43)
  } else if (kind === 'heavy') {
    p.hips.y = 0.902
    p.torso.set(14, -19, -2)
    p.knife.set(0.355, 1.22, -0.235)
    p.edge.set(11, 64, 5)
    p.check.set(-0.26, 1.084, -0.455)
  } else if (kind === 'captain') {
    p.hips.y = 0.923
    p.torso.set(7, 31, 2)
    p.knife.set(0.164, 1.155, -0.493)
    p.edge.set(-29, 24, -2)
    p.check.set(-0.214, 1.094, -0.256)
  }
  return p
}

const stances: Record<Kind, Pose> = {
  rider: ready('rider'), guard: ready('guard'), heavy: ready('heavy'), captain: ready('captain'),
}
const cover = new Pose()
cover.hips.set(-0.024, 0.837, 0.019)
cover.torso.set(14, 23, 5)
cover.knife.set(0.245, 1.189, -0.546)
cover.edge.set(-63, 42, -12)
cover.check.set(-0.168, 1.323, -0.436)
cover.protect = 1

const curl = new Pose()
curl.hips.set(0, 0.362, 0.057)
curl.torso.set(69, -8, 7)
curl.knife.set(0.285, 0.289, -0.191)
curl.edge.set(117, 4, 14)
curl.check.set(-0.192, 0.212, -0.325)
curl.tuck = 1

const landing = new Pose()
landing.hips.set(0.076, 0.485, -0.002)
landing.torso.set(37, 34, -18)
landing.knife.set(0.371, 0.602, -0.391)
landing.edge.set(42, 15, -43)
landing.check.set(-0.321, 0.25, -0.362)
landing.landing = 1

const dive = new Pose().blend(curl, 1)
dive.torso.set(71, -18, -8)
dive.knife.set(0.354, 0.236, -0.211)
dive.edge.set(56, -21, 13)
dive.check.set(-0.241, 0.078, -0.598)

const recoil = new Pose()
recoil.hips.set(0, 0.85, 0)
recoil.torso.set(1, -4, 0)
recoil.knife.set(0.411, 1.086, -0.214)
recoil.edge.set(34, 12, 8)
recoil.check.set(-0.376, 1.172, -0.181)

const direction = new Vector3(), handle = new Vector3(), edge = new Vector3()
const axisY = new Vector3(0, 1, 0), axisX = new Vector3(1, 0, 0)

/** Position the strong half of the blade between the incoming steel and
 * the face. A backhand cut is caught on the other side of the body.
 * All inputs are local to the defender, independent of the camera. */
function intercept(p: Pose, target: NonNullable<Actor['guardIntercept']>, kind: Kind) {
  const { x, y, z, attack, timeToImpact } = target
  const blade = BLADE[kind]
  const weight = ease(0.147, 0.006, timeToImpact) * (1 - ease(-0.02, -0.154, timeToImpact))
  if (!weight || attack === 'kick') return
  const low = ease(1.43, 1.15, y)
  const high = ease(1.43, 1.84, y)
  const across = ease(-0.19, 0.18, x)
  const gripX = 0.167 + 0.192 * across
  const gripY = clamp(y - 0.18 - 0.056 * across - 0.066 * high + 0.073 * low, 1.04, 1.66)
  const gripZ = clamp(z + 0.116 + 0.128 * high, -0.593, -0.293)
  direction.set(Math.min(-0.046, x - gripX), y - gripY, z - gripZ)
  const radius = clamp(direction.length(), 0.183, blade.length - 0.034)
  direction.normalize()
  const yaw = Math.atan2(direction.x, -direction.z)
  const pitch = Math.asin(direction.y)
  const roll = -0.33 + 0.585 * across
  // The defender's spine follows the same grind as the incoming blade.
  const v = (radius - BLADE_ROOT) / (blade.length - BLADE_ROOT)
  const bend = blade.point * v ** 3 - blade.bend * Math.sin(v * Math.PI)
  edge.set(0, 0, bend).applyAxisAngle(axisY, roll)
    .applyAxisAngle(axisX, pitch - Math.PI / 2).applyAxisAngle(axisY, -yaw)
  handle.set(x, y, z).addScaledVector(direction, -radius).sub(edge)
  p.knife.lerp(handle, weight)
  p.edge.lerp(edge.set(yaw / rad, pitch / rad, roll / rad), weight)
  p.hips.y -= weight * (0.035 * low + 0.017)
  p.torso.y += weight * (9 - 17 * across)
  p.torso.z += weight * (7 - 12 * across)
  p.check.z += weight * 0.057
  p.check.y += weight * (0.052 * high - 0.061 * low)
  p.intercept = weight
}

type Arc = Exclude<Attack, 'thrust' | 'overhead' | 'kick'>

function swing(p: Pose, attack: Arc, t: number) {
  const heavy = attack === 'heavy', rise = attack === 'rise'
  const back = attack === 'backcut' || attack === 'reverse'
  const move = MOVES[attack]
  const u = 0.5 - (p.edge.x / move.sweep) * 0.5
  // Hips are already turning while the fist is still tucked. The shoulder
  // follows, the wrist crosses, then the pelvis brakes ahead of the ribs.
  const lead = ease(-0.594, 1.207, t)
  const pulse = Math.sin(Math.PI * ease(-0.523, 1.263, t))
  const side = back ? -1 : 1
  const drive = Math.sin(Math.PI * ease(-0.624, 1.129, t))
  const slip = ease(-0.531, 0.368, t) * (1 - ease(0.482, 1.042, t))
  p.pivot = side * (17 * drive - 9 * ease(0.518, 1, t))
  p.step = 0.419 + 0.581 * ease(0, 0.394, t)
  p.reach = Math.sin(u * Math.PI)
  p.checkTurn = side * (0.68 * lead + 0.32 * pulse)
  if (attack === 'reverse') {
    // The point trails below the fist. Draw out of a crossed high guard and
    // feed the checking hand through the gap left by the weapon arm.
    p.reverse = 1
    p.torso.set(10 + 9 * drive, mix(66, -24, lead) + 15 * drive, 10 - 24 * lead - 7 * pulse)
    p.hips.set(-0.063 + 0.145 * lead + 0.041 * pulse,
      0.862 - 0.031 * pulse - 0.021 * lead, 0.011 - 0.138 * drive)
    p.check.set(-0.116 - 0.191 * lead, 1.027 + 0.276 * lead, -0.186 - 0.425 * lead)
    p.checkTurn = -0.51 - 0.49 * lead
  } else if (attack === 'sweep') {
    // Pass under a high guard. Keep the free hand guarding the cheek while
    // the weight travels in a wide, low arc over the front boot.
    p.torso.set(23 + 7 * drive, mix(-56, 95, lead), mix(-14, 17, lead) + 9 * pulse)
    p.hips.set(mix(0.095, -0.134, lead) - 0.048 * pulse,
      0.778 - 0.064 * drive + 0.024 * u, 0.045 - 0.118 * drive)
    p.check.set(-0.222 - 0.174 * pulse, 1.389 - 0.234 * lead, -0.486 + 0.598 * lead)
    // Uncoil as the edge leaves the lead hip. Counter-rotate the rear
    // shoulder out from the ribs while the head stays under the counter.
    const unwind = ease(.53, .925, t)
    p.hips.x += .013 * unwind
    p.hips.z += .086 * unwind
    p.hips.y += .054 * unwind
    p.torso.z -= 3 * unwind
    p.check.z += .19 * unwind
    p.pivot += drive * 8
  } else if (attack === 'collar') {
    // A short, level line across the high armour. Rise on the driving leg,
    // leaving the off hand low to clear the passing forearm.
    p.torso.set(13 - 6 * pulse, mix(-31, 83, lead), mix(-11, 13, lead) + 14 * pulse)
    p.hips.set(mix(0.056, -0.084, lead) - 0.071 * pulse,
      0.838 + 0.061 * drive, 0.024 - 0.132 * pulse)
    p.check.set(-0.177 - 0.164 * pulse, 1.082 - 0.112 * pulse, -0.534 + 0.594 * lead)
  } else {
    const twist = back ? mix(77, -32, lead) : mix(heavy ? -65 : -35, heavy ? 93 : 78, lead)
    p.torso.set(rise ? mix(37, -6, lead) : 11 + (heavy ? 17 : 9) * pulse,
      twist, rise ? mix(-14, 15, lead) : side * (12 * lead - 4))
    p.hips.set(side * mix(0.048, -0.085, lead),
      rise ? mix(0.493, 0.943, lead) : (heavy ? 0.846 : 0.873) - pulse * 0.027,
      0.018 - 0.092 * pulse)
    p.check.set(
      (back ? mix(-0.269, -0.31, lead) : mix(-0.202, -0.26, lead)) - 0.086 * pulse,
      rise ? 0.503 + 0.75 * lead : 1.34 - 0.262 * pulse - 0.087 * lead,
      back ? mix(0.108, -0.511, lead) : mix(-0.597, 0.123, lead),
    )
    // Cut past one shoulder so the centred camera can see the contact line.
    p.hips.x -= side * pulse * 0.06
    p.torso.z += side * pulse * 11
    if (heavy || rise) {
      const carry = ease(0.686, 0.984, t)
      p.hips.x -= 0.036 * carry
      if (heavy) p.hips.y -= 0.021 * carry
    }
    if (!rise) p.hips.y -= 0.042 * (1 - u)
    if (rise) {
      // Break the surface low, with the right shoulder already leading the
      // upward cut. Straighten the legs after the point clears the sand.
      const coil = 1 - ease(0.045, 0.394, t)
      p.hips.y -= 0.134 * coil
      p.hips.x += 0.048 * coil
      p.torso.x += 9 * coil
      p.torso.y -= 14 * coil
      p.torso.z -= 13 * coil
      p.tuck = 1 - ease(-.24, .409, t)
    } else if (back) {
      const coil = 1 - ease(0.075, 0.346, t)
      p.torso.y += 9 * coil
      p.hips.x -= 0.04 * coil
      p.hips.y -= 0.032 * coil
    }
  }
  // Move the head off the strike line before the weapon arrives. This
  // also lets the chase camera see a short draw cut under the lead elbow.
  const outside = side * slip * (attack === 'collar' ? 0.22 : 1)
  p.hips.x -= 0.031 * outside
  p.torso.z += 6.93 * outside
  p.torso.y += (attack === 'sweep' ? 14 : 7) * outside
}

function direct(p: Pose, kind: 'kick' | 'overhead' | 'thrust', t: number) {
  const hit = t < 0.45 ? ease(kind === 'kick' ? 0 : -0.213, 0.45, t) : ease(1, 0.45, t)
  const f = ease(0, 1, t)
  p.step = 0.419 + 0.581 * ease(0, 0.376, t)
  p.reach = hit
  p.pivot = 12 * Math.sin(Math.PI * ease(-0.178, 0.79, t))
  p.checkTurn = hit
  if (kind === 'thrust') {
    p.hips.set(-0.032 * hit, 0.875 - 0.056 * hit, 0.03 - 0.167 * hit)
    p.torso.set(5 + 22 * hit, -24 + 38 * f + 66 * hit, 2 + 7 * hit)
    // Sweep the checking hand outside the line as the weapon shoulder
    // advances. Crossing too close to its socket flips the trailing elbow.
    const clear = Math.sin(hit * Math.PI)
    p.check.set(-0.16 - 0.314 * hit - 0.101 * clear,
      1.415 - 0.417 * hit - 0.074 * clear, -0.538 + 0.449 * hit)
  } else if (kind === 'overhead') {
    p.hips.set(0.031 - 0.05 * f, 0.915 - 0.159 * f, -0.11 * hit)
    p.torso.set(-6 + 44 * f + 16 * hit, -31 + 81 * f + 29 * hit, -9 + 17 * f)
    p.check.set(-0.246 - 0.124 * hit, 1.55 - 0.498 * f, -0.349 + 0.416 * f)
  } else {
    p.hips.set(-0.11 + 0.034 * f, 0.903 + 0.035 * hit, -0.091 * hit)
    p.torso.set(2 - 21 * hit, 19 + 34 * hit, 9 + 7 * hit)
    p.knife.set(0.315 + 0.123 * hit, 1.246 + 0.072 * hit, -0.312 + 0.17 * hit)
    p.edge.set(39 + hit * 24, 34, 18)
    p.check.set(-0.199 - 0.127 * hit, 1.302, -0.423 + 0.251 * hit)
    p.kick = 0.5 + 0.5 * hit
  }
}

// A hand-length hilt puts the fist well beyond the longer sword grips.
// Lead each draw with the loaded leg. Bring the shoulder along the arc
// and brake the pelvis before the tip turns, without stretching the arm.
function knifeStep(p: Pose, attack: Attack, t: number) {
  if (attack === 'kick' || attack === 'reverse' || attack === 'overhead') return
  const x = p.knife.x
  if (attack === 'thrust') {
    const drive = ease(0, .418, t) * (1 - ease(.54, .951, t))
    p.hips.z -= .067 * drive
    p.hips.y -= .016 * drive
    p.check.z -= .05 * drive
    return
  }
  const broad = attack === 'heavy' || attack === 'rise'
  const low = attack === 'sweep' || attack === 'rise'
  const prepare = 1 - ease(.189, .536, t)
  const cross = attack === 'backcut' ? prepare : 0
  const lift = attack === 'rise' ? ease(.481, .962, t) : 0
  const carry = broad ? ease(.518, .87, t) : 0
  const wind = (low || broad) ? prepare : 0
  const press = Math.sin(Math.PI * clamp(t / .799))
  const side = .139 * wind - .168 * cross - .129 * carry - .058 * lift
  p.hips.x += side
  p.hips.y -= .039 * lift + .062 * (carry - lift) + .049 * (low ? prepare : 0)
  p.hips.z -= .064 * (cross + wind) + .047 * press + .018 * carry
  p.check.x += side * .92
  p.check.z -= .056 * press + .074 * cross
  p.torso.z -= 6.3 * x * (attack === 'collar' ? press : 1)
  p.torso.x += (attack === 'rise' ? 11 : 3.6) * press
}

/** Continuous contact samples, also used when entering and leaving the clip. */
function release(p: Pose, attack: Attack, t: number, length: number, drawIn = 0) {
  p.neutral = 0
  if (attack !== 'kick') {
    const grip = bladePose(attack, t, length, drawIn)
    p.knife.set(grip.x, grip.y, grip.z)
    p.edge.set(-grip.yaw / rad, grip.elevation, grip.roll)
  }
  if (attack === 'thrust' || attack === 'kick' || attack === 'overhead') direct(p, attack, t)
  else swing(p, attack, t)
}

function attackPose(p: Pose, a: Actor, end: Pose, length: number) {
  const attack = a.attack!
  const t = a.phaseT
  if (a.phase === 'active') {
    release(p, attack, t, length, a.drawIn)
    if (a.kind === 'rider') knifeStep(p, attack, t)
    return
  }
  const prep = a.phase === 'windup'
  end.blend(stances[a.kind], 1)
  release(end, attack, prep ? 0 : 1, length)
  const pulse = Math.sin(t * Math.PI)
  if (prep && attack === 'rise') {
    p.blend(dive, 1).blend(end, ease(0, 1, t))
    p.sink = -1.34 * (1 - ease(0, 0.98, t))
    return
  }
  if (prep) {
    // Continue the torso arc back into the draw. Holding the whole body
    // still until the blade is released produces an abrupt head movement.
    const move = MOVES[attack]
    const before = (t - 1) * move.windup / move.active
    if (attack === 'thrust' || attack === 'overhead') direct(end, attack, before)
    else if (attack !== 'kick') swing(end, attack, before)
  }
  if (a.kind === 'rider') knifeStep(end, attack, prep ? 0 : 1)
  const back = attack === 'backcut' || attack === 'reverse'
  const side = back ? -1 : 1
  const quick = attack === 'cut' || attack === 'backcut' || attack === 'reverse'
  const amount = prep ? ease(0, quick ? 0.924 : 0.832, t) : 1 - ease(0.071, quick ? 0.847 : 0.942, t)
  p.blend(end, amount)
  if (prep) {
    const progress = attack === 'heavy' ? Math.min(t, a.elapsed / MOVES.heavy.windup) : t
    p.step = end.step * ease(0.535, 1, progress)
    // Draw the elbow in before the forearm extends into the arc.
    p.knife.z += (back ? -0.114 : 0.064) * pulse
    p.hips.y -= (attack === 'sweep' ? 0.069 : 0.04) * pulse
    p.hips.z += 0.046 * pulse
    p.edge.y += (attack === 'thrust' ? -13 : 12) * pulse
    p.pivot -= side * (quick ? 7 : 13) * pulse
    p.torso.x -= 3 * pulse
    if (attack === 'reverse') {
      p.reverse = ease(0.131, 0.824, t)
      p.knife.y += 0.097 * pulse
      p.knife.x -= 0.036 * pulse
      p.check.z += 0.081 * pulse
      p.edge.y -= 17 * pulse
    } else if (attack === 'sweep') {
      p.knife.y -= 0.16 * pulse
      p.edge.y -= 27 * pulse
      p.check.y += 0.067 * pulse
    } else if (attack === 'overhead') {
      // Load the rear foot, open the elbow and lift the free hand before the drop.
      p.knife.x += .103 * pulse
      p.knife.y += .064 * pulse
      p.torso.y -= 13 * pulse
      p.torso.z -= 6 * pulse
      p.check.y += .087 * pulse
      p.hips.z += .041 * pulse
    } else if (attack === 'collar') {
      p.knife.y += 0.066 * pulse
      p.check.z -= 0.068 * pulse
    }
  } else {
    p.step = 1 - ease(0.296, 0.867, t)
    p.knife.z += (quick ? 0.049 : 0.011) * pulse
    p.knife.y -= (attack === 'rise' ? -0.039 : 0.095) * pulse
    // Clear the guard from the breastplate before the elbow settles.
    if (attack === 'collar' && a.kind === 'rider') p.knife.x += .019 * pulse * ease(.48, .78, t)
    p.edge.y += (attack === 'overhead' ? -8 : 24) * pulse
    const stop = Math.sin(Math.PI * ease(0, 0.431, t))
    p.hips.y -= (quick ? 0.039 : 0.062) * stop
    p.hips.x -= side * 0.028 * stop
    p.torso.x += 3 * pulse + 4 * stop
    if (MOVES[attack].sweep) {
      p.edge.x -= side * (attack === 'sweep' ? 13 : 7) * stop
      p.torso.y += side * 6 * stop
      p.check.y -= 0.063 * stop
    }
    if (attack === 'reverse') {
      p.reverse = 1 - ease(0.249, 0.791, t)
      p.knife.x += 0.104 * pulse
      p.edge.y -= 31 * pulse
    }
  }
}

/** A block arrests the release exactly at its collision sample. A stronger
 * parry also throws the attacker into stagger. In either case, take the
 * knife back along the incoming side before dropping the elbow. */
function deflect(p: Pose, actor: Actor, strike: Pose, length: number) {
  const clash = actor.bladeClash!
  const age = actor.hitAge
  const parry = actor.action === 'stagger'
  const amount = 1 - ease(parry ? 0.009 : 0.048, parry ? 0.142 : 0.386, age)
  if (amount <= 0) return
  strike.blend(stances[actor.kind], 1)
  release(strike, clash.attack, clash.phaseT, length, actor.drawIn)
  if (actor.kind === 'rider') knifeStep(strike, clash.attack, clash.phaseT)
  p.blend(strike, amount)
  const kick = Math.sin(Math.PI * ease(0, parry ? 0.158 : 0.285, age))
  const side = clash.attack === 'backcut' || clash.attack === 'reverse' ? -1 : 1
  p.knife.x += kick * side * 0.126
  p.knife.y += kick * 0.052
  p.knife.z += kick * 0.201
  p.edge.x += kick * side * 31
  p.edge.y += kick * 26
  p.torso.x -= kick * 11
  p.torso.y -= kick * 19 * side
  p.hips.z += kick * 0.052
}

/** The rib cage takes the blow first. The head follows, passes the shoulder
 * and rebounds as the rear boot catches the weight. During a riposte we
 * return authority to the attack before the start of the active blade. */
function react(p: Pose, a: Actor) {
  const age = a.hitAge
  const stagger = a.action === 'stagger'
  if ((!stagger && age >= 0.36) || a.hitPower <= 0 || a.action === 'dead') return
  const attack = a.hitAttack
  const high = !a.bladeClash && (attack === 'collar' || attack === 'rise')
  const low = !a.bladeClash && (attack === 'sweep' || attack === 'kick')
  const downward = !a.bladeClash && attack === 'overhead'
  const side = !attack || a.bladeClash ? 0 : Math.sign(MOVES[attack].sweep)
  const x = -Math.sin(a.hitYaw - a.yaw), z = -Math.cos(a.hitYaw - a.yaw)
  let strength = a.hitPower
  if (a.action === 'attack' && !a.bladeClash) {
    strength *= a.phase === 'windup' ? 1 - ease(0, 0.76, a.phaseT) : 0
  }
  const brace = stagger ? ease(0, a.bladeClash ? 0.14 : 0.068, age) * (1 - ease(0.32, 1, a.progress)) : 0
  const punch = ease(0, 0.054, age) * (1 - ease(0.065, 0.226, age))
  const settle = Math.sin(Math.PI * ease(0.123, 0.36, age))
  const shock = strength * (punch - 0.18 * settle)
  const neck = strength * (ease(0.017, 0.091, age) * (1 - ease(0.104, 0.242, age)) - 0.31 * settle)
  // A low strike drives the belt back first. A high cut catches the
  // shoulder instead, turning the chest away as the blade arm drops.
  const drift = 0.048 * brace + (low ? 0.107 : 0.032) * shock
  const lean = 11.8 * brace + (low ? -4.6 : 7.7) * shock
  const drag = (high ? 15 : 10) * side * shock
  p.hips.x += x * drift
  p.hips.z += z * drift
  p.hips.y -= (downward ? 0.117 : low ? 0.074 : 0.039) * shock
  p.torso.y -= (side * (high ? 34 : 24) + x * 11) * shock
  // Resolve the impulse in the turned rib cage, so e.g. a side hit does
  // not accidentally send a fighter backward while winding up a cut.
  const c = Math.cos(p.torso.y * rad), s = Math.sin(p.torso.y * rad)
  const dx = x * lean + z * drag, dz = z * lean - x * drag
  p.torso.x -= s * dx + c * dz
  p.torso.z += s * dz - c * dx
  p.flinch.x += ((downward ? 35 : low ? 27 : high ? -21 : -3) - 6 * z) * neck
  p.flinch.y -= (side * (high ? 29 : 18) + 12 * x) * neck
  p.flinch.z -= (13 * x + side * 11) * neck
  const wrist = shock * (1 - p.intercept)
  p.knife.x += (0.089 * x + 0.143 * side) * wrist
  p.knife.y += (high ? -0.238 : low ? 0.148 : 0.038) * wrist
  p.knife.z += 0.146 * z * wrist
  p.edge.x += (21 + 26 * side) * wrist
  p.edge.y += (high ? -26 : 8) * wrist
  p.check.x += (0.096 * x + (low ? 0.358 : high ? 0.224 : 0.094 * side)) * shock
  p.check.y += (low ? -0.224 : high || downward ? 0.269 : 0.057) * shock
  p.check.z += (0.073 * z + (low ? 0.061 : -0.095)) * shock
  p.checkTurn -= 0.71 * shock
}

function stride(p: Pose, gait: number, move: number, run: number, t: number, kind: Kind, free: boolean) {
  // The right arm comes through with the left foot; the hip and chest turn
  // against one another, compressing midway through the support phase.
  const shift = -Math.cos(gait + 0.32)
  const spring = -Math.cos(gait * 2 - 2.21 + 0.64 * run)
  const breath = Math.sin(t * 2.26) + Math.sin(t * 3.25 + 0.62) * 0.39
  const bob = breath * 0.005 + move * (-0.038 + 0.03 * spring) + 0.018 * run * spring
  p.hips.x += (1 - move) * 0.009 * Math.sin(t * 1.81) - 0.024 * shift * move
  p.hips.y += bob
  p.torso.x += breath * 0.62 + move * 3.5 + run * 11
  p.torso.y += (move * 9 + run * 11) * shift + 1.32 * Math.sin(t * 1.59)
  p.torso.z += 3.5 * move * shift
  p.knife.y += bob + 0.012 * Math.sin(t * 1.874) + 0.039 * move * shift
  p.check.y += bob + 0.014 * Math.sin(t * 2.03 + 1.6) - 0.054 * move * shift
  p.knife.z -= move * 0.092 * shift + 0.012 * Math.cos(t * 1.3)
  p.check.z += move * 0.131 * shift
  p.edge.y += 2.1 * Math.sin(t * 1.64 + 1.9)
  p.edge.x += 1.5 * Math.sin(t * 1.27)
  if (kind === 'rider') {
    const watch = (1 - move) * Math.sin(t * 1.457 + 1.21)
    const ready = (1 - move) * Math.sin(t * 2.71 + 0.34)
    p.knife.x += 0.024 * watch
    p.knife.y += 0.019 * ready
    p.check.x -= 0.021 * watch
    p.check.y += 0.024 * watch
    p.check.z -= 0.021 * ready
    p.edge.x += 3.4 * watch
    p.edge.y += 3.9 * ready
    p.edge.z += 5.42 * watch
    // Combat recovery keeps the extended forearm on its contact path.
    if (!free) return
    // Keep the elbows in the sagittal plane. The loaded sword arm has
    // less excursion than the free hand. Both pass low near the belt.
    // Arm counter-swing and compression follow Hamner & Delp (2013):
    // https://pmc.ncbi.nlm.nih.gov/articles/PMC3979434/
    const drive = move * move
    const pump = -Math.cos(gait + .12)
    const arc = pump * pump
    p.torso.x = mix(p.torso.x, 10 + 6 * run + 1.1 * spring, drive)
    p.torso.y = mix(p.torso.y, -4 + (7 + 4 * run) * shift, drive)
    p.torso.z = mix(p.torso.z, 1.8 * shift, drive)
    p.hips.y = mix(p.hips.y, .886 + (.044 - .009 * run) * spring + .003 * breath, drive)
    p.hips.x = mix(p.hips.x, .027 * Math.cos(gait - .74), drive)
    p.pivot += 8 * drive
    p.elbow -= .49 * drive
    p.checkTurn -= .41 * drive
    p.knife.x = mix(p.knife.x, .304 - .042 * pump, drive)
    p.knife.y = mix(p.knife.y, 1.048 + bob + .118 * pump + .103 * arc, drive)
    p.knife.z = mix(p.knife.z, -.228 - (.203 + .092 * run) * pump, drive)
    p.edge.x = mix(p.edge.x, 24 - 9 * pump, drive)
    p.edge.y = mix(p.edge.y, 18 + 21 * pump, drive)
    p.check.x = mix(p.check.x, -.244 - .055 * pump, drive)
    p.check.y = mix(p.check.y, 1.106 + bob - (.131 + .03 * run) * pump + .135 * arc, drive)
    p.check.z = mix(p.check.z, -.252 + (.259 + .079 * run) * pump, drive)
  }
}

export class Choreography {
  readonly pose = new Pose()
  private readonly helper = new Pose()
  private readonly previous = new Pose()
  private duration = 0
  private elapsed = 0
  private lastState = ''
  private lastElapsed = 0
  private readonly length: number
  private readonly portrait: boolean
  private rechamber = false

  constructor(kind: Kind, portrait = false) {
    this.length = BLADE[kind].length
    this.portrait = portrait
  }

  update(a: Actor, dt: number, time: number, gait: number, move: number, run: number) {
    const state = a.attack ?? a.action
    const p = this.pose
    if (state !== this.lastState || a.elapsed < this.lastElapsed) {
      this.previous.blend(p, 1)
      // A full shoulder roll lands upright. Blend any interruption out over
      // the shorter arc so returning to stance cannot rewind the somersault.
      if (this.previous.roll > 0.5) this.previous.roll -= 1
      this.elapsed = 0
      this.rechamber = this.lastState === 'backcut' && state === 'heavy'
      this.duration = this.rechamber ? 0.209 : this.lastState ?
        (a.action === 'guard' || a.action === 'stagger' ? 0.068 : 0.097) : 0
      this.lastState = state
    }
    this.lastElapsed = a.elapsed
    this.elapsed = a.action === 'stagger' ? a.elapsed : this.elapsed + dt
    p.blend(stances[a.kind], 1)
    if (a.kind === 'rider' && !this.portrait) {
      p.knife.set(0.412, 1.173, -0.297)
      p.edge.set(36, 34, -46)
    }
    stride(p, gait, move, run, time + a.id * 1.74, a.kind, a.action === 'idle' || a.action === 'slip')
    if (this.portrait) {
      const breathe = Math.sin(time * 1.63)
      const shift = Math.sin(time * 1.273 + 0.54)
      if (a.kind === 'rider') {
        p.knife.set(0.267, 1.066, -0.29)
        p.edge.set(-11, 23, -42)
      } else if (a.kind === 'captain') {
        p.knife.set(0.165, 1.15, -0.357)
        p.edge.set(-15, 36, -62)
      } else if (a.kind === 'heavy') {
        p.knife.set(0.307, 1.157, -0.226)
        p.edge.set(-3, 52, -39)
      } else {
        p.knife.set(0.274, 1.075, -0.258)
        p.edge.set(-5, 49, -42)
      }
      p.knife.x += 0.008 * shift
      p.knife.y += 0.017 * breathe
      p.knife.z -= 0.013 * shift
      p.edge.y += 1.5 * breathe
      p.edge.x += 1.8 * shift
      p.edge.z += 4 * shift
    }
    // Start a chained draw at the actual preceding wrist, even when a quick
    // riposte or feint starts before the old recovery has finished.
    const drawing = a.action === 'attack' && !this.rechamber && a.attack !== 'heavy'
    if (drawing && a.phase === 'windup' && this.duration) p.blend(this.previous, 1 - ease(0.24, 0.859, a.phaseT))
    if (a.action === 'attack' && a.attack && !a.bladeClash) attackPose(p, a, this.helper, this.length)
    else if (a.action === 'guard') {
      p.blend(cover, 0.92)
      const snap = Math.sin(Math.min(1, a.elapsed / 0.207) * Math.PI)
      p.knife.z -= 0.081 * snap
      p.knife.y += 0.044 * snap
      p.edge.x -= 7 * snap
      if (a.highGuard) {
        const lift = ease(0, .097, a.elapsed)
        p.knife.y += .395 * lift
        p.knife.z += .105 * lift
        p.edge.x -= 18 * lift
        p.edge.y -= 29 * lift
        p.torso.y -= 16 * lift
        p.check.y += .149 * lift
        p.hips.y += .045 * lift
      }
    } else if (a.action === 'stagger') {
      p.blend(recoil, 1 - ease(0.32, 1, a.progress))
    } else if (a.action === 'roll') {
      const t = a.progress
      const fold = ease(0, 0.201, t) * (1 - ease(0.713, 0.904, t))
      const plant = ease(0.694, 0.857, t) * (1 - ease(0.844, 1, t))
      p.blend(curl, fold).blend(landing, plant)
      p.roll = ease(0.045, 0.844, t)
    } else if (a.action === 'burrow') {
      const t = a.progress
      const reach = Math.sin(Math.PI * ease(.02, .42, t))
      p.blend(dive, ease(0, .29, t))
      p.hips.z -= .095 * reach
      p.check.z -= .116 * reach
      p.torso.y += 13 * reach
      // A rising cut has its own windup underground. Otherwise brace the
      // left hand on the lip and bring the front knee through before exit.
      const exit = a.sand?.phase === 'surface' ? a.sand.exit : 'rise'
      const lift = exit === 'rise' ? 0 : ease(.69, .988, t)
      p.blend(landing, lift)
      p.sink = -1.34 * ease(.045, .49, t) * (1 - lift)
      p.check.y -= .135 * Math.sin(Math.PI * lift)
      p.flinch.x -= 9 * Math.sin(Math.PI * lift)
      if (exit === 'roll') p.torso.z -= 12 * lift * Math.sin(a.moveYaw - a.yaw)
    }
    if (a.action === 'slip') {
      const weight = Math.sin(Math.PI * a.progress)
      const side = Math.sin(a.yaw - a.moveYaw)
      p.hips.y -= .102 * weight
      p.torso.z -= 14 * side * weight
      p.torso.x += 11 * weight
      p.knife.z += .095 * weight
      p.check.y += .11 * weight
    }
    if (a.inside) {
      // Keep the elbow folded and brace the free hand high over the draw.
      const press = a.phase === 'windup' ? ease(.08, 1, a.phaseT) :
        a.phase === 'recover' ? 1 - ease(.12, .96, a.phaseT) : 1
      p.step *= 1 - .72 * press
      p.check.x += (-.19 - p.check.x) * press
      p.check.y += (1.46 - p.check.y) * press
      p.check.z += (-.69 - p.check.z) * press
      p.torso.y *= 1 - .43 * press
      p.torso.z += 12 * press
      p.hips.z += .058 * press
      p.knife.z += .075 * press
    }
    if (a.binding) {
      const catchWeight = ease(0, .083, a.elapsed)
      p.check.set(-.16, 1.37, -.45 - .29 * catchWeight)
      p.knife.x -= .13 * catchWeight
      p.edge.y += 20 * catchWeight
      p.torso.y -= 32 * catchWeight
      p.hips.y -= .04 * catchWeight
    }
    if (a.rank !== undefined && a.drill && (a.action === 'idle' || a.action === 'guard')) {
      const target = this.helper.blend(stances[a.kind], 1)
      advance(target, a, gait, move, run, time)
      const available = a.guardIntercept ? ease(0, 0.154, a.guardIntercept.timeToImpact) : 1
      // At a run the light troops open the stance and drive their arms.
      // Keep individual grip and gaze variation as they break formation.
      const release = a.kind === 'rider' ? .83 * move * ease(2.35, 3.85, Math.hypot(a.vx, a.vz)) : 0
      p.blend(target, clamp(a.drill) * available * (1 - release))
    }
    if (!drawing && a.phase !== 'active' && this.elapsed < this.duration) {
      const progress = ease(0, this.duration, this.elapsed)
      p.blend(this.previous, 1 - progress)
      if (this.rechamber) {
        // Reposition above the shoulder without a false second contact sweep.
        const lift = Math.sin(Math.PI * progress)
        p.knife.y += 0.471 * lift
        p.knife.z -= 0.152 * lift
        p.edge.y += 82 * lift
        p.torso.x -= 9 * lift
      }
    }
    if (a.action === 'guard' && a.guardIntercept) intercept(p, a.guardIntercept, a.kind)
    if (a.bladeClash) deflect(p, a, this.helper, this.length)
    react(p, a)
    return p
  }
}
