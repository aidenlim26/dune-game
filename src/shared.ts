/**
 * Shared vocabulary for simulation and presentation.
 * Metres, radians, seconds. Y up. At yaw=0 forward is -Z, right is +X.
 * Positive yaw turns left. Position is the ground point at the feet.
 */
export type Kind = 'rider' | 'guard' | 'heavy' | 'captain'
export type Attack = 'cut' | 'backcut' | 'sweep' | 'reverse' | 'collar' | 'thrust' | 'overhead' | 'heavy' | 'kick' | 'rise'
export type Action = 'idle' | 'guard' | 'attack' | 'slip' | 'roll' | 'burrow' | 'stagger' | 'dead'
export type Phase = 'none' | 'windup' | 'active' | 'recover'
export const difficulties = ['recruit', 'veteran', 'master', 'legend'] as const
export type Difficulty = typeof difficulties[number]
export type Mode = 'citadel' | 'harvest' | 'raid' | 'battle' | 'duel' | 'gauntlet' | 'rush' | 'war' | 'objective' | 'training' | 'trial'
export type Army = Exclude<Kind, 'rider'>
export type Rank = 0 | 1 | 2
export interface Actor {
  /** Battle-specific equipment and fighting style. A missing rank is a solo or squad fighter. */
  rank?: Rank
  /** Weight of characteristic advance posture and its transition from raised to level. */
  drill?: number
  level?: number
  id: number
  kind: Kind
  /** Other human rider in a private duel, from this viewer’s perspective. */
  rival?: boolean
  x: number
  z: number
  vx: number
  vz: number
  yaw: number
  hp: number
  maxHp: number
  stamina: number
  maxStamina: number
  action: Action
  /** Seconds since action began; for dead, increases for at least 2s. */
  elapsed: number
  /** Normalized action progress [0,1], 0 in idle. */
  progress: number
  attack: Attack | null
  phase: Phase
  /** Normalized progress through windup / active / recovery [0,1]. */
  phaseT: number
  /** Metres the wrist can gather to cut inside a close opponent. */
  drawIn?: number
  inside?: boolean
  binding?: boolean
  /** World direction of movement during roll / burrow. */
  moveYaw: number
  /** World direction of the incoming impulse (away from attacker). */
  hitYaw: number
  /** Time in simulation seconds since last impact, including block. */
  hitAge: number
  /** Hit reaction scale, 0–1. Short deflection even on successful blocks. */
  hitPower: number
  /** Technique producing the most recent wound, guard reaction or recoil. */
  hitAttack?: Attack
  /** Ground velocity at the lethal contact, before knockback is integrated. */
  fallMotion?: { vx: number; vz: number; attack: Attack }
  sprinting: boolean
  /** Remaining seconds until ready. */
  sandCooldown: number
  sand?: { phase: 'dive' }
    | { phase: 'travel'; remaining: number }
    | { phase: 'surface'; exit: 'quiet' | 'rise' | 'roll' }
  /** Interrupted release pose, retained through the deflection and rebound. */
  bladeClash?: { attack: Attack; phaseT: number; bound?: boolean }
  highGuard?: boolean
  /** Anticipated blade crossing in defender-local metres for the blocking pose. */
  guardIntercept?: { x: number; y: number; z: number; attack: Attack; timeToImpact: number }
  /** Remaining seconds for a quick retaliation. */
  riposte: number
}
export interface Input {
  /** +/-1 right and forward respectively. Sim normalizes diagonals. */
  right: number
  forward: number
  /** Camera bearing before free look and visual recoil. */
  yaw: number
  sprint: boolean
  guard: boolean
  /** Edge and held state, so clicks between frames still fire. */
  cut: boolean
  holdCut: boolean
  /** Deliberate, single-press alternate knife techniques. */
  inside?: boolean
  slip?: boolean
  bind?: boolean
  sweep?: boolean
  reverse?: boolean
  collar?: boolean
  thrust: boolean
  overhead: boolean
  kick: boolean
  evade: boolean
  burrow: boolean
  holdBurrow?: boolean
  holdEvade?: boolean
  order?: import('./command.ts').Order
  signal?: boolean
  sight?: { x: number; y: number; z: number; yaw: number; pitch: number }
}
export type EventType = 'vent' | 'jet' | 'machine' | 'flame' | 'plate' | 'launch' | 'rupture' | 'shell' | 'feed' | 'sabotage' | 'miss' | 'windup' | 'swing' | 'hit' | 'parry' | 'block' | 'break' | 'death'
  | 'roll' | 'burrow' | 'emerge' | 'wave' | 'victory' | 'defeat' | 'draw' | 'exhausted'
