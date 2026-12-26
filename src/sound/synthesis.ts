import type { Cue } from './takes.ts'
import { bladePass, type Technique } from './blade.ts'

/**
 * A pressure wave under a strike, a gust of displaced air and a little blade chatter.
 * These are available on the gesture itself, even while the local Foley is decoding.
 */
export function synthesize(ctx: BaseAudioContext) {
  const rate = 24000
  const pulse = ctx.createBuffer(1, rate * 0.38, rate)
  const rush = ctx.createBuffer(1, rate * 0.52, rate)
  const edge = ctx.createBuffer(1, rate * 0.34, rate)
  const p = pulse.getChannelData(0)
  const r = rush.getChannelData(0)
  const e = edge.getChannelData(0)
  let seed = 7691
  let low = 0
  let mid = 0
  for (let i = 0; i < r.length; ++i) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const n = seed / 2147483648 - 1
    low += 0.045 * (n - low)
    mid += 0.41 * (n - mid)
    const t = i / rate
    const phase = 2 * Math.PI * (51 * t + 1.93 * (1 - Math.exp(-t / 0.018)))
    const rise = Math.min(1, i / 76)
    if (i < p.length) {
      p[i] = rise * (Math.sin(phase) * 0.69 + low * 0.9) * Math.exp(-t * 17)
    }
    if (i < e.length) {
      e[i] = rise * (mid * 1.7 * Math.exp(-t * 77) +
        (0.21 * Math.sin(t * 6201) + 0.16 * Math.sin(t * 13210)) * Math.exp(-t * 19))
    }
    r[i] = (low * 1.7 + mid * 0.48) * 25 * t * Math.exp(-t * 12) * (1 - i / r.length)
  }
  const wind = ctx.createBuffer(1, 71429, 16000)
  const w = wind.getChannelData(0)
  let gust = 0
  for (let i = 0; i < w.length; ++i) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const n = seed / 2147483648 - 1
    low += 0.033 * (n - low)
    mid += 0.47 * (n - mid)
    gust += 0.0006 * (n - gust)
    w[i] = (0.74 * low + 0.146 * mid + 0.044 * n) *
      Math.min(1, i / 420, (w.length - 1 - i) / 420) * (0.83 + gust * 15)
  }
  function air(attack: Technique) {
    const data = bladePass(attack, rate)
    const buffer = ctx.createBuffer(1, data.length, rate)
    buffer.copyToChannel(data, 0)
    return buffer
  }
  return { pulse, rush, edge, wind, sweep: air('sweep'), reverse: air('reverse'), collar: air('collar') }
}

export type Sound = Cue | 'pulse' | 'rush' | Technique

export function transient(cue: Sound) {
  switch (cue) {
    case 'sweep': case 'reverse': case 'collar': return cue
    case 'pulse': case 'body': case 'fall': return 'pulse'
    case 'warning': case 'draw': case 'jab': case 'brace':
    case 'block': case 'parry': case 'clink': return 'edge'
    default: return 'rush'
  }
}
