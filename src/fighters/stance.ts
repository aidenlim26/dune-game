import { MathUtils } from 'three'
import type { Actor } from '../shared'
import type { Pose } from './choreography'

const { sin, cos, PI } = Math
const { DEG2RAD } = MathUtils

/** War-only advance. Use the same gait as the foot solver so a load arrives
 * on the landing boot. The soldier sets drill and level on the simulation
 * clock. All variation is deterministic, including on a replay seek. */
export function advance(p: Pose, a: Actor, gait: number, move: number, run: number, time: number) {
  const rank = a.rank ?? 0
  const lead = rank - 1
  const beat = -cos(gait + 0.32) * move
  const footfall = -cos(2 * gait - 2.21 + 0.64 * run) * move
  const breath = sin(time * 2.13 + a.id * 1.74)
  const watch = sin(1.64 * time + a.id * 2.78)
  const bob = 0.006 * breath + 0.026 * footfall - 0.03 * move

  if (a.kind === 'guard') {
    // First receive the weight, then open the weapon shoulder. Bring the
    // hilt to eye height just ahead of the point tipping over the knuckles.
    const t = a.level ?? 0
    // The simulation has already eased the order. Separate the timing
    // of the joints while preserving both endpoints and the step cadence.
    const lift = sin(PI * t)
    const plant = t + 0.213 * lift
    const open = t + 0.084 * lift
    const aim = t - 0.107 * lift
    const steady = 1 - 0.13 * rank
    const y = 0.67 * bob - 0.017 * lift
    p.hips.set(0.019 * beat - 0.033 * plant, 0.928 + y - 0.123 * plant, -0.061 * plant)
    p.torso.set(4 + 10 * plant + 2 * footfall, -7 + 35 * open + 4 * beat, 5 * open + 1.9 * beat)
    p.pivot = 4 + 6 * open - 5 * beat
    p.flinch.set(0.6 - 3 * open, -4.3 * open + watch, -1.6 * open)
    p.knife.set(0.052 + 0.131 * open + 0.013 * beat,
      1.354 + y + 0.061 * open + 0.094 * lift + 0.009 * lead,
      -0.397 - 0.088 * aim + 0.039 * lift - 0.012 * beat)
    p.edge.set(-5 - 4 * aim + 1.4 * watch * steady,
      83 - 83 * aim + steady * (1.9 * beat + 1.4 * breath), -32 - 22 * aim + lead * 4)
    const angle = p.edge.y * DEG2RAD
    // Cup the pommel. The short handle leaves the free palm behind the
    // sword hand when level, and beneath it when upright.
    p.check.set(p.knife.x - 0.078, p.knife.y - 0.026 - 0.094 * sin(angle),
      p.knife.z + 0.024 + 0.097 * cos(angle))
    p.support = 1
    p.elbow = -0.83 + 1.85 * open
    p.reach = 0.84
    p.checkTurn = -0.43
  } else if (a.kind === 'heavy') {
    // The checking arm sets the distance. Let the heavy point lag the belt
    // while the front shoulder drives through each footfall.
    const sink = bob + 0.016 * footfall - 0.008 * lead
    p.hips.set(-0.024 - 0.042 * beat, 0.789 + sink, -0.061 - 0.018 * footfall)
    p.torso.set(22 + 3.5 * footfall + 2 * run, -31 + 9.4 * beat, 4.6 + 5 * beat)
    p.flinch.set(-5 + breath, 4 + 1.2 * watch, -2)
    p.knife.set(0.364 + 0.034 * beat, 0.932 + sink + 0.016 * beat, -0.199 - 0.058 * beat)
    p.edge.set(-29 + 4 * watch - 3 * beat, 18 + 3 * lead - 5.7 * footfall, -37 + 6 * beat)
    p.check.set(-0.233 + 0.028 * beat, 1.261 + sink - 0.045 * beat, -0.629 + 0.085 * beat)
    p.elbow = 0.14
    p.pivot = -6 - 4 * beat
    p.reach = 0.32
  } else if (a.kind === 'captain') {
    // A high outside point clears the flanking foot. The free hand
    // counters the blade as the fighter changes sides.
    p.hips.set(0.018 - 0.033 * beat, 0.906 + bob, -0.013)
    p.torso.set(8 + 2 * footfall, -36 + 11 * beat - 3 * lead, -6 + 4 * beat)
    p.flinch.set(-2 + breath, 5 + 2.7 * watch, 2.4)
    p.knife.set(0.422 + 0.018 * beat, 1.534 + bob + 0.025 * lead, -0.207 - 0.058 * beat)
    p.edge.set(29 + 5 * watch, 59 + 4.6 * beat + 4 * lead, -58 + 7 * beat)
    p.check.set(-0.23 - 0.086 * beat, 1.135 + bob - 0.034 * beat, -0.598 + 0.127 * beat)
    p.elbow = 0.67
    p.pivot = -8 + 3 * beat
    p.checkTurn = 0.54
  } else {
    // A low, loose outside carry keeps the point clear of both knees.
    // Reverse the two arms on successive steps.
    p.hips.set(-0.046 * beat, 0.767 + bob + 0.021 * footfall, -0.032)
    p.torso.set(26 + 7 * run + 4 * footfall, -21 + 16 * beat, 6 + 6 * beat)
    p.flinch.set(-5 + 1.6 * breath, 3 + watch, -3)
    p.knife.set(0.394 + 0.036 * beat, 0.983 + bob + 0.082 * beat, -0.26 - 0.19 * beat)
    p.edge.set(31 + 8 * watch + 6 * beat, -10 + 11 * beat, -53 + 9 * footfall)
    p.check.set(-0.266 + 0.064 * beat, 1.111 + bob - 0.095 * beat, -0.528 + 0.204 * beat)
    p.elbow = 0.24
    p.pivot = 4 - 3 * beat
  }
}
