import { Vector3 } from 'three'
import { MOVES } from '../combat/moves'
import { BLADE, BLADE_ROOT, bladePose } from '../combat/path'
import type { Actor, Attack, Kind } from '../shared'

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

  blend(to: Pose, t: number) {
    this.hips.lerp(to.hips, t)
    this.torso.lerp(to.torso, t)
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
    return this
  }
}

function ready(kind: Kind) {
  const p = new Pose()
  p.neutral = 1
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
recoil.hips.set(0.019, 0.818, 0.037)
recoil.torso.set(-8, 21, 9)
recoil.knife.set(0.411, 1.086, -0.214)
recoil.edge.set(55, 5, 31)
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

type Arc = Extract<Attack, 'cut' | 'backcut' | 'heavy' | 'rise'>

function swing(p: Pose, attack: Arc, t: number) {
  const heavy = attack === 'heavy', rise = attack === 'rise', back = attack === 'backcut'
  const move = MOVES[attack]
  const u = 0.5 - (p.edge.x / move.sweep) * 0.5
  const lead = ease(-0.236, 0.98, t)
  const pulse = Math.sin(u * Math.PI)
  const twist = back ? mix(76, -43, lead) : mix(heavy ? -62 : -42, 85, lead)
  p.torso.set(rise ? mix(37, -6, lead) : 11 + (heavy ? 17 : 9) * pulse,
    twist, rise ? mix(-14, 15, lead) : (back ? -1 : 1) * (12 * lead - 4))
  p.hips.set((back ? -1 : 1) * mix(0.048, -0.085, lead),
    rise ? mix(0.493, 0.943, lead) : (heavy ? 0.846 : 0.873) - pulse * 0.027,
    0.018 - 0.092 * pulse)
  p.check.set(
    back ? mix(-0.269, -0.31, lead) : mix(-0.202, -0.26, lead),
    rise ? 0.503 + 0.75 * lead : 1.34 - 0.262 * pulse - 0.087 * lead,
    back ? mix(0.108, -0.511, lead) : mix(-0.597, 0.123, lead),
  )
  // Cut past one shoulder so the centred camera can see the contact line.
  const side = back ? -1 : 1
  p.hips.x -= side * pulse * 0.06
  p.torso.z += side * pulse * 11
  if (!rise) p.hips.y -= 0.042 * (1 - u)
  p.step = 0.419 + 0.581 * ease(0, 0.394, t)
  p.reach = pulse
  if (rise) p.tuck = 1 - lead
}

function direct(p: Pose, kind: 'kick' | 'overhead' | 'thrust', t: number) {
  const hit = t < 0.45 ? ease(0, 0.45, t) : ease(1, 0.45, t)
  const f = ease(0, 1, t)
  p.step = 0.419 + 0.581 * ease(0, 0.376, t)
  p.reach = hit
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

/** Continuous contact samples, also used when entering and leaving the clip. */
function release(p: Pose, attack: Attack, t: number, length: number) {
  p.neutral = 0
  if (attack !== 'kick') {
    const grip = bladePose(attack, t, length)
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
    release(p, attack, t, length)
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
  const amount = prep ? ease(0, 0.812, t) : 1 - ease(0.057, 0.974, t)
  p.blend(end, amount)
  if (prep) {
    p.step = end.step * ease(0.535, 1, t)
    // Draw the elbow in before the forearm extends into the arc.
    p.knife.z += 0.083 * pulse
    p.hips.y -= 0.038 * pulse
    p.hips.z += 0.041 * pulse
    p.edge.y += (attack === 'thrust' ? -13 : 12) * pulse
    p.torso.x -= 3 * pulse
  } else {
    p.step = 1 - ease(0.296, 0.867, t)
    p.knife.z -= 0.101 * pulse
    p.knife.y -= (attack === 'rise' ? -0.039 : 0.095) * pulse
    p.edge.y += (attack === 'overhead' ? -8 : 21) * pulse
    const stop = Math.sin(Math.PI * ease(0, 0.506, t))
    p.hips.y -= 0.051 * stop
    p.hips.x += (attack === 'backcut' ? 1 : -1) * 0.028 * stop
    p.torso.x += 3 * pulse + 4 * stop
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
  release(strike, clash.attack, clash.phaseT, length)
  p.blend(strike, amount)
  const kick = Math.sin(Math.PI * ease(0, parry ? 0.158 : 0.285, age))
  const side = clash.attack === 'backcut' ? -1 : 1
  p.knife.x += kick * side * 0.126
  p.knife.y += kick * 0.052
  p.knife.z += kick * 0.201
  p.edge.x += kick * side * 31
  p.edge.y += kick * 26
  p.torso.x -= kick * 11
  p.torso.y -= kick * 19 * side
  p.hips.z += kick * 0.052
}

function stride(p: Pose, gait: number, move: number, run: number, t: number, kind: Kind) {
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
    p.knife.z += run * (0.169 - 0.165 * shift)
    p.knife.y += run * (0.104 * shift - 0.044)
    p.edge.x += run * (14 - 11 * shift)
    p.edge.y -= run * (22 - 12 * shift)
    p.check.z += run * (0.17 + 0.181 * shift)
    p.check.y -= run * 0.154 * shift
  }
}

export class Choreography {
  readonly pose = new Pose()
  private readonly helper = new Pose()
  private readonly previous = new Pose()
  private duration = 0
  private elapsed = 0
  private lastState = ''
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
    if (state !== this.lastState) {
      this.previous.blend(p, 1)
      // A full shoulder roll lands upright. Blend any interruption out over
      // the shorter arc so returning to stance cannot rewind the somersault.
      if (this.previous.roll > 0.5) this.previous.roll -= 1
      this.elapsed = 0
      this.rechamber = this.lastState === 'backcut' && state === 'heavy'
      this.duration = this.rechamber ? 0.227 : this.lastState ?
        (a.action === 'guard' || a.action === 'stagger' ? 0.068 : 0.097) : 0
      this.lastState = state
    }
    this.elapsed += dt
    p.blend(stances[a.kind], 1)
    if (a.kind === 'rider') {
      if (this.portrait) {
        p.knife.set(0.28, 1.066, -0.309)
        p.edge.set(-9, 23, 7)
      } else {
        p.knife.set(0.412, 1.173, -0.297)
        p.edge.set(36, 34, -46)
      }
    }
    stride(p, gait, move, run, time + a.id * 1.74, a.kind)
    if (a.action === 'attack' && a.attack && !a.bladeClash) attackPose(p, a, this.helper, this.length)
    else if (a.action === 'guard') {
      p.blend(cover, 0.92)
      const snap = Math.sin(Math.min(1, a.elapsed / 0.207) * Math.PI)
      p.knife.z -= 0.081 * snap
      p.knife.y += 0.044 * snap
      p.edge.x -= 7 * snap
    } else if (a.action === 'stagger') {
      p.blend(recoil, 1 - ease(0.32, 1, a.progress))
    } else if (a.action === 'roll') {
      const t = a.progress
      const fold = ease(0, 0.201, t) * (1 - ease(0.713, 0.904, t))
      const plant = ease(0.694, 0.857, t) * (1 - ease(0.844, 1, t))
      p.blend(curl, fold).blend(landing, plant)
      p.roll = ease(0.045, 0.844, t)
    } else if (a.action === 'burrow') {
      p.blend(dive, ease(0, 0.29, a.progress))
      p.sink = -1.34 * ease(0.045, 0.49, a.progress)
    }
    if (this.elapsed < this.duration) {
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
    // Impact is an impulse layered over any current action, including a parry.
    if (a.hitAge < 0.344 && a.action !== 'dead') {
      const t = a.hitAge / 0.344
      const x = -Math.sin(a.hitYaw - a.yaw), z = -Math.cos(a.hitYaw - a.yaw)
      const shock = a.hitPower * (1 - Math.exp(-t * 26)) * (1 - ease(0.12, 1, t))
      p.torso.x -= z * 20 * shock
      p.torso.z -= x * 22 * shock
      p.torso.y += (x * 15 - z * 13) * shock
      p.hips.x += 0.058 * shock * x
      p.hips.y -= 0.062 * shock
      p.hips.z += 0.065 * shock * z
      p.knife.z += 0.142 * shock * z
      p.check.z += 0.172 * shock * z
      p.edge.x += 23 * shock
    }
    return p
  }
}
