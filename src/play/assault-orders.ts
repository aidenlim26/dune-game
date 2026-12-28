import { assaultPlan } from '../combat/index.ts'
import { foothold } from '../combat/foothold.ts'
import type { Difficulty } from '../shared.ts'

// Hovering a route, adjusting difficulty or backing out must not reroll
// the plan. Only starting an assault consumes its briefing.
export class AssaultOrders {
  private seed: number
  constructor(private readonly draw = () => Math.floor(Math.random() * 0x100000000)) {
    this.seed = draw()
  }

  preview(level: Difficulty) {
    return foothold(level, assaultPlan(this.seed))
  }

  deploy(level: Difficulty) {
    const seed = this.seed
    const last = this.preview(level).x
    this.seed = this.draw()
    // Walk a full-period sequence on collisions, even with a fixed test RNG.
    while (this.preview(level).x === last) {
      this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    }
    return seed
  }
}
