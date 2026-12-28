import { fightingFor, FRONT, guardDetail, outnumbered, wardens, type Citadel, type Foothold } from '../command.ts'
import type { Match } from '../shared.ts'

export function lane(f: Foothold) {
  return f.x < 0 ? 'West aisle' : f.x > 0 ? 'East aisle' : 'Centre aisle'
}

// A commander who pushes past the optional hold still needs to see the
// nearest mandatory sword. Leave the hold marked on the map until it closes.
export function pursueHold(m: Match, c: Citadel) {
  if (!fightingFor(c.foothold) || c.resolution) return false
  if (c.phase !== 'hall') return true
  return m.player.z >= c.foothold.z - 9 && guardDetail(m.actors,c).length > 0
}

export function holdOrders(m: Match, c: Citadel) {
  const f = c.foothold
  const clock = (f.state === 'overtime' ? 'Overtime ' : '') + Math.ceil(f.remaining) + ' s'
  const pressure = f.holding && outnumbered(f)
  const mission = f.holding ? (pressure ? 'Outnumbered' : 'Hold the line') : 'Take the foothold'
  const cue = f.holding
    ? (f.allies+1) + ' Fremen  /  ' + f.enemies + ' Sardaukar  ·  ' + Math.floor(f.progress*100) + '%'
    : lane(f) + '  ·  Counterattack from the ' + f.side
  const hint = c.mounts[0].landedAt < 0 ? ['Space','Dismount before the gate'] :
    m.player.z > 8 && c.order !== 'flank' ? ['2','Send your flanks ahead'] :
    m.player.z > 8 ? ['Hold Z','Let the flanks close, then dive'] :
    m.player.z >= FRONT ? ['1','Rally the lead fighters at the ring'] :
    f.state === 'overtime' ? ['1','Stay inside the ring and fight'] :
    pressure ? ['1','Rally allies or cut down defenders'] :
    f.holding ? ['1','Hold with allies to silence the guns'] :
    ['1','Rally in the ring to silence the guns']
  return { mission: mission + '  ·  ' + clock, cue, key: hint[0], tip: hint[1] }
}

export function guardOrders(m: Match, c: Citadel) {
  const f = c.foothold
  const remaining = guardDetail(m.actors,c).length
  const secured = f.state === 'secured'
  const total = wardens.length + (secured ? 0 : f.reserveIds.length)
  const extra = !secured && f.reserveIds.some(id => m.actors[id].hp > 0)
  const status = secured ? 'Hall guns silenced' : fightingFor(f) ? 'Foothold  ·  '+Math.ceil(f.remaining)+' s' :
    extra ? 'Reserves joined the guard' : 'Blades pierce shields'
  return { remaining, progress: 1-remaining/total, cue: remaining+' left  ·  '+status }
}

export function assaultReport(c: Citadel) {
  const f = c.foothold
  if (c.brokenAt < 0) return 'Evade the sweep. Aim at yellow and press 4 for an extra shot.'
  const outcome = f.state === 'secured' ? lane(f)+' held. Hall guns silenced.' :
    f.state === 'lost' ? lane(f)+' lost.' : 'Foothold bypassed.'
  if (c.resolution === 'captured') return outcome + ' The Emperor is in custody.'
  if (c.resolution === 'killed') return outcome + ' The Emperor has fallen.'
  if (f.state === 'secured') return outcome+' Break a guard with F, then strike.'
  return 'Let your flanks close. Press 1 near the gate to rally at the ring.'
}
