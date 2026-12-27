import type { Actor, CombatEvent, Input } from '../shared.ts'

export type Seat = 0 | 1
export type Result = Seat | 'draw' | null
export const ROUND = 90
export const CODE = /^[A-HJ-NP-Z2-9]{8}$/

export type Frame = {
  type: 'frame'
  round: number
  tick: number
  countdown: number
  time: number
  actors: Actor[]
  events: CombatEvent[]
  result: Result
  score: number[]
}
export type Notice = Frame
  | { type: 'seat'; seat: Seat; code: string; token: string }
  | { type: 'room'; players: number; ready: boolean[]; startsLeft: number; round: number; interrupted: boolean }
  | { type: 'error'; reason: 'missing' | 'full' | 'expired' | 'left' | 'invalid' | 'busy' | 'timeout' }
  | { type: 'pong'; stamp: number }

// Only signed axes, a bearing and known buttons may cross into the simulation.
// No player id, time step, damage, target or coordinates are client-controlled.
const held = ['sprint', 'guard', 'holdCut', 'holdBurrow', 'holdEvade'] as const
export const presses = ['cut', 'thrust', 'overhead', 'kick', 'evade', 'burrow',
  'slip', 'inside', 'bind', 'sweep', 'reverse', 'collar'] as const
const buttons = [...held, ...presses]
export const pressMask = ~((1 << held.length) - 1)

export function pack(input: Input) {
  return buttons.reduce((bits, key, i) => input[key] ? bits | (1 << i) : bits, 0)
}

export function neutral(yaw: number): Input {
  return { right: 0, forward: 0, yaw, sprint: false, guard: false, cut: false, holdCut: false,
    thrust: false, overhead: false, kick: false, evade: false, burrow: false }
}

export function unpack(raw: unknown): Input | null {
  if (!Array.isArray(raw) || raw.length !== 4 || !raw.every(Number.isFinite)) return null
  const [right, forward, yaw, bits] = raw
  if (Math.abs(right) > 1 || Math.abs(forward) > 1 || Math.abs(yaw) > 4 ||
    !Number.isInteger(bits) || bits < 0 || bits >= (1 << buttons.length)) return null
  const input = { ...neutral(yaw), right, forward }
  buttons.forEach((key, i) => { input[key] = !!(bits & (1 << i)) })
  return input
}
