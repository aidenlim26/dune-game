import type { Actor, CombatEvent, Match } from '../shared.ts'
import { Mixer } from './mixer.ts'
import { Footfalls } from './scene.ts'

export interface CombatSound {
  unlock(): void
  setVolume(level: number): void
  setActive(on: boolean): void
  event(e: CombatEvent, match: Match): void
  update(dt: number, match: Match, cameraYaw: number): void
  reset(): void
  dispose(): void
}

const weight = { rider: 1, guard: 1.035, heavy: 0.82, captain: 0.938 }
// Distant groups outside the arena, present even on low graphics quality.
const fronts = [{ x: -16, z: -24 }, { x: 24, z: -1 }, { x: -19, z: 19 },
  { x: 9, z: -26 }, { x: -23, z: 0 }, { x: 17, z: 15 }]

/** Consume the event now. Only actor references or copied world coordinates reach the mixer. */
function combat(mix: Mixer, e: CombatEvent, match: Match) {
  const player = match.player
  const own = e.source === player.id
  const incoming = e.target === player.id
  const source = own ? player : match.actors.find(a => a.id === e.source)
  const victim = match.actors.find(a => a.id === e.target)
  const pitch = source ? weight[source.kind] : 1
  const pos = { x: e.x, z: e.z }
  const from = { at: own ? undefined : source ?? pos }
  const contact = { at: pos }
  const heavy = e.attack === 'heavy' || e.attack === 'overhead' || e.attack === 'rise'
  const kick = e.attack === 'kick'
  const reverse = e.attack === 'backcut'
  const thrust = e.attack === 'thrust'
  switch (e.type) {
    case 'windup':
      if (e.attack === 'rise') return // simultaneous with the eruption
      if (own) {
        mix.play('fabric', 0.147, e.riposte ? 1.35 : 1.1, { pan: reverse ? -0.23 : 0.23 })
        if (e.riposte) mix.play('clink', 0.16, 1.19, { pan: 0.16 })
      } else {
        // Each starts with the hilt snap. A longer drag, short catch or boot scuff reveals the move.
        const tell = heavy ? 'draw' : thrust ? 'jab' : kick ? 'brace' : 'warning'
        mix.play(tell, 0.383, pitch * (e.riposte ? 1.34 : reverse ? 0.93 : 1), from)
        if (heavy) mix.play('rush', 0.255, 0.91, { ...from, delay: 0.114 })
        mix.accent(0.65)
      }
      break
    case 'swing': {
      const arc = kick || thrust || e.attack === 'overhead' ? 0.095 : reverse ? -0.65 : 0.65
      const speed = heavy ? 0.82 : thrust ? 1.24 : e.riposte ? 1.16 : 1
      mix.play(kick ? 'fabric' : 'cut', heavy ? 0.435 : 0.341, pitch * speed,
        own ? { pan: arc, sweepTo: -arc } : from)
      if (heavy || kick) mix.play('rush', 0.243, kick ? 1.63 : 1.17, from)
      break
    }
    case 'block':
      mix.play('block', 0.538, heavy ? 0.85 : 1.02, contact)
      mix.accent()
      break
    case 'parry':
      mix.play('parry', 0.628, incoming ? 1.035 : 0.89, contact)
      mix.play('pulse', 0.269, 1.24)
      mix.accent(0.32)
      break
    case 'break':
    case 'hit': {
      const broken = e.type === 'break'
      const power = Math.min(1, (e.damage ?? 30) / 60)
      mix.play('body', 0.431 + power * 0.107, heavy || kick ? 0.86 : 1.021, contact)
      if (!kick) mix.play('slash', thrust ? 0.302 : 0.386, thrust ? 1.18 : heavy ? 0.9 : 1, contact)
      if (broken) mix.play('block', 0.383, 0.76, { ...contact, delay: 0.014 })
      if (incoming || heavy || broken || e.riposte) {
        mix.play('pulse', incoming ? 0.374 : 0.262, heavy ? 0.89 : 1.05)
      }
      mix.accent(0.39)
      break
    }
    case 'death':
      // The hit has already landed. Follow the victim through the delayed knee and body fall.
      mix.play('fall', incoming ? 0.414 : 0.36, victim ? weight[victim.kind] : 1,
        { at: incoming ? undefined : victim ?? pos })
      break
    case 'roll':
      mix.play('roll', own ? 0.328 : 0.27, pitch, from)
      break
    case 'burrow':
      mix.play('dive', 0.58, 1, from)
      mix.play('rush', 0.34, 0.83, { pan: -0.77, sweepTo: 0.71 })
      mix.accent(0.25)
      break
    case 'emerge':
      mix.play('erupt', 0.654, 1, from)
      mix.play('pulse', 0.35, 0.846)
      mix.play('rush', 0.385, 0.59, { pan: 0.68, sweepTo: -0.73 })
      mix.accent(0.2)
      break
    case 'wave':
      mix.play('rush', 0.221, 0.47, { pan: -0.84, sweepTo: 0.56 })
      mix.play('clink', 0.237, pitch * 0.79, { ...from, delay: 0.157 })
      break
    case 'victory':
      mix.play('rush', 0.3, 0.474, { pan: 0.51, sweepTo: -0.42, delay: 0.137 })
      mix.play('clink', 0.228, 0.888, { pan: 0.22, delay: 0.66 })
      break
    case 'defeat':
      mix.play('rush', 0.417, 0.43)
      mix.accent(0.12)
      break
    case 'exhausted':
      mix.play('gasp', 0.233, 0.91)
      break
  }
}

