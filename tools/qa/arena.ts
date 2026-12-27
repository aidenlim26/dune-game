// Run with node --import tsx tools/qa/arena.ts. Same starts, ordinary inputs, no render clock.
import { Fighter } from '../../src/combat/fighter.ts'
import { createMatch } from '../../src/combat/index.ts'
import { heading } from '../../src/combat/geometry.ts'
import { InputBuffer } from '../../src/play/input.ts'
import { STEP, hostile, type Actor, type Army } from '../../src/shared.ts'

const idle = new InputBuffer().consume(0)

function play(army: Army, seed: number, repeat: number) {
  const match = createMatch('war', 'veteran', seed, army)
  const p = match.player as Fighter
  const gap = (a: Actor) => Math.hypot(a.x - p.x, a.z - p.z)
  const aim = (a: Actor) => heading(a.x - p.x, a.z - p.z)
  for (let frame = 0; frame < 1800 && match.status === 'playing'; frame++) {
    const line = match.actors.filter(a => hostile(a) && a.hp > 0).sort((a, b) => gap(a) - gap(b))
    const target = line[0]
    const input = { ...idle, yaw: aim(target) }
    const distance = gap(target)
    const threat = line.find(a => gap(a) < 2.7 && (a.phase === 'windup' || a.phase === 'active'))
    if (repeat) {
      input.forward = Number(distance > 1.15)
      input.cut = distance < 1.85 && frame % repeat === 0
    } else if (threat && !p.riposte) {
      input.yaw = aim(threat)
      if (threat.attack === 'kick') input.evade = threat.phaseT > .5
      else input.guard = threat.phase === 'active' || threat.phaseT > .8
    } else if (p.ready || (p.phase === 'recover' && p.phaseT > .5)) {
      if (distance > 2.35) input.forward = 1
      else if (distance > 1.55) input.thrust = true
      else input.cut = true
    }
    match.step(4 * STEP, input)
  }
  return match.status
}

for (const repeat of [6, 15, 0]) {
  for (const army of ['guard', 'heavy', 'captain'] as const) {
    const runs = Array.from({ length: 12 }, (_, i) => play(army, (17419 + Math.imul(i, 2654435761)) >>> 0, repeat))
    console.log(repeat ? 30 / repeat + ' cuts/s' : 'timed', army,
      runs.filter(r => r === 'victory').length + '/12 wins,', runs.filter(r => r === 'playing').length, 'timeouts')
  }
}
