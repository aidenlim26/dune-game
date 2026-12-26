import type { Actor } from '../shared.ts'

/** Listener at the rider's head. Positive camera yaw turns left, towards -X. */
export function locate(dx: number, dz: number, yaw: number) {
  const d = Math.hypot(dx, dz)
  if (d < 0.001) return { pan: 0, gain: 1, cutoff: 16000 }
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  const rear = Math.max(0, (s * dx + c * dz) / d)
  const beyondReach = Math.max(d - 1.65, 0)
  return {
    pan: 0.86 * (c * dx - s * dz) / d,
    gain: (1 - 0.08 * rear) / (1 + 0.28 * beyondReach),
    // Keep a rear warning present but shade the highs to disambiguate front and back.
    cutoff: Math.max(1700, (16000 - 9950 * rear) / (1 + 0.155 * beyondReach)),
  }
}

function ease(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

type Motion = Pick<Actor, 'vx' | 'vz' | 'sprinting' | 'action' | 'phase'>

/** Same half-cycle crossings as fighters/kinematics Locomotion. Audio only receives Actor. */
export class Footfalls {
  private speed = 0
  private run = 0
  private phase = 0
  guarding = false
  charged = false

  advance(a: Motion, dt: number) {
    const walking = a.action === 'idle' || a.action === 'guard' ||
      (a.action === 'attack' && a.phase !== 'active')
    const speed = Math.hypot(a.vx, a.vz)
    const goal = walking ? Math.min(a.sprinting ? 8.5 : 4.6, speed) : 0
    const blend = 1 - Math.exp(-15 * dt)
    this.speed += (goal - this.speed) * blend
    this.run += ((a.sprinting ? ease(2, 6.3, speed) : 0) - this.run) * blend
    const span = 0.56 + 0.234 * ease(0, 4, this.speed) + 0.176 * this.run
    const duty = 0.55 - 0.207 * ease(1, 4.3, this.speed) - 0.088 * this.run
    const old = Math.floor(this.phase)
    this.phase = (this.phase + 2 * dt * this.speed * duty / span) % 2
    if (goal < 0.46 || old === Math.floor(this.phase)) return 0
    return this.phase < 1 ? 1 : -1
  }
}