function movement(mix: Mixer, a: Actor, state: Footfalls, dt: number) {
  const side = state.advance(a, dt)
  const guarding = a.action === 'guard'
  const charged = a.kind === 'rider' && a.attack === 'heavy' && a.phase === 'windup'
  if (side || guarding !== state.guarding || charged !== state.charged) {
    const self = a.kind === 'rider'
    const at = self ? undefined : a
    if (guarding && !state.guarding) mix.play('clink', self ? 0.142 : 0.108, weight[a.kind], { at })
    if (charged && !state.charged) mix.play('rush', 0.184, 1.21, { pan: 0.34 })
    if (side) {
      const speed = Math.min(1, Math.hypot(a.vx, a.vz) / 6)
      const gain = (0.062 + 0.139 * speed) * (self ? 1 : 0.82)
      mix.play('foot', gain, (0.92 + 0.18 * speed) * weight[a.kind], { at, pan: side * 0.141 })
      if (a.sprinting && side === 1) mix.play('fabric', gain * 0.46, 0.93, { at, delay: 0.063 })
    }
    state.guarding = guarding
    state.charged = charged
  }
}

export function createSound(): CombatSound {
  let ctx: AudioContext | undefined
  let mix: Mixer | undefined
  let bank: AudioBuffer | undefined
  let active = false
  let volume = 1
  let yaw: number | undefined
  let gait = new WeakMap<Actor, Footfalls>()
  let pulseIn = 0
  let clashIn = 0.61
  let front = 0
  const lifetime = new AbortController()

  // Warm up on the title screen without opening the output device. Only the gesture can do that.
  if (typeof window !== 'undefined' && typeof OfflineAudioContext !== 'undefined') {
    const path = (import.meta.env?.BASE_URL ?? './') + 'sound/windscar.flac'
    void fetch(path, { signal: lifetime.signal, mode: 'same-origin' }).then(async response => {
      if (!response.ok) throw new Error('Foley asset HTTP ' + response.status)
      const data = await response.arrayBuffer()
      if (lifetime.signal.aborted) return
      const decoded = await new OfflineAudioContext(1, 1, 32000).decodeAudioData(data)
      if (!lifetime.signal.aborted) {
        bank = decoded
        mix?.load(decoded)
      }
    }).catch(() => {
      // Gesture-time synthesis still signals threats and impacts if decoding is unavailable.
    })
  }

  function resume() {
    if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {})
  }

  function reset() {
    mix?.reset()
    gait = new WeakMap()
    yaw = undefined
    pulseIn = 0
    clashIn = 0.61
    front = 0
  }

  return {
    unlock() {
      if (lifetime.signal.aborted || typeof AudioContext === 'undefined') return
      if (ctx) return resume()
      try {
        ctx = new AudioContext({ latencyHint: 'interactive' })
      } catch {
        // A missing output device must not block starting or resuming a round.
        return
      }
      resume()
      mix = new Mixer(ctx)
      if (bank) mix.load(bank)
      if (active) mix.volume(volume)
    },
    setVolume(level) {
      volume = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0
      if (active) mix?.volume(volume)
    },
    setActive(on) {
      if (on === active || lifetime.signal.aborted) return
      active = on
      if (on) resume()
      else mix?.reset()
      mix?.volume(on ? volume : 0)
    },
    event(e, match) {
      if (!active || !mix || !volume) return
      mix.listen(match.player, yaw ?? match.player.yaw)
      combat(mix, e, match)
    },
    update(dt, match, cameraYaw) {
      if (!active || !mix) return
      const p = match.player
      yaw = cameraYaw
      mix.listen(p, yaw)
      mix.update(Math.min(1, Math.hypot(p.vx, p.vz) / 7), p.action === 'burrow', match.status === 'defeat')
      // Keep boot phase aligned with animation even if mute is toggled mid-stride.
      if (match.status !== 'playing' || !(dt > 0) || !Number.isFinite(dt)) return
      const step = Math.min(dt, 0.1)
      for (const a of match.actors) {
        let state = gait.get(a)
        if (!state) {
          state = new Footfalls()
          gait.set(a, state)
        }
        movement(mix, a, state, step)
      }
      const health = p.hp / p.maxHp
      pulseIn -= step
      if (health < 0.29 && health > 0 && pulseIn <= 0) {
        mix.play('pulse', 0.143 - 0.17 * health, 1.21)
        pulseIn = 0.63 + health * 0.76
      }
      clashIn -= step
      if (clashIn <= 0) {
        mix.play('flank', 0.367, 0.86 + Math.random() * 0.21, { at: fronts[front] })
        front = (front + 1 + Math.floor(Math.random() * (fronts.length - 1))) % fronts.length
        clashIn = (1.34 + Math.random() * 1.58) / (1 + Math.min(match.wave - 1, 4) * 0.044)
      }
    },
    reset,
    dispose() {
      lifetime.abort()
      if (ctx) void ctx.close().catch(() => {})
      ctx = mix = bank = undefined
    },
  }
}
