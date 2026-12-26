import { Fighter } from '../../src/combat/fighter.ts'
import { MOVES, ROLE, bladeReach, bladeYaw } from '../../src/combat/moves.ts'
import { STEP } from '../../src/shared.ts'
import type { Actor, Attack, Kind } from '../../src/shared.ts'

export const kinds: Kind[] = ['rider', 'guard', 'heavy', 'captain']
export const directions = { forward: 0, right: -Math.PI / 2, back: Math.PI, left: Math.PI / 2 }
export type Direction = keyof typeof directions

export const titles = {
  cut: 'Cut', backcut: 'Backcut', thrust: 'Thrust', overhead: 'Overhead',
  sweep: 'Sweep', reverse: 'Reverse', collar: 'Collar',
  heavy: 'Heavy cut', kick: 'Kick', rise: 'Rise',
  idle: 'Idle', walk: 'Walk', sprint: 'Sprint', guard: 'Guard',
  slip: 'Quickstep', roll: 'Roll', burrow: 'Burrow', block: 'Block', stagger: 'Stagger', dead: 'Knockdown',
  chain: 'Cut → Backcut → Overhead', counter: 'Parry → Thrust',
  flurry: 'Sweep → Reverse → Collar', charge: 'Sweep → Heavy → Sweep',
  dodge: 'Roll → Cut', emerge: 'Burrow → Rise', collapse: 'Stagger → Knockdown',
} satisfies Record<Attack | Exclude<Actor['action'], 'attack'>, string> & Record<string, string>
export type Clip = keyof typeof titles

export const commands: Partial<Record<Clip, string>> = {
  sweep: 'Shift + left click', reverse: 'R', collar: 'E', heavy: 'Hold left click',
}

export const groups: Record<string, Clip[]> = {
  Strikes: ['cut', 'backcut', 'sweep', 'reverse', 'collar', 'thrust', 'overhead', 'heavy', 'kick', 'rise'],
  Movement: ['idle', 'walk', 'sprint', 'slip', 'roll', 'burrow'],
  Defense: ['guard', 'block', 'stagger', 'dead'],
  Sequences: ['chain', 'flurry', 'charge', 'counter', 'dodge', 'emerge', 'collapse'],
}

export function directionLabel(clip: Clip) {
  if (['block', 'stagger', 'dead', 'collapse', 'counter'].includes(clip)) return 'Impact from'
  if (['slip', 'roll', 'burrow', 'walk', 'sprint', 'dodge', 'emerge'].includes(clip)) return 'Move toward'
  return ''
}

export interface Span {
  start: number
  end: number // exclusive
  label: string
  phase: Actor['phase']
}

export interface Take {
  id: Clip
  frames: Actor[]
  spans: Span[]
  contacts: number[]
  rays: Array<ReturnType<typeof combatRay>>
  focus: number
  underground: boolean
}

// Coordinates relative to the actor. These are the same reach and yaw used
// for contact resolution. The ray alone makes no prediction about a victim.
function combatRay(a: Actor) {
  if (a.phase !== 'active' || !a.attack) return
  const move = MOVES[a.attack]
  const offset = bladeYaw(move, a.phaseT)
  const angle = a.yaw + offset
  const reach = bladeReach(a.attack, a.phaseT)
  return {
    reach, angle, x: -Math.sin(angle) * reach, z: -Math.cos(angle) * reach,
    // Closest to straight ahead on a sweep, furthest out on a direct attack.
    alignment: move.sweep ? Math.abs(offset) : -reach,
  }
}

function annotate(id: Clip, frames: Actor[]): Take {
  const rays = frames.map(combatRay)
  const spans: Span[] = []
  const contacts: number[] = []
  for (const [i, actor] of frames.entries()) {
    const { phase, attack, action } = actor
    const move = attack ?? (action === 'idle' || action === 'attack' ? id : action)
    const label = action === 'guard' && actor.hitAge < 1
      ? (id === 'counter' ? 'Parry' : 'Block') : titles[move]
    const last = spans.at(-1)
    const continued = last && last.label === label && last.phase === phase
    if (continued) last.end++
    else spans.push({ start: i, end: i + 1, label, phase })
    const ray = rays[i]
    if (!ray) continue
    const previous = contacts.at(-1)
    if (previous === undefined || !continued) contacts.push(i)
    else if (ray.alignment < rays[previous]!.alignment) contacts[contacts.length - 1] = i
  }
  const key = id === 'block' ? 0.32 : id === 'burrow' ? 0.12 : id === 'dead' ? 0.24 : 0.48
  const underground = id === 'burrow' || id === 'emerge' || id === 'rise'
  const focus = contacts[0] ?? Math.round((frames.length - 1) * key)
  return { id, frames, spans, contacts, rays, focus, underground }
}

/** One window per release, with exclusive ends. A rider's held cut can change
 * names mid-windup. Keep that preparation with the resulting heavy strike. */
