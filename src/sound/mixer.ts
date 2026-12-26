import type { Actor, Army } from '../shared.ts'
import { locate } from './scene.ts'
import { synthesize, transient } from './synthesis.ts'
import type { Sound } from './synthesis.ts'
import { takes, type Cue } from './takes.ts'
import { atmosphere, wetSteps, type Climate } from './world.ts'

type Point = { x: number, z: number }
type Listener = Pick<Actor, 'x' | 'z' | 'rank'>
type Placement = {
  at?: Point, pan?: number, sweepTo?: number, panTime?: number, delay?: number, bladeOf?: number
  secondary?: number // actor in a supporting fight
  threat?: number // hostile blade in reach of the player in an army fight
  local?: boolean // player's grip, release or sand
}

// Three continuous weather layers plus at most 17 one-shots.
const MAX_VOICES = 17
const MAX_SECONDARY = 8
const impacts = new Set<Sound>(['body', 'slash', 'block', 'parry', 'dive', 'erupt'])
const limit: Partial<Record<Sound, number>> = {
  flank: 4, foot: 7, fabric: 8, clink: 9, rush: 10, cut: 12, sweep: 12, reverse: 12, collar: 12,
}
const gap: Partial<Record<Sound, number>> = { gasp: 0.55, clink: 0.075, fabric: 0.05, foot: 0.014 }

function recorded(cue: Sound): cue is Cue {
  return cue in takes
}

function ramp(param: AudioParam, to: number, now: number, seconds: number) {
  // Anchor even when the preceding ramp finished long ago. Without an explicit start,
  // Chrome interpolates from that old timestamp and can cut a transient off in one sample.
  const current = param.value
  param.cancelScheduledValues(now)
  param.setValueAtTime(current, now)
  param.linearRampToValueAtTime(to, now + seconds)
}

function glide(param: AudioParam, value: number, now: number, threshold: number) {
  if (Math.abs(param.value - value) > threshold) param.setTargetAtTime(value, now, 0.013)
}

/** Only the single-use buffer sources change. Keep filters, gains and panners in the pool. */
class Voice {
  readonly gain: AudioParam
  readonly pan: AudioParam
  readonly cutoff: AudioParam
  readonly input: BiquadFilterNode
  source?: AudioBufferSourceNode
  at?: Point
  bladeOf?: number
  secondary = false
  threat = false
  volume = 0

  constructor(ctx: AudioContext, bus: AudioNode) {
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    const panner = ctx.createStereoPanner()
    filter.Q.value = -3
    filter.connect(gain).connect(panner).connect(bus)
    this.input = filter
    this.cutoff = filter.frequency
    this.gain = gain.gain
    this.pan = panner.pan
  }

  position(listener: Point, yaw: number, now: number, init: boolean) {
    if (!this.at) return
    const loc = locate(this.at.x - listener.x, this.at.z - listener.z, yaw)
    if (init) {
      this.gain.setValueAtTime(loc.gain * this.volume, now)
      this.pan.setValueAtTime(loc.pan, now)
      this.cutoff.setValueAtTime(loc.cutoff, now)
    } else {
      glide(this.gain, loc.gain * this.volume, now, 0.003)
      glide(this.pan, loc.pan, now, 0.015)
      glide(this.cutoff, loc.cutoff, now, 150)
    }
  }

  stop(now: number) {
    if (!this.source) return
    this.at = undefined
    this.bladeOf = undefined
    ramp(this.gain, 0, now, 0.009)
    this.source.stop(now + 0.01)
  }
}

export class Mixer {
  private readonly master: GainNode
  private readonly field: BiquadFilterNode
  private readonly weather: GainNode
  private readonly upwind: StereoPannerNode
  private readonly crosswind: GainNode
  private readonly skies: Partial<Record<Climate, ReturnType<typeof atmosphere>>> = {}
  private climate?: Climate
  private bed?: { gain: AudioParam, loops: AudioBufferSourceNode[] }
  private shore?: StereoPannerNode
  private wet?: AudioBuffer
  private readonly duck: GainNode
  private readonly core
  private readonly pool: Voice[] = []
  private readonly last = new Map<string, number>()
  private readonly previous = new Map<Sound, number>()
  private bank?: AudioBuffer
  private listener: Listener = { x: 0, z: 0 }
  private yaw = 0
  private muted = true
  private submerged = false
  private defeated = false

  constructor(private readonly ctx: AudioContext) {
    this.core = synthesize(ctx)
    this.weather = ctx.createGain()
    this.weather.gain.value = 0.088
    this.upwind = ctx.createStereoPanner()
    this.crosswind = ctx.createGain()
    const grains = ctx.createBufferSource()
    grains.buffer = this.core.wind
    grains.loop = true
    grains.connect(this.upwind).connect(this.crosswind).connect(this.weather)
    grains.start()
    this.duck = ctx.createGain()
    this.field = ctx.createBiquadFilter()
    this.field.Q.value = -3
    this.field.frequency.value = 18000
    this.master = ctx.createGain()
    this.master.gain.value = 0

    const compressor = ctx.createDynamicsCompressor()
    compressor.threshold.value = -8
    compressor.knee.value = 6
    compressor.ratio.value = 14
    compressor.attack.value = 0.002
    compressor.release.value = 0.17
    this.weather.connect(this.duck).connect(this.field)
    this.field.connect(compressor).connect(this.master).connect(ctx.destination)
  }

