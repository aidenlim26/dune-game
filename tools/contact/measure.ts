/**
 * Run with node --import tsx tools/contact/measure.ts [--full] [--json]
 * [--summary] [--positions] [--moves=cut,reverse].
 * Compare the collision event to the actual third-person meshes at 120 Hz.
 * A twin without reactions lets us time the first visible touch even when
 * an earlier simulation event has already deflected the attacking arm.
 * Distances in the report are centimetres. Positive lateMs means the
 * unopposed mesh reached the defender after the game emitted its event.
 * --positions adds the event, nearest target sample, blade root and tip in
 * defender space. --summary groups actual contacts by attack and defence.
 */
import { pathToFileURL } from 'node:url'
import { Vector3 } from 'three'
import type { Attack, CombatEvent, Kind } from '../../src/shared.ts'
import { STEP } from '../../src/shared.ts'
import { Fighter } from '../../src/combat/fighter.ts'
import { resolve, separate } from '../../src/combat/contact.ts'
import { previewGuards } from '../../src/combat/intercept.ts'
import { heading, signedAngle } from '../../src/combat/geometry.ts'
import { MOVES, bladeReach, bladeYaw, targetProfile } from '../../src/combat/moves.ts'
import { createFighter, type FighterView } from '../../src/fighters/index.ts'
import { measureEvent, measureGap } from './mesh.ts'

type Defense = 'open' | 'guard' | 'parry'
type Case = { attacker: Kind, defender: Kind, move: Attack, defense: Defense, range: number, angle: number }
const threshold = 0.021
const rounded = (x: number, multiplier = 1) => Math.round(x * multiplier * 10) / 10

function pose(a: Fighter, view: FighterView, time: number) {
  view.root.position.set(a.x, 0, a.z)
  view.root.rotation.y = a.yaw
  view.update(a, STEP, time)
  view.root.updateMatrixWorld(true)
}

function pair(c: Case) {
  const events: CombatEvent[] = []
  const emit = (e: CombatEvent) => events.push(e)
  const source = new Fighter(0, c.attacker, 0, 0, 0, 'veteran', emit)
  const target = new Fighter(1, c.defender, -Math.sin(c.angle) * c.range, -Math.cos(c.angle) * c.range,
    c.angle + Math.PI, 'veteran', emit)
  const actors = [source, target]
  const actor = createFighter(c.attacker)
  const victim = createFighter(c.defender)
  if (c.defense === 'guard') target.guard(true, false)
  function advance(frame: number, live: boolean) {
    events.length = 0
    if (frame === 0) source.strike(c.move)
    for (const a of actors) {
      a.begin(STEP, false, true)
      a.integrate(STEP)
    }
    if (c.defense === 'parry' && source.phase === 'windup' && source.phaseT >= 0.82) target.guard(true)
    separate(actors)
    for (const a of actors) a.measure(STEP)
    if (live) resolve(actors, emit)
    else previewGuards(actors)
    pose(source, actor, frame * STEP)
    pose(target, victim, frame * STEP)
    return events.find(e => e.target === target.id)
  }
  return { source, actor, target, victim, advance, dispose() { actor.dispose(); victim.dispose() } }
}

export function probe(c: Case, positions = false) {
  const real = pair(c)
  const ghost = pair(c)
  let eventFrame = -1
  let visualFrame = -1
  let firstX = 0, lastX = 0
  let minimum = Infinity, liveGap = Infinity, rendered = Infinity, body = Infinity, blade = Infinity
  let origin = Infinity, surface = Infinity
  let locations: number[][] | undefined
  let part = '', event = 'miss', radiusError = 0, angleError = 0, phaseT = 0
  try {
    for (let frame = -24; frame <= 150; ++frame) {
      const hit = real.advance(frame, true)
      ghost.advance(frame, false)
      const a = ghost.source
      if (a.phase === 'recover' && eventFrame < 0) break
      if (eventFrame >= 0 && frame - eventFrame > 14 && a.phase !== 'active') break
      if (a.phase === 'active') {
        const tip = new Vector3().setFromMatrixPosition(ghost.actor.bladeTip.matrixWorld)
        tip.sub(ghost.actor.root.position)
        if (firstX === 0) firstX = tip.x
        lastX = tip.x
        const gap = measureGap(ghost.actor, ghost.victim)
        const distance = c.defense === 'open' ? gap.body : gap.blade
        minimum = Math.min(minimum, distance)
        if (distance <= threshold && visualFrame < 0) visualFrame = frame
        if (hit) {
          eventFrame = frame
          event = hit.type
          phaseT = a.phaseT
          body = gap.body
          blade = gap.blade
          const error = measureEvent(real.actor, real.victim, hit)
          origin = error.source
          surface = error.target
          if (positions && c.defense === 'open') {
            const sample = new Vector3()
            measureGap(real.actor, real.victim, sample)
            const world = new Vector3(hit.x, hit.y, hit.z)
            const local = real.victim.root.matrixWorld.clone().invert()
            const base = new Vector3().setFromMatrixPosition(real.actor.bladeBase.matrixWorld)
            const end = new Vector3().setFromMatrixPosition(real.actor.bladeTip.matrixWorld)
            locations = [world, sample, base, end].map(p =>
              p.applyMatrix4(local).toArray().map(v => rounded(v, 100)))
          }
          part = gap.part
          const y = heading(tip.x, tip.z)
          const expected = bladeYaw(MOVES[c.move], a.phaseT)
          angleError = signedAngle(y - expected) * 180 / Math.PI
          radiusError = Math.hypot(tip.x, tip.z) - bladeReach(c.move, a.phaseT)
        }
      }
      if (eventFrame >= 0 && frame - eventFrame <= 14) {
        const gap = measureGap(real.actor, real.victim)
        const distance = c.defense === 'open' ? gap.body : gap.blade
        if (eventFrame === frame) rendered = distance
        liveGap = Math.min(liveGap, distance)
      }
    }
  } finally {
    real.dispose()
    ghost.dispose()
  }
  const sweep = MOVES[c.move].sweep
  const hit = eventFrame >= 0
  return {
    from: c.attacker, to: c.defender, move: c.move, mode: c.defense, event, range: rounded(c.range, 100),
    angle: rounded(c.angle * 180 / Math.PI),
    phase: hit ? rounded(phaseT, 100) : null, sign: sweep ? Math.sign(firstX - lastX) === Math.sign(sweep) : null,
    tipDeg: hit ? rounded(angleError) : null, reachCm: hit ? rounded(radiusError, 100) : null,
    bodyCm: hit ? rounded(body, 100) : null, steelCm: hit ? rounded(blade, 100) : null,
    part, minCm: rounded(minimum, 100), lateMs: hit && visualFrame >= 0 ? rounded((visualFrame - eventFrame) * STEP, 1000) : null,
    renderedCm: hit ? rounded(rendered, 100) : null, afterCm: hit ? rounded(liveGap, 100) : null,
    originCm: hit ? rounded(origin, 100) : null, surfaceCm: hit ? rounded(surface, 100) : null,
    locations,
  }
}

