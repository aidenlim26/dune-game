import { MathUtils } from 'three'
import type { Actor } from '../shared'
import type { Pose } from './choreography'

const { sin, cos, PI } = Math
const { DEG2RAD } = MathUtils

/** Ranked advance. Use the same gait as the foot solver so a load arrives
 * on the landing boot. The soldier sets drill and level on the simulation
 * clock. All variation is deterministic, including on a replay seek. */
export function advance(p: Pose, a: Actor, gait: number, move: number, run: number, time: number) {
  const rank = a.rank ?? 0
  const lead = rank - 1
  const beat = -cos(gait + 0.32) * move
  const footfall = -cos(2 * gait - 2.21 + 0.64 * run) * move
  const breath = sin(time * 2.13 + a.id * 1.74)
  const bob = 0.006 * breath + 0.026 * footfall - 0.03 * move

  // Separate habits for grip height, width and arm timing. The feet still
  // land on the same beat. A late wrist follows the turn of the shoulders.
  const carry = sin(a.id * 2.4 + 0.7)
  const spread = cos(a.id * 1.12 + 1.9)
  const lag = sin(a.id * 1.91 - 0.3)
  const swing = -cos(gait + 0.32 - lag * (a.kind === 'guard' ? 0.15 : 0.54)) * move
  // Dwell facing forward between quick looks along the rank.
  const watch = sin((1.72 + 0.32 * spread) * time + a.id * 2.78 + 1.3 * carry)
  const glance = watch ** 5

  if (a.kind === 'guard') {
    // First receive the weight, then open the weapon shoulder. Bring the
    // hilt to eye height just ahead of the point tipping over the knuckles.
    const t = a.level ?? 0
    // The simulation has already eased the order. Separate the timing
    // of the joints while preserving both endpoints and the step cadence.
    const lift = sin(PI * t)
    const plant = t + 0.213 * lift
    const open = t + (0.084 - 0.031 * lag) * lift
    const aim = t - (0.107 + 0.046 * lag) * lift
    const steady = 1 - 0.13 * rank
    // A compact two-hand carry leaves the shoulder of the adjacent file
    // clear. Load the landing side before driving the tip down the line.
    const support = cos(gait - .98) * move
    const y = .67 * bob - .017 * lift
    p.hips.set(.026 * support - .019 * plant, 0.928 + y - 0.123 * plant, -0.061 * plant)
    p.torso.set(3 + 14 * plant + 1.4 * footfall + 1.3 * carry,
      -7 + 35 * open + 4 * beat + 2.8 * spread, 5 * open + 1.9 * beat + 1.9 * lag)
    p.pivot = 4 + 6 * open - 5 * beat
    p.flinch.set(0.6 - 3 * open + 1.6 * lag,
      -4.3 * open + (8 - 3 * aim) * glance + 1.3 * spread, -1.6 * open - 1.3 * glance)
    p.knife.set(.083 + .10 * open + 0.013 * swing + 0.021 * spread,
      1.354 + y + 0.061 * open + 0.094 * lift + 0.009 * lead + 0.023 * carry,
      -.348 - .137 * aim + 0.039 * lift - 0.012 * swing + 0.011 * lag)
    p.edge.set(-7.4 - 47 * (1 - open) ** 2 + 2.1 * spread + 0.7 * watch * steady,
      80 - 80 * aim + steady * (1.7 * swing + 1.1 * breath) + 1.8 * carry,
      -32 - 22 * aim + lead * 4 + 5 * lag)
    const angle = p.edge.y * DEG2RAD
    // Cup the pommel. The short handle leaves the free palm behind the
    // sword hand when level, and beneath it when upright.
    p.check.set(p.knife.x - 0.078, p.knife.y - 0.026 - 0.094 * sin(angle),
      p.knife.z + 0.024 + 0.097 * cos(angle))
    p.support = 1
    p.elbow = -0.83 + 1.85 * open + 0.055 * spread
    p.reach = 0.84
    p.checkTurn = -0.43 + 0.13 * spread + 0.04 * breath
  } else if (a.kind === 'heavy') {
    // The checking arm sets the distance. Let the heavy point lag the belt
    // while the front shoulder drives through each footfall.
    const sink = bob + 0.016 * footfall - 0.008 * lead
    p.hips.set(-0.024 - 0.042 * beat, 0.789 + sink, -0.061 - 0.018 * footfall)
    p.torso.set(22 + 3.5 * footfall + 2 * run - 2.5 * carry,
      -31 + 9.4 * beat + 5 * spread, 4.6 + 5 * beat + 3 * lag)
    p.flinch.set(-5 + breath + 2 * lag, 4 + 12 * glance + 2 * spread, -2 - 2 * glance)
    p.knife.set(0.364 + 0.034 * swing + 0.021 * spread,
      0.932 + sink + 0.016 * swing + 0.048 * carry, -0.199 - 0.058 * swing - 0.04 * spread)
    p.edge.set(-29 + 6 * spread + 3 * watch - 3 * swing,
      18 + 3 * lead - 5.7 * footfall + 7 * carry, -37 + 6 * swing + 10 * lag)
    p.check.set(-0.263 + 0.03 * swing - 0.061 * spread,
      1.242 + sink - 0.05 * swing - 0.072 * carry, -0.647 + 0.066 * swing + 0.043 * lag)
    p.elbow = 0.14 + 0.18 * spread
    p.checkTurn = 0.32 * spread - 0.21 * swing
    p.pivot = -6 - 4 * beat
    p.reach = 0.32
  } else if (a.kind === 'captain') {
    // A high outside point clears the flanking foot. The free hand
    // counters the blade. Bring it up and in as the elbow swings forward.
    p.hips.set(0.018 - 0.033 * beat, 0.906 + bob, -0.013)
    p.torso.set(8 + 2 * footfall + 2.4 * lag,
      -34 + 10 * beat - 2 * lead + 4 * spread, -6 + 4 * beat + 2.6 * lag)
    p.flinch.set(-2 + breath - 2 * carry, 5 + 15 * glance + 2 * lag, 2.4 - 2.8 * glance)
    p.knife.set(0.433 + 0.018 * swing + 0.029 * spread,
      1.545 + bob + 0.02 * lead + 0.032 * carry, -0.247 - 0.046 * swing - 0.025 * lag)
    p.edge.set(31 + 6 * spread + 2 * watch, 60 + 3 * swing + 2 * lead + 5 * carry,
      -58 + 7 * swing + 11 * spread)
    p.check.set(-0.249 - 0.056 * swing + 0.058 * spread,
      1.216 + bob - 0.059 * swing - 0.069 * carry, -0.532 + 0.085 * swing + 0.046 * carry)
    p.elbow = 0.65 + 0.11 * carry
    p.pivot = -8 + 3 * beat
    p.checkTurn = 0.54 + 0.32 * lag - 0.2 * swing
  } else {
    // A low, loose outside carry keeps the point clear of both knees.
    // Reverse the two arms on successive steps.
    p.hips.set(-0.046 * beat, 0.767 + bob + 0.021 * footfall, -0.032)
    p.torso.set(26 + 7 * run + 4 * footfall - 3 * carry,
      -21 + 14 * beat + 5 * spread, 6 + 5 * beat + 3 * lag)
    p.flinch.set(-5 + 1.6 * breath + 2 * lag, 3 + 14 * glance + 3 * spread, -3 - 3 * glance)
    p.knife.set(0.402 + 0.03 * swing + 0.034 * spread,
      0.983 + bob + 0.067 * swing + 0.044 * carry, -0.278 - 0.157 * swing - 0.03 * lag)
    p.edge.set(32 + 5 * watch + 6 * swing + 6 * spread, -10 + 11 * swing + 8 * carry,
      -53 + 9 * footfall + 12 * spread)
    p.check.set(-0.284 + 0.041 * swing - 0.053 * spread,
      1.105 + bob - 0.114 * swing - 0.058 * carry, -0.565 + 0.113 * swing + 0.026 * lag)
    p.elbow = 0.25 + 0.09 * spread
    p.checkTurn = 0.38 * lag - 0.27 * swing
    p.pivot = 4 - 3 * beat
  }
}