  load(buffer: AudioBuffer) {
    if (this.bank) return
    this.bank = buffer
    this.wet = undefined
    // The FLAC can finish decoding during a storm. Only the desert uses its wind.
    if (!this.climate) this.changeWeather()
  }

  setArmy(army: Army | undefined) {
    const climate = army === 'guard' ? undefined : army
    if (this.climate === climate) return
    this.climate = climate
    this.changeWeather()
  }

  private changeWeather() {
    const { ctx, climate, bank } = this
    const sky = climate && (this.skies[climate] ??= atmosphere(ctx, climate))
    const now = ctx.currentTime
    const start = this.bed && !this.muted ? now + 0.025 : now
    if (this.bed) {
      if (!this.muted) ramp(this.bed.gain, 0, now, 0.024)
      for (const source of this.bed.loops) source.stop(start)
      this.bed = undefined
    }
    this.shore = undefined
    const strength = climate === 'heavy' ? 0.27 : climate === 'captain' ? 0.54 : 1
    ramp(this.crosswind.gain, strength, now, 0.025)
    if (!climate && !bank) return

    const bed = ctx.createGain()
    const loops: AudioBufferSourceNode[] = []
    this.bed = { gain: bed.gain, loops }
    bed.gain.value = 0
    bed.connect(this.weather)
    ramp(bed.gain, 1, start, 0.12)
    function layer(buffer: AudioBuffer) {
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.onended = () => source.disconnect()
      loops.push(source)
      return source
    }
    if (sky) {
      const wide = layer(sky.air)
      wide.connect(bed)
      wide.start(start)
      const distant = layer(sky.horizon)
      if (climate === 'captain') {
        this.shore = ctx.createStereoPanner()
        distant.connect(this.shore).connect(bed)
      } else distant.connect(bed)
      distant.start(start)
    } else if (bank) {
      // Preserve the original two decorrelated desert takes and playback rates.
      for (const [i, [offset, duration]] of takes.wind.entries()) {
        const source = layer(bank)
        const pan = ctx.createStereoPanner()
        source.loopStart = offset
        source.loopEnd = offset + duration
        source.playbackRate.value = i ? 0.813 : 0.895
        pan.pan.value = i ? 0.76 : -0.76
        source.connect(pan).connect(bed)
        source.start(start, offset + i * 3.7)
      }
    }
  }

  volume(level: number) {
    this.muted = level === 0
    // Bring the compressor's automatic makeup gain back down before the master fader.
    ramp(this.master.gain, 0.76 * level * level, this.ctx.currentTime, 0.016)
  }

  accent(depth = 0.52) {
    const now = this.ctx.currentTime
    ramp(this.duck.gain, depth, now, 0.018)
    this.duck.gain.setTargetAtTime(1, now + 0.065, 0.165)
  }

  listen(listener: Listener, yaw: number) {
    this.listener = listener
    this.yaw = yaw
  }

  update(speed: number, submerged: boolean, defeated: boolean) {
    const now = this.ctx.currentTime
    for (const voice of this.pool) {
      if (voice.source && voice.at) voice.position(this.listener, this.yaw, now, false)
    }
    // World sand travels toward -X. Preserve its bearing as the camera turns.
    glide(this.upwind.pan, 0.61 * Math.cos(this.yaw), now, 0.018)
    // The opening to the sea is 30 degrees right of -Z (world/tide-air).
    if (this.shore) glide(this.shore.pan, 0.34 * Math.sin(this.yaw + Math.PI / 6), now, 0.012)
    glide(this.weather.gain, 0.084 + 0.033 * speed + 0.012 * Math.sin(now * 0.57), now, 0.004)
    if (submerged !== this.submerged || defeated !== this.defeated) {
      this.submerged = submerged
      this.defeated = defeated
      ramp(this.field.frequency, defeated ? 660 : submerged ? 790 : 18000, now,
        defeated ? 0.37 : submerged ? 0.092 : 0.035)
    }
  }

  // A stopped blade cannot finish travelling past the listener. Leave other
  // fighters, the impact itself and any ringing steel alone.
  deflect(actor: number) {
    const now = this.ctx.currentTime
    for (const voice of this.pool) if (voice.bladeOf === actor) voice.stop(now)
  }

