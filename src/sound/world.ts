import type { Army } from '../shared.ts'
import { takes } from './takes.ts'

export type Climate = Exclude<Army, 'guard'>
const rate = 16000

// Keep synthesis independent of the game and of the random take selector.
function sequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return (seed >>> 0) / 4294967296
  }
}

// Overlap the extra tail with the head at equal power. A fade to silence would
// punch a hole in the sky every time either of the two loops came around.
function loop(ctx: BaseAudioContext, channels: number, seconds: number,
  fill: (data: Float32Array, channel: number) => void) {
  const n = Math.round(rate * seconds)
  const overlap = rate * 0.16
  const buffer = ctx.createBuffer(channels, n, rate)
  for (let ch = 0; ch < channels; ++ch) {
    const data = new Float32Array(n + overlap)
    fill(data, ch)
    for (let i = 0; i < overlap; ++i) {
      const a = i / overlap * Math.PI / 2
      data[i] = data[i] * Math.sin(a) + data[n + i] * Math.cos(a)
    }
    buffer.copyToChannel(data.subarray(0, n), ch)
  }
  return buffer
}

// Small splats, each with a noisy onset and a very short trapped-air resonance.
function drop(data: Float32Array, at: number, hz: number, level: number, random: () => number) {
  const pitch = (950 + 3350 * random()) * 2 * Math.PI / hz
  const length = Math.round(hz * (0.003 + random() * 0.009))
  const resonance = 2 * Math.cos(pitch)
  const drift = (2 * Math.cos(1.18 * pitch) - resonance) / length
  let previous = 0, air = Math.sin(pitch)
  for (let i = 1; i < length && at + i < data.length; ++i) {
    const t = 1 - i / length
    data[at + i] += level * t * t * t * (air + 1.3 * (random() - 0.5))
    const next = air * (resonance + drift * i) - previous
    previous = air
    air = next
  }
}

// A remote fan bank. Turbulent air drives a broad duct resonance, with a slow
// change in blade speed. Two low passes remove the close, sharp edges.
function foundry(data: Float32Array) {
  const random = sequence(901)
  let low = 0, dull = 0, dc = 0, pressure = 0, velocity = 0
  let drive = 1
  for (let i = 0; i < data.length; ++i) {
    // The motor and wind envelopes change slowly compared with the noise.
    if (i % 32 === 0) {
      const t = i / rate
      const blades = Math.sin(43 * t + 1.9 * Math.sin(0.84 * t))
      const load = 0.91 + 0.17 * Math.sin(t * 1.1) + 0.08 * Math.sin(t * 2.56)
      drive = load * (1 + 0.21 * blades)
    }
    low += 0.086 * (2 * random() - 1 - low)
    dull += 0.057 * (low - dull)
    dc += 0.011 * (dull - dc)
    velocity += 0.043 * (dull - pressure - 0.19 * velocity)
    pressure += 0.043 * velocity
    data[i] = (1.15 * (dull - dc) + 0.56 * (pressure - dc)) * drive
  }
}

// An irregular set of breakers. The low front folds first. The wash builds
// behind it and takes longer to recede over the beach.
function surf(data: Float32Array) {
  const random = sequence(2251)
  const waves = [[0.55, 0.69], [4.92, 1], [6.58, 0.53], [12.17, 0.81], [15.48, 0.44]]
  let wave = 0, crest = 0, front = 0, wash = 0, low = 0, dc = 0, spray = 0
  for (let i = 0; i < data.length; ++i) {
    if (wave < waves.length && i >= waves[wave][0] * rate) crest += waves[wave++][1]
    crest *= 0.99992
    front += 0.00059 * (crest - front)
    wash += 0.000052 * (front - wash)
    const noise = 2 * random() - 1
    low += 0.094 * (noise - low)
    dc += 0.014 * (low - dc)
    spray += 0.48 * (noise - spray)
    data[i] = (low - dc) * (0.44 + 1.18 * front) + (spray - low) * (0.044 + 0.64 * wash)
  }
}

export function atmosphere(ctx: BaseAudioContext, climate: Climate) {
  const wet = climate === 'captain'
  const horizon = loop(ctx, 1, wet ? 19.73 : 14.81, wet ? surf : foundry)
  const air = loop(ctx, 2, 11.17, (data, ch) => {
    const random = sequence(5071 + ch)
    const wall = ch ? 2273 : 1481
    let bass = 0, low = 0, mid = 0, high = 0, gust = 0, echo = 0
    for (let i = 0; i < data.length; ++i) {
      // Gusts cross the right ear first. The diffuse rumble and individual
      // rain hits reach each ear independently of the directional wind.
      if (i % 128 === 0) {
        const t = i / rate + 0.18 * ch
        gust = (0.5 + 0.3 * Math.sin(1.83 * t) + 0.2 * Math.sin(3.21 * t + 1)) ** 2
      }
      const n = 2 * random() - 1
      bass += 0.011 * (n - bass)
      low += 0.067 * (n - low)
      mid += 0.21 * (n - mid)
      high += 0.68 * (n - high)
      if (wet) {
        data[i] += (low - bass) * (0.55 + 0.46 * gust) + (high - mid) * (0.078 + 0.067 * gust)
        if (random() < 0.007) drop(data, i, rate, 0.08 + random() ** 3 * 0.22, random)
      } else {
        const ash = (mid - low) * 0.63 + (high - mid) * 0.11
        // Stagger the dark returns from the two walls by about 50 ms.
        if (i >= wall) echo += 0.14 * (data[i - wall] - echo)
        data[i] = (low - bass) * 0.59 + ash * (0.09 + 0.66 * gust) + 0.29 * echo
      }
    }
  })
  return { horizon, air }
}

// Process only the six boot cuts. Keep the dry atlas, original offsets and
// single-voice admission intact. Without a bank, treat the fallback rush alike.
export function wetSteps(ctx: BaseAudioContext, dry: AudioBuffer, recorded: boolean) {
  const hz = dry.sampleRate
  const steps = recorded ? takes.foot : [[0, dry.duration]]
  const [start, duration] = steps[steps.length - 1]
  const buffer = ctx.createBuffer(1, Math.ceil((start + duration) * hz), hz)
  const source = dry.getChannelData(0)
  const data = buffer.getChannelData(0)
  const random = sequence(391)
  for (const [offset, seconds] of steps) {
    const begin = Math.round(offset * hz)
    const end = Math.round((offset + seconds) * hz)
    let damp = 0
    for (let i = begin; i < end; ++i) {
      damp += 0.49 * (source[i] - damp)
      data[i] = damp * 1.04
    }
    // Water squeezes out around the sole, then releases at the toe.
    for (let j = 0; j < 48; ++j) {
      const t = j < 34 ? 0.027 + random() ** 2 * 0.064 : 0.098 + random() * 0.052
      drop(data, begin + Math.round(t * hz), hz, 0.039 + random() * 0.067, random)
    }
  }
  return buffer
}