export interface CombatEvent {
  type: EventType
  /** Attacker or actor responsible. Target is victim, even on a parry. */
  source: number
  target?: number
  attack?: Attack
  x: number
  z: number
  yaw: number
  /** Height of blade contact in metres. Other events may use a ground point. */
  y?: number
  damage?: number
  riposte?: boolean
  opening?: boolean
  glancing?: boolean
  bind?: boolean
  inside?: boolean
  clash?: boolean
}
export interface Objective {
  army: Army
  eliminationOnly: boolean
  zone: { name: string, x: number, z: number, radius: number, hold: number }
  phase: 1 | 2
  progress: number
  remaining: number
  reason: string
  instruction: string
  squad: number[]
  escort?: number
}
export interface Lesson {
  stage: 1 | 2 | 3
  passed: number
  attempt: number
  feedback: string
}
export interface Support {
  ally: number
  enemy: number
  until: number
}
// Gradient of the land train's path in the horizontal plane (dz / dx).
export const CONVOY_SLOPE = .24
type RaidPoint = Pick<Actor, 'x' | 'z'>
export type Raid = {
  convoy: RaidPoint
  riders: RaidPoint
  relay: RaidPoint
} & (
  | { phase: 'ambush' | 'choice', choice: null }
  | { phase: 'reinforcements' | 'captain', choice: 'riders' | 'relay' }
)
export type Pylon = 'barracks' | 'guns'
export type Position = { x: number; y: number; z: number }
export interface Harvest {
  phase: 'ride' | 'breach' | 'engine' | 'escape'
  disabled: Pylon | null
  feeds: number[]
  openedBy: null | 'captain' | 'feeds'
  brokenAt: number
  landedAt: number
  reload: number
  rocket: { start: Position; end: Position; fired: number; duration: number; hit: Pylon | null } | null
  strike: { x: number; z: number; at: number } | null
  remaining: number
}
export interface Match {
  readonly online?: import('./online/match.ts').DuelInfo
  readonly citadel?: import('./command.ts').Citadel
  readonly harvest?: Harvest
  readonly raid?: Raid
  readonly support?: Support
  callSupport?(enemy: number): 'sent' | 'invalid' | 'unavailable' | 'recovering'
  readonly lesson?: Lesson
  readonly objective?: Objective
  player: Actor
  /** Includes player and any visible fallen. */
  actors: Actor[]
  time: number
  /** One-based wave number. */
  wave: number
  waves: number
  status: 'playing' | 'victory' | 'defeat' | 'draw'
  kills: number
  /** Simulation time in current wave, negative during intermission if any. */
  waveTime: number
  /** Events are valid for one step and consumed immediately after it. */
  events: CombatEvent[]
  step(dt: number, input: Input): void
}
export const STEP = 1 / 120
export const RADIUS = 15
export const SAND_COOLDOWN = 8
export const SAND_TRAVEL_TIME = 1.6

/** Every playable formation has one local rider, id 0. The other riders
 * fight alongside the player unless explicitly marked as the rival. Armor, position and array order don't decide sides. */
export function trialPhase({ hp, maxHp }: Pick<Actor, 'hp' | 'maxHp'>) {
  return hp * 3 > maxHp * 2 ? 1 : hp * 3 > maxHp ? 2 : 3
}

export const companion = (a: Pick<Actor, 'id' | 'kind' | 'rival'>) => !hostile(a) && a.id !== 0
export const hostile = (a: Pick<Actor, 'kind' | 'rival'>) => a.kind !== 'rider' || a.rival === true
export const opposed = (a: Pick<Actor, 'kind' | 'rival'>, b: Pick<Actor, 'kind' | 'rival'>) => hostile(a) !== hostile(b)
