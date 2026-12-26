import type { CombatEvent } from '../shared.ts'
import { STEP } from '../shared.ts'

/** The simulation only receives whole 120 Hz steps, including during impact.
 * Real time advances hit-stop, menus and camera feedback independently. */
export class BattleClock {
  private pending = 0
  private stopped = 0
  private slow = 0

  get frozen() { return this.stopped > 0 }
  get blend() { return this.pending / STEP }

  reset() {
    this.pending = this.stopped = this.slow = 0
  }

  impact(event: CombatEvent, playerId = 0) {
    // Other fighters trade blows independently of the local player's inputs.
    if (event.source !== playerId && event.target !== playerId) return
    const { type, attack } = event
    const stop = type === 'death' ? 0.072 :
      type === 'parry' ? 0.054 : type === 'block' ? 0.023 :
      type === 'break' ? 0.056 : type === 'hit' ?
        (attack === 'heavy' || attack === 'rise' ? 0.047 : 0.032) : 0
    this.stopped = Math.max(stop, this.stopped)
    if (type === 'death') this.slow = Math.max(this.slow, 0.16)
  }

  advance(dt: number, step: (seconds: number) => void) {
    if (!(dt > 0 && Number.isFinite(dt))) return 0
    let left = Math.min(dt, 0.1)
    let elapsed = 0
    while (left > 1e-9) {
      if (this.stopped > 0) {
        const slice = Math.min(this.stopped, left)
        this.stopped -= slice
        left -= slice
        continue
      }
      const rate = this.slow > 0 ? 0.45 : 1
      const slice = Math.min(left, (STEP - this.pending) / rate, this.slow || Infinity)
      this.pending += slice * rate
      this.slow = Math.max(0, this.slow - slice)
      left -= slice
      if (this.pending + 1e-10 < STEP) continue
      this.pending = 0
      step(STEP)
      elapsed += STEP
    }
    return elapsed
  }
}