  play(cue: Sound, level: number, rate = 1, placement: Placement = {}) {
    const { at, pan = 0, sweepTo, panTime = 0.145, delay = 0, bladeOf, secondary, local, threat } = placement
    const ctx = this.ctx
    const now = ctx.currentTime
    if (this.muted || (cue === 'flank' && !this.bank)) return
    // Pool massed footsteps and sand by distance, independent of the order
    // of the two ranks. Keep separate clocks for each real threat and grip.
    const army = this.listener.rank !== undefined
    const crowd = army && secondary !== undefined
    const near = crowd && at && Math.hypot(at.x - this.listener.x, at.z - this.listener.z) <= 3.5
    const sand = cue === 'dive' || cue === 'erupt'
    let key: string = cue
    if (crowd) key += near ? '/near' : '/far'
    else if (threat !== undefined) key += '/threat/' + threat
    else if (army && local) key += '/local'
    else if (secondary !== undefined) key += '/side/' + secondary
    else if (bladeOf !== undefined) key += '/' + bladeOf
    const interval = crowd ? (sand ? 0.32 : 0.085) : gap[cue] ?? 0.024
    if (now - (this.last.get(key) ?? -1) < interval) return
    let busy = 0, supporting = 0, threats = 0
    let slot: Voice | undefined
    for (const voice of this.pool) {
      if (voice.source) {
        busy++
        if (voice.secondary) supporting++
        if (voice.threat) threats++
      } else slot = voice
    }
    // Reserve headroom at admission. Never chop a ringing blade to free a slot.
    let cap = limit[cue] ?? MAX_VOICES
    if (crowd) {
      // Two movement voices, one more for sand, then distant and nearby
      // impacts. At full pressure nine voices remain for the player.
      const contact = impacts.has(cue) && !sand
      const slots = sand ? 3 : (contact ? 4 : 1) + (near ? 1 : 0)
      if (supporting >= slots) return
      cap = MAX_VOICES - (contact ? 5 : 7)
    } else if (threat !== undefined) {
      if (threats >= 3 || (cue === 'rush' && threats > 1)) return
      cap = MAX_VOICES - 3
    } else if (secondary !== undefined) {
      // Reserve the last two supporting slots for landings and impacts.
      const reserve = impacts.has(cue) ? 0 : 2
      if (supporting >= MAX_SECONDARY - reserve) return
      cap = Math.min(cap, MAX_VOICES - 4 - reserve)
    } else if (local) cap = MAX_VOICES - 2
    else if (army && (cue === 'pulse' || cue === 'fall')) cap = MAX_VOICES - 3
    if (busy >= cap) return
    if (!slot) {
      slot = new Voice(ctx, this.field)
      this.pool.push(slot)
    }

    const source = ctx.createBufferSource()
    const start = now + delay
    this.last.set(key, now)
    let offset = 0
    let duration: number
    let buffer: AudioBuffer
    if (!recorded(cue) || !this.bank) {
      buffer = this.core[transient(cue)]
      duration = buffer.duration
    } else {
      const group = takes[cue]
      const last = this.previous.get(cue)
      const index = last === undefined ? Math.floor(Math.random() * group.length) :
        (last + 1 + Math.floor(Math.random() * (group.length - 1))) % group.length
      this.previous.set(cue, index)
      buffer = this.bank
      offset = group[index][0]
      duration = group[index][1]
    }
    if (cue === 'foot' && this.climate === 'captain') {
      this.wet ??= wetSteps(ctx, buffer, !!this.bank)
      buffer = this.wet
    }
    source.buffer = buffer
    const pitch = rate * (0.963 + 0.074 * Math.random())
    source.playbackRate.value = pitch
    slot.source = source
    slot.at = at
    slot.bladeOf = bladeOf
    slot.secondary = secondary !== undefined
    slot.threat = threat !== undefined
    slot.volume = level * (crowd && sand ? 0.22 : slot.secondary ? 0.3 : 1) * (0.91 + 0.09 * Math.random())
    slot.pan.cancelScheduledValues(now)
    slot.cutoff.cancelScheduledValues(now)
    slot.gain.cancelScheduledValues(now)
    if (at) {
      slot.position(this.listener, this.yaw, now, true)
    } else {
      slot.gain.setValueAtTime(slot.volume, now)
      slot.cutoff.setValueAtTime(16000, now)
      slot.pan.setValueAtTime(pan, start)
      if (sweepTo !== undefined) {
        slot.pan.linearRampToValueAtTime(sweepTo, start + panTime / pitch)
      }
    }
    const voice = slot
    source.onended = () => {
      source.disconnect()
      voice.source = undefined
      voice.at = undefined
      voice.bladeOf = undefined
    }
    source.connect(voice.input)
    source.start(start, offset, duration)
  }

  reset() {
    const now = this.ctx.currentTime
    for (const voice of this.pool) voice.stop(now)
    this.last.clear()
    this.previous.clear()
    this.defeated = this.submerged = false
    ramp(this.field.frequency, 18000, now, 0.035)
    ramp(this.duck.gain, 1, now, 0.035)
  }
}
