import { clamp, ease, type Pose } from './choreography'
import type { Point, Rig } from './tailor'

const roots = ['indexL', 'middleL', 'ringL', 'littleL'] as const
const tips = ['indexTipL', 'middleTipL', 'ringTipL', 'littleTipL'] as const
export type Digit = typeof roots[number] | typeof tips[number] | 'thumbL'
export const digits: Digit[] = [...roots, ...tips, 'thumbL']

// Rest positions are in the checking hand's coordinates. Each knuckle and
// intermediate joint has its own pivot while sharing the main skin buffer.
export const fingers = roots.map((name, i) => {
  const x = 0.029 - i * 0.0218
  const z = [-0.064, -0.067, -0.063, -0.055][i]
  const spread = 0.016 - 0.011 * i
  const length = [0.086, 0.094, 0.087, 0.071][i]
  const radius = [0.0115, 0.0116, 0.0108, 0.0098][i]
  const root: Point = [x, 0, z]
  const tip: Point = [x + spread * 0.53, 0, z - 0.463 * length]
  return { name, end: tips[i], i, root, tip, radius, length, spread }
})

export const digitOffset = new Map<string, Point>([['thumbL', [0.029, -0.008, -0.014]]])
for (const { name, end, root, tip } of fingers) {
  digitOffset.set(name, root)
  digitOffset.set(end, tip)
}

export function attachDigits(joint: Rig['joint']) {
  for (const { name, end, root, tip } of fingers) {
    const base = joint[name]
    joint.handL.add(base)
    base.position.set(...root)
    base.add(joint[end])
    joint[end].position.set(...tip).sub(base.position)
  }
  joint.handL.add(joint.thumbL)
  joint.thumbL.position.set(...digitOffset.get('thumbL')!)
}

function opponentHand(rig: Rig, pose: Pose, t: number, run: number) {
  const brace = Math.max(pose.protect, pose.landing, Math.min(1, -pose.sink))
  const flex = Math.min(1, 0.19 + 0.36 * pose.reach + 0.57 * run + 0.42 * pose.tuck)
  const open = Math.min(1, Math.max(brace, 0.31 * pose.neutral))
  const { joint } = rig
  for (const { i, name, end } of fingers) {
    const pulse = 0.039 * Math.sin(3.71 * t + i * 0.71) + 0.023 * Math.sin(6.71 * t - i * 0.52)
    const curl = (flex * (0.69 + 0.09 * i) + pulse) * (1 - brace)
    joint[name].rotation.set(-0.744 * curl + 0.15 * open, (i - 1.5) * (0.057 * open - 0.129 * curl), 0)
    joint[end].rotation.x = -0.91 * curl + 0.313 * open
  }
  joint.thumbL.rotation.set(-flex * 0.53 + open * 0.063, flex * 0.42 - open * 0.173, 0)
}

const mix = (a: number, b: number, weight: number) => a + (b - a) * weight

// Shift the middle of a gesture while keeping both endpoints. No time
// history, so a frozen frame or replay seek gives both rigs the same hand.
const stagger = (weight: number, lead: number) => weight + lead * weight * (1 - weight)

// Blend the fold and plant together so a landing releases the tuck once.
function angle(rest: number, closed: number, flat: number, close: number, plant: number, lead: number) {
  return rest + (closed - rest) * stagger(close, lead) + (flat - rest) * stagger(plant, -lead)
}

/** Palm-local angles. The glove already has a bent fingertip and a fan
 * across the knuckles. Gather that fan on closing and keep each tip a hinge. */
export function articulate(rig: Rig, pose: Pose, t: number, run: number) {
  // createFighter names the body group by kind. Only the rider also has a view rig.
  const owner = rig.mesh.parent?.name
  if (owner === 'guard' || owner === 'heavy' || owner === 'captain') return opponentHand(rig, pose, t, run)

  const { joint } = rig
  const { neutral, protect, tuck, landing, reverse, intercept, check } = pose
  const plant = Math.max(landing, clamp(-pose.sink / 1.34))
  // The step is still short on the draw. In reverse the hand cups under
  // the crossing arm, then opens as the wrist feeds forward again.
  const draw = clamp(1 - neutral - protect - tuck - landing) * (1 - ease(0.42, 1, pose.step))
  const clear = ease(-0.27, -0.56, check.z)
  const brace = Math.max(protect, draw, reverse * clear)
  const stride = run * neutral * (0.64 - 0.21 * clear)
  const cup = reverse * (1 - clear)
  const close = clamp(tuck + stride + 0.42 * intercept + 0.64 * cup
    + (0.12 * draw + 0.44 * pose.reach) * (1 - reverse), 0, 1 - plant)

  for (const { i, name, end, length } of fingers) {
    // Little finger first on closing. The index leads the opening, and
    // the middle joint starts folding before the base knuckle follows.
    const lead = (i - 1.5) * 0.46
    const reach = stagger(brace, -lead)
    const breath = neutral * 0.028 * Math.sin(2.26 * t + i * 0.62)
    const base = mix(-0.065 - 0.069 * i + breath, 0.079 - 0.063 * i, reach)
    const tip = mix(-0.064 - 0.093 * i + breath, 0.084 - 0.095 * i, reach)
    // Lift the pre-curved leather by about 10 mm at each pad. The shorter
    // little finger needs more extension to reach the same contact plane.
    const lift = 0.01 / length
    const fan = angle(0.086 - 0.084 * reach, 0.208, -0.077, close, plant, lead)
    joint[name].rotation.set(
      angle(base, -0.78 - 0.084 * i, 0.28 * lift, close, plant, lead - 0.14),
      (1 - i / 1.5) * fan, 0,
    )
    joint[end].rotation.x = angle(tip, -0.9 - 0.06 * i, 1.34 * lift, close, plant, lead + 0.2)
  }

  // Oppose the index while cupping. Roll the thumb along its outside
  // edge as the fingers finish closing, then spread it to take weight.
  const rest = -0.12 + 0.14 * brace + neutral * 0.022 * Math.sin(2.26 * t - 0.48)
  const oppose = 0.82 * close * (1 - close) + 0.16 * (cup + intercept)
  joint.thumbL.rotation.set(
    angle(rest, -0.46, 0.19, close, plant, -0.31),
    mix(0.064 - 0.18 * brace + oppose, -0.22, plant),
    -0.16 * close + 0.08 * plant,
  )
}
