import type { Pose } from './choreography'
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

/** The free hand closes on the draw, spreads on the check and braces flat
 * on landing. Curl travels from the little finger to the index finger. */
export function articulate(rig: Rig, pose: Pose, t: number, run: number) {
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