export function strikes(take: Take) {
  const { frames } = take
  return take.contacts.map(contact => {
    let active = contact, recover = contact + 1
    while (frames[active - 1]?.phase === 'active') active--
    while (frames[recover]?.phase === 'active') recover++
    let start = active, end = recover
    while (frames[start - 1]?.phase === 'windup') start--
    while (frames[end]?.phase === 'recover') end++
    const attack = frames[contact].attack!
    let charge: number | undefined
    if (attack === 'heavy' && frames[start].attack !== attack) {
      charge = start
      while (frames[charge].attack !== attack) charge++
    }
    return { attack, start, charge, active, contact, recover, end }
  })
}

/** Absolute frames take precedence over one-based impact numbers in links. */
export function reviewFrame(take: Take, query: URLSearchParams) {
  const frame = Number(query.get('frame') ?? NaN)
  if (Number.isFinite(frame)) return frame
  return take.contacts[Number(query.get('impact')) - 1]
}

/** Keep a paused comparison on the same phase even when tell lengths differ. */
export function matchFrame(from: Take, index: number, to: Take) {
  if (from.id !== to.id) return to.focus
  const cue = from.contacts.indexOf(index)
  if (cue >= 0) return to.contacts[cue] ?? to.focus
  const strike = strikes(from).findIndex(s => index >= s.start && index < s.end)
  if (strike >= 0) {
    const target = strikes(to)[strike]
    if (!target) return to.focus
    const { phase, phaseT } = from.frames[index]
    let best = target.contact, distance = Infinity
    for (let i = target.start; i < target.end; i++) {
      const frame = to.frames[i]
      const delta = Math.abs(frame.phaseT - phaseT)
      if (frame.phase === phase && delta < distance) {
        best = i
        distance = delta
      }
    }
    return best
  }
  const old = from.spans.find(s => index >= s.start && index < s.end)
  if (!old) return to.focus
  const next = to.spans.find(s => s.phase === old.phase && s.label === old.label)
  if (!next) return to.focus
  const t = (index - old.start) / Math.max(1, old.end - old.start - 1)
  return next.start + Math.round(t * (next.end - next.start - 1))
}

/** Drive a private combat actor, with no match, AI, collisions or event queue.
 * Sample after movement, in the same order as the fixed-step simulation. */
export function record(kind: Kind, id: Clip, direction: Direction = 'forward'): Take {
  const f = new Fighter(kind === 'rider' ? 0 : 1, kind, 0, 0, 0, 'veteran', () => {})
  const frames: Actor[] = []
  const yaw = directions[direction]
  const hit = yaw + Math.PI
  let holdCut = false

  function tick() {
    if (frames.length > 8 / STEP) throw new Error('Unbounded motion: ' + id)
    if (id === 'walk' || id === 'sprint') {
      f.sprinting = id === 'sprint'
      const speed = f.sprinting ? 7.15 : ROLE[kind].speed
      f.velocity(-Math.sin(yaw) * speed, -Math.cos(yaw) * speed)
    }
    f.integrate(STEP)
    f.measure(STEP)
    frames.push({ ...f })
    f.begin(STEP, holdCut, true)
  }
  function hold(seconds: number) {
    for (let i = 0; i < Math.round(seconds / STEP); i++) tick()
  }
  function finish(chain = false) {
    while (!f.ready) {
      if (chain && f.phase === 'recover' && f.phaseT >= 0.46) break
      tick()
    }
  }
  function sequence(...requests: Attack[]) {
    for (const [i, request] of requests.entries()) {
      holdCut = request === 'heavy' && kind === 'rider'
      if (holdCut) f.strike('cut', { holdCut })
      else f.strike(request)
      finish(i < requests.length - 1)
    }
  }
  function fall() {
    f.impulse(hit, 7.76, 1)
    f.die()
    hold(2.1)
  }

  switch (id) {
    case 'idle': case 'walk': case 'sprint':
      hold(1.8)
      break
    case 'guard':
      f.guard(true)
      hold(1.2)
      break
    case 'block': case 'counter':
      f.guard(true)
      hold(id === 'block' ? 0.23 : 0.1)
      if (id === 'block') {
        f.impulse(hit, 2, 0.31)
        f.riposte = 0.35
        hold(0.72)
      } else {
        f.impulse(hit, 0.45, 0.12)
        f.riposte = 0.58
        hold(0.17)
        f.strike('thrust')
        finish()
      }
      break
    case 'slip':
      f.slip(yaw)
      finish()
      break
    case 'roll': case 'dodge':
      f.roll(yaw)
      finish()
      if (id === 'dodge') {
        f.strike('cut')
        finish()
      }
      break
    case 'burrow': case 'emerge':
      f.burrow(yaw, 5.6)
      while (f.action === 'burrow') tick()
      if (id === 'emerge') finish()
      break
    case 'stagger': case 'collapse':
      f.impulse(hit, 5.35, 1)
      f.stagger(0.37)
      if (id === 'collapse') {
        hold(0.27)
        fall()
      } else finish()
      break
    case 'dead':
      fall()
      break
    case 'heavy':
      sequence('heavy')
      break
    case 'chain':
      sequence('cut', 'cut', 'overhead') // Combat reverses a chained cut.
      break
    case 'flurry':
      sequence('sweep', 'reverse', 'collar')
      break
    case 'charge':
      sequence('sweep', 'heavy', 'sweep')
      break
    default:
      f.strike(id)
      finish()
  }
  return annotate(id, frames)
}