const kinds: Kind[] = ['rider', 'guard', 'heavy', 'captain']
const moves: Attack[] = ['cut', 'backcut', 'sweep', 'reverse', 'collar', 'heavy', 'thrust', 'overhead', 'rise']

function summary(results: ReturnType<typeof probe>[]) {
  const groups = []
  for (const attack of ['all', ...moves]) {
    for (const defended of [false, true]) {
      const trials = results.filter(r => (r.mode !== 'open') === defended && (attack === 'all' || r.move === attack))
      if (!trials.length) continue
      const hits = trials.filter(r => r.event !== 'miss')
      const gaps = hits.map(r => r.renderedCm!).sort((a, b) => a - b)
      const timing = hits.filter(r => r.lateMs !== null).map(r => Math.abs(r.lateMs!)).sort((a, b) => a - b)
      groups.push({
        attack, defended, cases: trials.length, contacts: hits.length,
        wrongDirection: trials.filter(r => r.sign === false).length,
        medianGapCm: gaps[Math.floor(gaps.length / 2)] ?? null,
        p95GapCm: gaps[Math.floor(gaps.length * 0.95)] ?? null,
        maxGapCm: gaps.at(-1) ?? null,
        maxOriginCm: hits.length ? Math.max(...hits.map(r => r.originCm!)) : null,
        p95TimingMs: timing[Math.floor(timing.length * 0.95)] ?? null,
        noOverlap: hits.length - timing.length,
      })
    }
  }
  return groups
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const full = process.argv.includes('--full')
  const positions = process.argv.includes('--positions')
  const selected = process.argv.find(x => x.startsWith('--moves='))?.slice(8).split(',')
  if (selected?.some(x => !moves.includes(x as Attack))) throw Error('Unknown move. Use ' + moves.join(', '))
  const results: ReturnType<typeof probe>[] = []
  // Keep the wardrobe geometry alive between trials. Each trial gets fresh
  // bone transforms, animation history, stamina and hit records.
  const wardrobe = kinds.map(kind => createFighter(kind))
  try {
    for (const attacker of full ? kinds : kinds.slice(0, 2)) {
      const defender = attacker === 'rider' ? 'guard' : 'rider'
      for (const move of moves) {
        if (selected && !selected.includes(move)) continue
        if (move === 'rise' && attacker !== 'rider') continue
        const data = MOVES[move]
        const limit = data.reach + data.lunge + targetProfile(move).depth
        const normal = move === 'reverse' ? 1.30 : 1.70
        const ranges = full ? [1.1, 1.45, normal, limit - 0.035, limit + 0.051] : [normal]
        for (const range of ranges) {
          const angles = full && data.sweep && range === 1.45 ? [-0.45, 0, 0.45] : [0]
          for (const angle of angles) {
            for (const defense of ['open', 'guard', 'parry'] as const) {
              if (move === 'rise' && defense !== 'open') continue
              results.push(probe({ attacker, defender, move, defense, range, angle }, positions))
            }
          }
        }
      }
    }
  } finally {
    for (const rig of wardrobe) rig.dispose()
  }
  const report = process.argv.includes('--summary') ? summary(results) : results
  if (process.argv.includes('--json')) console.log(JSON.stringify(report))
  else console.table(report)
}
