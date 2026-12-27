import { mounted } from '../command.ts'
import { companion, type Actor, type Army, type CombatEvent, type Match } from '../shared.ts'
import { MOVES } from '../combat/moves.ts'
import { stroke } from './blade.ts'
import { Mixer } from './mixer.ts'
import { Footfalls } from './scene.ts'

export interface CombatSound {
  unlock(): void
  /** Select once per battle. Replaying the same battle resets cues but keeps the world. */
  setArmy(army: Army | undefined): void
  setVolume(level: number): void
  setActive(on: boolean): void
  event(e: CombatEvent, match: Match): void
  update(dt: number, match: Match, cameraYaw: number): void
  reset(): void
  dispose(): void
}

const weight = { rider: 1, guard: 1.035, heavy: 0.82, captain: 0.938 }
// The grip and cloth lead the edge. Keep contact material out of the swing.
const technique = {
  sweep:   { cloth: 0.91, tell: 'draw',    air: 0.325, cut: 0.30, body: 0.87, slash: 0.94, bind: 0.86 },
  reverse: { cloth: 1.54, tell: 'jab',     air: 0.235, cut: 0.24, body: 1.18, slash: 1.39, bind: 1.18 },
  collar:  { cloth: 1.21, tell: 'warning', air: 0.195, cut: 0.29, body: 1.04, slash: 1.12, bind: 1.09 },
} as const
// Distant groups outside the arena, present even on low graphics quality.
const fronts = [{ x: -16, z: -24 }, { x: 24, z: -1 }, { x: -19, z: 19 },
  { x: 9, z: -26 }, { x: -23, z: 0 }, { x: 17, z: 15 }]

// Windups have no target. Allow a straight attack to turn up to 60 degrees.
// A wide cut aimed at the next rider can still catch us beyond that cone.
function threatens(e: CombatEvent, player: Actor) {
  const dx = e.x - player.x, dz = e.z - player.z
  const distance = Math.hypot(dx, dz)
  if (distance > 2.85) return false
  if (player.rank === undefined) return true
  const forward = dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw)
  const straight = e.attack && MOVES[e.attack].sweep === 0
  return forward >= (straight ? 0.5 : -0.45) * distance
}

