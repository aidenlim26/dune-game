import { STEP, type Input } from '../shared.ts'

/** Preserve held controls but consume each button press only once. */
export function substeps(dt: number, input: Input, tick: (step: number, controls: Input) => void) {
  if (!Number.isFinite(dt) || dt <= 0) return
  const duration = Math.min(dt, .25)
  const count = Math.ceil(duration / STEP)
  const step = duration / count
  tick(step, input)
  if (count === 1) return
  const held = { ...input, order: undefined, signal: undefined, cut: false, thrust: false, overhead: false, kick: false,
    slip: false, inside: false, bind: false, sweep: false, reverse: false, collar: false, evade: false, burrow: false }
  for (let i = 1; i < count; ++i) tick(step, held)
}
