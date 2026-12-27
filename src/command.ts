import type { Harvest, Position } from './shared.ts'

// Shared metres in world space. The great doorway faces south (+Z).
export const FRONT = -20, BACK = -84, GATE = 11, HALL = 24, WIDTH = 45, REAR = -94
export const RADIUS = 60 * Math.sqrt(10)
export const TOWER = { x: 0, y: 37, z: -43 }
export const THRONE = { x: 0, z: -75 }
export const PAD = { x: -18, z: -13 }
export const BREAKER_RADIUS = 3.6
export const REARM = 1.55
export const spawns = ['west', 'ridge', 'east'] as const
export type Spawn = typeof spawns[number]
export type Order = 'rally' | 'flank' | 'burner'

export interface Mount {
  id: number
  x: number
  z: number
  yaw: number
  speed: number
  /** Groups of five contiguous actors, starting at id * 5. */
  landedAt: number // -1 while mounted
}
export interface Citadel {
  phase: 'tower' | 'breach' | 'hall' | 'won' | 'lost'
  spawn: Spawn
  order: Order
  mounts: Mount[]
  /** Seconds to the next target or to expiry of the current one. */
  pulse: number
  weak: Position | null
  launcher?: boolean
  reload: number
  rocket: Harvest['rocket']
  /** Time and position of the last visible shield ripple. */
  impact: (Position & { at: number }) | null
  brokenAt: number
  /** A sweep has a warning period before tracers start and cause damage. */
  burst: { start: Position; end: Position; fires: number; ends: number } | null
  burner: null | { ids: number[]; progress: number; state: 'moving' | 'arming' | 'failed' | 'fired' }
  /** Actor 100 is a noncombatant in addition to the 50 defenders. */
  resolution: null | 'captured' | 'killed' | 'fallen'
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
