import type { Actor, Difficulty, Position } from './shared.ts'

// Shared metres in world space. The great doorway faces south (+Z).
export const FRONT = -20, BACK = -84, GATE = 11, HALL = 24, WIDTH = 45, REAR = -94
export const RADIUS = 60 * Math.sqrt(10)
export const TOWER = { x: 0, y: 37, z: -43 }
export const THRONE = { x: 0, z: -75 }
export const PAD = { x: -18, z: -13 }
export const BREAKER_RADIUS = 1.8
export const spawns = ['west', 'ridge', 'east'] as const
export type Spawn = typeof spawns[number]
export type Order = 'rally' | 'flank' | 'burner'

// Openings are timed from the start of the assault. Even the longest
// exposure leaves enough time for the last shot to land before the next.
export const VENT_PERIOD = 4
export const defences = {
  recruit: { plates:3, window:2.6, salvo:5.1, warning:1.7 },
  veteran: { plates:4, window:2.4, salvo:4.3, warning:1.5 },
  master:  { plates:5, window:2.2, salvo:3.9, warning:1.35 },
  legend:  { plates:5, window:2,   salvo:3.45, warning:1.18 },
} satisfies Record<Difficulty,object>

// Hold back the two wings until the centre has committed. Reinforcements
// travel in from the edges of the field, preserving the original 50 per side.
export function mobilised(c: Citadel, file: number, t: number) {
  if (!file || c.brokenAt>=0) return true
  const stage = 1-c.shield/c.plates
  return t>=file*51 || (stage>=file/3 && t>=file*31)
}
export const wardens = [80,84,88,92,96,97,98,99] as const
export const FOOTHOLD_RADIUS = 5
export interface Foothold {
  readonly x: -8 | 0 | 8
  readonly z: -36
  readonly side: 'west' | 'east'
  readonly reserveIds: readonly number[]
  state: 'waiting' | 'open' | 'overtime' | 'secured' | 'lost'
  remaining: number
  progress: number
  allies: number
  enemies: number
  holding: boolean
}

export function fightingFor(f: Foothold) {
  return f.state === 'open' || f.state === 'overtime'
}

export function outnumbered(f: Foothold) {
  return f.enemies > f.allies + 1
}

export function guardDetail(actors: readonly Actor[], c?: Citadel): number[] {
  const live: number[] = wardens.filter(i => actors[i].hp > 0)
  const f = c?.foothold
  if (f && (fightingFor(f) || f.state === 'lost')) {
    for (const id of f.reserveIds) if (actors[id].hp > 0) live.push(id)
  }
  return live
}

export type Weapon = 'machine' | 'flame'
export const weapons = {
  machine: { name:'Machine gun', range:72, capacity:42, interval:.098, reload:2.6 },
  flame: { name:'Flamethrower', range:11.5, capacity:28, interval:.12, reload:3.7 },
}
export interface Gun {
  kind: Weapon
  rounds: number
  reload: number
  fired: number
  pitch: number
  raised: boolean
}
export interface Tracer {
  source: number
  kind: Weapon
  start: Position
  end: Position
  at: number
  shield: boolean
}
export interface Mount {
  id: number
  x: number
  z: number
  yaw: number
  speed: number
  /** Groups of five contiguous actors, starting at id * 5. */
  landedAt: number // -1 while mounted
}
export interface Breaker {
  source: number
  called: boolean
  start: Position
  end: Position
  fired: number
  duration: number
  hit: boolean
}

export interface Citadel {
  readonly foothold: Foothold
  phase: 'tower' | 'breach' | 'hall' | 'won' | 'lost'
  spawn: Spawn
  order: Order
  mounts: Mount[]
  /** Seconds to the next target or to expiry of the current one. */
  pulse: number
  readonly plates: number
  shield: number
  /** Last damage taken by the player, in simulation seconds. */
  woundedAt: number
  weak: Position | null
  readonly guns: readonly (Gun | null)[]
  tracers: Tracer[]
  /** One aimed call per opening, independent of the riders' paired salvo. */
  called: boolean
  rockets: Breaker[]
  nextSalvo: number
  /** Time and position of the last visible shield ripple. */
  impact: (Position & { at: number }) | null
  brokenAt: number
  /** A sweep has a warning period before tracers start and cause damage. */
  burst: { start: Position; end: Position; fires: number; ends: number } | null
  burner: null | { ids: number[]; progress: number; state: 'moving' | 'arming' | 'failed' | 'fired' }
  /** Actor 100 is a noncombatant in addition to the 50 defenders. */
  resolution: null | 'captured' | 'killed' | 'fallen'
}

export function canCall(c: Citadel) {
  return c.phase === 'tower' && !!c.weak && !c.called &&
    c.rockets.filter(r => r.hit).length < c.shield
}

export function dune(x: number, z: number) {
  const blend = Math.min(1, Math.max(0, Math.hypot(Math.max(0, Math.abs(x) - 58),
    Math.max(0, z - 22, -103 - z)) / 38))
  const a = Math.sin(.052*x + .071*z + 1.2*Math.sin(.034*z))
  const b = Math.sin(.037*x - .049*z)
  return blend*blend*(3-2*blend) * (3.1 + 3.15*a + 1.82*b + .58*Math.sin(.14*x + .085*z) + 1.52*a*a)
}

export function mounted(c: Citadel, id: number) {
  const mount = id < 50 ? c.mounts[Math.floor(id / 5)] : undefined
  return mount && mount.landedAt < 0 ? mount : undefined
}
