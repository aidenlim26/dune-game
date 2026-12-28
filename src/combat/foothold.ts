import { fightingFor, FOOTHOLD_RADIUS, outnumbered, type Foothold } from '../command.ts'
import type { Difficulty } from '../shared.ts'
import type { Fighter } from './fighter.ts'

const defence = {
  recruit: { window: 60, hold: 5, reserves: 1 },
  veteran: { window: 52, hold: 6, reserves: 2 },
  master:  { window: 46, hold: 7, reserves: 3 },
  legend:  { window: 42, hold: 8, reserves: 3 },
}

// The reserve swords already stand in the second hall rank. Never draw
// from the eight shielded wardens or the crews that success disarms.
export function foothold(level: Difficulty, roll: number): Foothold {
  const plan = Math.floor(roll * 6)
  return {
    x: ([-8, 0, 8] as const)[plan % 3], z: -36, side: plan < 3 ? 'west' : 'east',
    reserveIds: [83, 91, 95].slice(0, defence[level].reserves),
    state: 'waiting', remaining: defence[level].window, progress: 0,
    allies: 0, enemies: 0, holding: false,
  }
}

// Sample after contact so a lethal hit or the fall of a contesting guard
// counts on this very step. Ground excludes mounts, landings and the ruler.
export function fightForFoothold(f: Foothold, ground: readonly Fighter[], player: Fighter, dt: number) {
  if (f.state === 'waiting') f.state = 'open'
  if (!fightingFor(f)) return
  f.allies = f.enemies = 0
  f.holding = false
  for (const a of ground) {
    if (!a.hp || a.submerged || (a.x-f.x)**2 + (a.z-f.z)**2 > FOOTHOLD_RADIUS**2) continue
    if (a === player) f.holding = true
    else if (a.id < 50) f.allies++
    else f.enemies++
  }

  f.remaining = Math.max(0, f.remaining - dt)
  if (f.holding && !outnumbered(f)) {
    const support = 1 + .25 * Math.min(4, f.allies)
    const pressure = f.enemies ? .55 : 1
    f.progress = Math.min(1, f.progress + dt * support * pressure / defence[player.difficulty].hold)
  }
  if (f.progress >= 1 - 1e-9) {
    f.progress = 1
    f.state = 'secured'
    f.remaining = 0
    player.stamina = player.maxStamina
  } else if (f.state === 'overtime' && !f.holding) {
    f.state = 'lost'
    f.remaining = 0
  } else if (f.remaining <= 1e-9) {
    if (f.state === 'open' && f.holding) {
      f.state = 'overtime'
      f.remaining = 7
    } else {
      f.state = 'lost'
      f.remaining = 0
    }
  }
}
