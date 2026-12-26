import { bladeYaw, MOVES, sweepReach } from '../combat/moves.ts'

export type Technique = 'sweep' | 'reverse' | 'collar'

// All three Foley cuts crest at about 75 ms. Move that crest to the blade's
// centre crossing, using the same release clock as the simulation.
export function stroke(attack: 'cut' | 'backcut' | Technique) {
  const move = MOVES[attack]
  const cross = 0.42 * move.active
  return { pan: 0.65 * move.sweep / MOVES.cut.sweep, rate: 0.075 / cross, cross }
}

// A low, lingering wake near the hips, a staccato draw under the fist
// and a thin line of high-frequency air passing close to the ear.
const air = {
  sweep:   { mass: 1.7, edge: 0.18, brightness: 0.23, decay: 0.038 },
  reverse: { mass: 1.2, edge: 0.91, brightness: 0.47, decay: 0.009 },
  collar:  { mass: 0.65, edge: 0.97, brightness: 0.78, decay: 0.016 },
}

/** Render once at unlock, independent of frame rate. No contact sound on a miss. */
export function bladePass(attack: Technique, sampleRate: number) {
  const move = MOVES[attack]
  const { mass, edge, brightness, decay } = air[attack]
  const release = sampleRate * move.active
  const samples = new Float32Array(Math.ceil(release + 4 * decay * sampleRate))
  let seed = samples.length
  let previous = bladeYaw(move, 0)
  let low = 0, mid = 0, high = 0, wake = 0, peak = 0
  for (let i = 1; i < samples.length - 1; i++) {
    const phase = Math.min(1, i / release)
    const angle = bladeYaw(move, phase)
    const metresPerSecond = Math.abs(angle - previous) * sampleRate * sweepReach(move, angle, phase)
    previous = angle
    const speed = metresPerSecond / 36 // near peak speed of the broad sweep
    const pressure = speed * speed
    wake += (pressure - wake) / (sampleRate * (pressure > wake ? 0.005 : decay))

    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    low += (0.023 + speed * 0.048) * (noise - low)
    mid += (0.085 + speed * 0.08) * (noise - mid)
    high += brightness * (0.55 + speed * 0.45) * (noise - high)
    const fade = Math.min(1, (samples.length - i) / (sampleRate * 0.009))
    samples[i] = (mass * low * wake + edge * (high - mid) * pressure) * fade
    peak = Math.max(peak, Math.abs(samples[i]))
  }
  const gain = 0.79 / Math.max(peak, 0.001)
  for (let i = 1; i < samples.length - 1; i++) samples[i] *= gain
  return samples
}
