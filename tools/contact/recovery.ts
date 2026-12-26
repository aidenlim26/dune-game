/**
 * node --import tsx tools/contact/recovery.ts [--json]
 * Heavy versus a turning rider as the high cut comes back to stance.
 * Reproduce the crossing from gauntlet seed 28 without relying on AI order.
 */
import { pathToFileURL } from 'node:url'
import { resolve, separate } from '../../src/combat/contact.ts'
import { Fighter } from '../../src/combat/fighter.ts'
import { createFighter } from '../../src/fighters/index.ts'
import { STEP, type CombatEvent } from '../../src/shared.ts'
import { measureEvent, measureGap } from './mesh.ts'

export interface Crossing {
  range: number
  /** Radians the rider faces away from the incoming attacker. */
  facing: number
  /** Progress through recovery at the reference frame. */
  recovery: number
  moving: boolean
}

function trial(c: Crossing, live: boolean) {
  const hits: CombatEvent[] = []
  function emit(event: CombatEvent) {
    if (event.type === 'hit') hits.push(event)
  }
  const source = new Fighter(1, 'captain', 0, 0, 0, 'recruit', emit)
  const target = new Fighter(0, 'rider', 0, 0, 0, 'recruit', emit)
  const actors = [source, target]
  const views = [createFighter(source.kind), createFighter(target.kind)]
  const vx = c.moving ? 1.87 : 0, vz = c.moving ? 1.30 : 0

  // Fixed reference frame 100 ms ahead, at 850 ms into the captain's
  // attack. Translate each root once, accounting for its remaining lunge.
  // The rider's earlier strike is spent and cannot interrupt the captain.
  const bearing = -0.124
  source.strike('heavy')
  source.begin(0.75, false, true)
  source.integrate(0.75)
  source.z -= source.forecast(0.1).z
  target.strike('collar')
  target.contacted.add(source.id)
  const elapsed = 0.342 + c.recovery * 0.285 - 0.1
  target.begin(elapsed, false, true)
  target.velocity(vx, vz)
  target.integrate(elapsed)
  const expected = target.forecast(0.1)
  target.x += -Math.sin(bearing) * c.range - expected.x
  target.z += -Math.cos(bearing) * c.range - expected.z

  let minimum = Infinity
  try {
    for (let frame = -11; frame <= 16; ++frame) {
      target.yaw = Math.PI + bearing + c.facing + (c.moving ? Math.min(0.095, 18 * frame * STEP) : 0)
      for (const a of actors) {
        a.begin(STEP, false, true)
        if (a === target) a.velocity(vx, vz)
        a.integrate(STEP)
      }
      separate(actors)
      for (const a of actors) a.measure(STEP)
      if (live) resolve(actors, emit)
      for (const [i, a] of actors.entries()) {
        const view = views[i]
        view.root.position.set(a.x, 0, a.z)
        view.root.rotation.y = a.yaw
        view.update(a, STEP, 0.85 + frame * STEP)
        view.root.updateMatrixWorld(true)
      }
      if (source.phase !== 'active') continue
      const gap = measureGap(views[0], views[1]).body
      minimum = Math.min(minimum, gap)
      if (hits.length) {
        const error = measureEvent(views[0], views[1], hits[0])
        return { minimum, hit: { frame, gap, origin: error.source, damage: hits[0].damage } }
      }
    }
    return { minimum, hit: null }
  } finally {
    for (const view of views) view.dispose()
  }
}

export function probeRecovery(c: Crossing) {
  const live = trial(c, true)
  // Re-run without the reaction to measure the whole unopposed arc.
  const ghost = live.hit ? trial(c, false) : live
  return { ...c, hit: live.hit, minimum: ghost.minimum }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const wardrobe = [createFighter('rider'), createFighter('captain')]
  const cases = []
  try {
    for (const facing of [-1.5, -1, -0.5, 0, 0.5, 0.997, 1.5]) {
      for (const range of [1.15, 1.25, 1.3, 1.35, 1.4, 1.45, 1.538, 1.62, 1.72]) {
        for (const recovery of [0.06, 0.298, 0.57, 0.83]) {
          for (const moving of [false, true]) cases.push(probeRecovery({ facing, range, recovery, moving }))
        }
      }
    }
  } finally {
    for (const view of wardrobe) view.dispose()
  }
  const gaps = cases.flatMap(c => c.hit ? [c.hit.gap * 100] : []).sort((a, b) => a - b)
  console.log(process.argv.includes('--json') ? JSON.stringify(cases) : {
    cases: cases.length,
    hits: gaps.length,
    noOverlap: cases.filter(c => c.hit && c.minimum > 0.021).length,
    missedOverlap: cases.filter(c => !c.hit && c.minimum <= 0.021).length,
    p95GapCm: gaps[Math.floor(0.95 * gaps.length)],
    maxGapCm: gaps.at(-1),
  })
}