/** Consume the event now. Only actor references or copied world coordinates reach the mixer. */
function combat(mix: Mixer, e: CombatEvent, match: Match) {
  const player = match.player
  const own = e.source === player.id
  const incoming = e.target === player.id
  const source = own ? player : match.actors.find(a => a.id === e.source)
  const victim = match.actors.find(a => a.id === e.target)
  const pitch = source ? weight[source.kind] : 1
  const pos = { x: e.x, z: e.z }
  const army = player.rank !== undefined
  const squad = army || match.actors.some(companion)
  const ally = source && companion(source)
  const attacking = e.type === 'windup' || e.type === 'swing'
  const other = squad && !own && !incoming && (ally || (victim && companion(victim)) ||
    (attacking && !threatens(e, player)) || (army && e.type === 'roll'))
  const local = squad && own
  const secondary = other ? e.source : undefined
  const threat = army && attacking && !own && !other ? e.source : undefined
  const from = { at: own ? undefined : source ?? pos, secondary, threat }
  const contact = { at: pos, secondary }
  const heavy = e.attack === 'heavy' || e.attack === 'overhead' || e.attack === 'rise'
  const kick = e.attack === 'kick'
  const variant = e.attack === 'sweep' || e.attack === 'reverse' || e.attack === 'collar' ? e.attack : undefined
  const style = variant && technique[variant]
  const reverse = e.attack === 'backcut' || e.attack === 'reverse'
  const thrust = e.attack === 'thrust'
  switch (e.type) {
    case 'windup':
      if (e.attack === 'rise') return // simultaneous with the eruption
      if (ally) {
        mix.play('fabric', 0.21, style?.cloth ?? 1.1, from)
      } else if (own) {
        const pan = reverse ? -0.23 : 0.23
        mix.play('fabric', variant === 'sweep' ? 0.196 : 0.147,
          (style?.cloth ?? 1.1) * (e.riposte ? 1.22 : 1), { pan, local })
        if (variant === 'reverse') mix.play('clink', 0.152, 1.47, { pan, local: army })
        else if (e.riposte) mix.play('clink', 0.16, 1.19, { pan, local: army })
      } else {
        // Each starts with the hilt snap. A longer drag, short catch or boot scuff reveals the move.
        const tell = style?.tell ?? (heavy ? 'draw' : thrust ? 'jab' : kick ? 'brace' : 'warning')
        mix.play(tell, 0.383, pitch * (e.riposte ? 1.34 : style?.bind ?? (reverse ? 0.93 : 1)), from)
        if (other) break
        if (heavy || variant === 'sweep') mix.play('rush', 0.255, 0.91, { ...from, delay: 0.114 })
        mix.accent(0.65)
      }
      break
    case 'swing': {
      // An ally's eruption already covers the rising blade.
      if (other && e.attack === 'rise') break
      const blade = { ...from, bladeOf: e.source, local }
      const horizontal = variant ?? (e.attack === 'cut' || e.attack === 'backcut' ? e.attack : undefined)
      if (horizontal) {
        const { pan, rate, cross } = stroke(horizontal)
        const pass = own ? { ...blade, pan, sweepTo: -pan } : blade
        // A lunge adds pressure without pulling the edge ahead of the arm.
        const closing = source ? -Math.sin(e.yaw) * source.vx - Math.cos(e.yaw) * source.vz : 0
        const drive = 1 + Math.max(-0.06, Math.min(0.13, closing * 0.016))
        if (variant && style && !other) mix.play(variant, style.air * drive, 1, { ...pass, panTime: 2 * cross })
        mix.play('cut', (style?.cut ?? 0.341) * drive, pitch * rate, { ...pass, panTime: 0.15 })
        break
      }
      const arc = kick || thrust || e.attack === 'overhead' ? 0.095 : 0.65
      const speed = heavy ? 0.82 : thrust ? 1.24 : e.riposte ? 1.16 : 1
      mix.play(kick ? 'fabric' : 'cut', heavy ? 0.435 : 0.341, pitch * speed,
        own ? { ...blade, pan: arc, sweepTo: -arc } : blade)
      if (!other && (heavy || kick)) mix.play('rush', 0.243, kick ? 1.63 : 1.17, blade)
      break
    }
    case 'block':
    case 'parry': {
      const parry = e.type === 'parry'
      mix.deflect(e.source)
      if (parry) {
        mix.play('parry', 0.628, incoming ? 1.035 : 0.89, contact)
        if (!other) mix.play('pulse', 0.269, 1.24)
      } else {
        mix.play('block', 0.538, style?.bind ?? (heavy ? 0.85 : 1.02), contact)
      }
      if (other) break
      // The sleeve snaps back towards the attacking shoulder after the bind.
      mix.play('fabric', parry ? 0.193 : 0.133, style?.cloth ?? 1.14,
        { ...from, sweepTo: reverse ? -0.39 : 0.39, delay: parry ? 0.046 : 0.019 })
      mix.accent(parry ? 0.32 : 0.52)
      break
    }
    case 'break':
    case 'hit': {
      const broken = e.type === 'break'
      const power = Math.min(1, (e.damage ?? 30) / 60)
      if (victim?.action === 'stagger' || victim?.action === 'dead') mix.deflect(victim.id)
      // One spatial contact per supporting blade. Save the bass and
      // armour layers for impacts the player lands or receives.
      if (other) {
        if (broken) mix.play('block', 0.49, 0.76, contact)
        else if (kick || heavy) mix.play('body', 0.49, 0.86, contact)
        else mix.play('slash', 0.43, style?.slash ?? (thrust ? 1.18 : 1), contact)
        break
      }
      mix.play('body', 0.431 + power * 0.107, style?.body ?? (heavy || kick ? 0.86 : 1.021), contact)
      if (!kick) {
        mix.play('slash', thrust || variant === 'collar' ? 0.302 : 0.386,
          style?.slash ?? (thrust ? 1.18 : heavy ? 0.9 : 1), contact)
      }
      if (variant === 'collar') mix.play('clink', 0.277, 1.14, { ...contact, delay: 0.007 })
      if (broken) mix.play('block', 0.383, 0.76, { ...contact, delay: 0.014 })
      if (incoming || heavy || broken || e.riposte || variant === 'sweep') {
        mix.play('pulse', incoming ? 0.374 : 0.262, heavy ? 0.89 : 1.05)
      }
      mix.accent(0.39)
      break
    }
    case 'death':
      // The hit has already landed. Follow the victim through the delayed knee and body fall.
      mix.play('fall', incoming ? 0.414 : 0.36, victim ? weight[victim.kind] : 1,
        { at: incoming ? undefined : victim ?? pos, secondary })
      break
    case 'roll':
      mix.play('roll', own ? 0.328 : 0.27, pitch, from)
      break
    case 'burrow':
      mix.play('dive', 0.58, 1, from)
      if (other) break
      mix.play('rush', 0.34, 0.83, { pan: -0.77, sweepTo: 0.71, local: army })
      mix.accent(0.25)
      break
    case 'emerge':
      mix.play('erupt', 0.654, 1, other ? contact : from)
      if (other) break
      mix.play('pulse', 0.35, 0.846)
      mix.play('rush', 0.385, 0.59, { pan: 0.68, sweepTo: -0.73, local: army })
      mix.accent(0.2)
      break
    case 'machine':
      if (own || incoming || (source && Math.hypot(source.x-player.x,source.z-player.z)<29)) {
        mix.play('block',own ? .32 : .17,1.48,from)
        mix.play('erupt',own ? .23 : .12,1.85,from)
      }
      break
    case 'jet':
      if (own || (source && Math.hypot(source.x-player.x,source.z-player.z)<19))
        mix.play('rush',own ? .26 : .15,1.22,from)
      break
    case 'vent':
      mix.play('clink',.34,1.15)
      mix.play('clink',.32,1.57,{delay:.14})
      break
    case 'plate':
      mix.play('parry', .62, .75)
      mix.play('pulse', .57, .86, { delay:.06 })
      break
    case 'launch':
      mix.play('erupt', .59, 1.35)
      mix.play('rush', .66, .81, { pan: .31, sweepTo: -.16 })
      mix.play('pulse', .43, .91)
      break
    case 'miss':
      mix.play('fall', .31, .66)
      break
    case 'rupture':
    case 'shell':
    case 'feed':
    case 'sabotage':
      mix.play('block', .55, e.type === 'sabotage' ? 1.15 : .65)
      mix.play('pulse', .66, .61)
      mix.play('erupt', .72, .65, { delay: .06 })
      mix.accent(.32)
      break
    case 'wave':
      if (match.raid?.phase === 'reinforcements') {
        const { choice } = match.raid
        const at = match.raid[choice]
        if (choice === 'riders') mix.play('fabric', .73, 1.35, { at })
        else mix.play('block', .76, .68, { at })
      }
      mix.play('rush', 0.221, 0.47, { pan: -0.84, sweepTo: 0.56 })
      mix.play('clink', 0.237, pitch * 0.79, { ...from, delay: 0.157 })
      break
    case 'victory':
      if (match.harvest) {
        for (const delay of [.08, .56, 1.17, 1.9]) {
          mix.play('pulse', .64, .51 + delay * .13, { delay })
          mix.play('erupt', .56, .7 - delay * .11, { delay: delay + .07 })
        }
      }
      mix.play('rush', 0.3, 0.474, { pan: 0.51, sweepTo: -0.42, delay: 0.137 })
      mix.play('clink', 0.228, 0.888, { pan: 0.22, delay: 0.66 })
      break
    case 'defeat':
      if (match.harvest?.remaining === 0) {
        mix.play('pulse', .62, .59)
        mix.play('erupt', .65, .63, { delay: .06 })
      }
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
  const self = a.id === 0
  const charged = self && a.attack === 'heavy' && a.phase === 'windup'
  if (side || guarding !== state.guarding || charged !== state.charged) {
    const support = !self && (a.rank !== undefined || companion(a))
    const from = { at: self ? undefined : a, secondary: support ? a.id : undefined }
    if (guarding && !state.guarding) mix.play('clink', self ? 0.142 : 0.108, weight[a.kind], from)
    if (charged && !state.charged) mix.play('rush', 0.184, 1.21, { pan: 0.34 })
    if (side) {
      const speed = Math.min(1, Math.hypot(a.vx, a.vz) / 6)
      const gain = (0.062 + 0.139 * speed) * (self ? 1 : 0.82)
      mix.play('foot', gain, (0.92 + 0.18 * speed) * weight[a.kind], { ...from, pan: side * 0.141 })
      if (a.sprinting && side === 1) mix.play('fabric', gain * 0.46, 0.93, { ...from, delay: 0.063 })
    }
    state.guarding = guarding
    state.charged = charged
  }
}

export function createSound(): CombatSound {
  let ctx: AudioContext | undefined
  let mix: Mixer | undefined
  let bank: AudioBuffer | undefined
  let army: Army | undefined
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
      mix.setArmy(army)
      if (bank) mix.load(bank)
      if (active) mix.volume(volume)
    },
    setArmy(next) {
      army = next
      mix?.setArmy(next)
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
      const c = match.citadel
      const burst = c?.burst
      if (burst && match.time >= burst.fires && match.time < burst.ends) {
        const t = match.time - burst.fires
        if (Math.floor(t * 12) > Math.floor((t - step) * 12)) {
          const pan = (t - .4) * .94
          mix.play('block', .18, .55 + t*.31, {pan})
          mix.play('erupt', .18, 1.56, {pan, delay: .028})
        }
      }
      for (const a of match.actors) {
        if (c && (mounted(c,a.id) || (a.x-p.x)**2 + (a.z-p.z)**2 > 225)) continue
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
