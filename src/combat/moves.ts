import type { Attack, Difficulty, Kind } from '../shared.ts'
import { arcTouches, clamp, smooth } from './geometry.ts'

export const ROLL_TIME = 0.54
export const BURROW_TIME = 0.64
export const ROLL_COST = 18
export const BURROW_COST = 18
export const CHARGE_TIME = 0.145
export const PARRY_WINDOW = 0.165
export const BODY_RADIUS = 0.43
export const TARGET_DEPTH = 0.224
const shoulders = { width: 0.32, depth: TARGET_DEPTH }
const hips = { width: 0.253, depth: 0.178 }
const abdomen = { width: 0.261, depth: 0.191 }

/** Half extents of the silhouette at the cut's height. */
export function targetProfile(attack: Attack) {
  return attack === 'sweep' ? hips : attack === 'reverse' ? abdomen : shoulders
}

// Seconds for the three animation segments. Reach is measured from the root
// at contact, before adding the radius of the target. Lunge moves the root.
export interface Move {
  windup: number
  active: number
  recover: number
  reach: number
  lunge: number
  damage: number
  cost: number
  pressure: number
  sweep: number
}

// At 120 Hz a straight cut must still have a sample over the sternum at
// full extension. Move 11 ms from recovery into the forward arc, keeping
// its 549 ms cycle and reach. The return cut has its own earlier windup.
const cut: Move = {
  windup: 0.17, active: 0.130, recover: 0.249, reach: 1.21, lunge: 0.40,
  damage: 35, cost: 10, pressure: 22, sweep: 74,
}

export const MOVES: Record<Attack, Move> = {
  cut,
  backcut: { ...cut, windup: 0.155, active: 0.119, recover: 0.245, damage: 36, sweep: -74 },
  sweep: {
    windup: 0.235, active: 0.177, recover: 0.34, reach: 1.23, lunge: 0.61,
    damage: 39, cost: 17, pressure: 29, sweep: 94,
  },
  reverse: {
    windup: 0.14, active: 0.11, recover: 0.235, reach: 1.04, lunge: 0.285,
    damage: 27, cost: 8, pressure: 13, sweep: -48,
  },
  collar: {
    windup: 0.207, active: 0.135, recover: 0.285, reach: 1.28, lunge: 0.34,
    damage: 38, cost: 16, pressure: 33, sweep: 64,
  },
  thrust: {
    windup: 0.215, active: 0.165, recover: 0.34, reach: 1.52, lunge: 0.87,
    damage: 32, cost: 12, pressure: 18, sweep: 0,
  },
  overhead: {
    windup: 0.34, active: 0.18, recover: 0.375, reach: 1.30, lunge: 0.50,
    damage: 50, cost: 16, pressure: 38, sweep: 0,
  },
  heavy: {
    windup: 0.475, active: 0.215, recover: 0.43, reach: 1.32, lunge: 0.62,
    damage: 62, cost: 22, pressure: 58, sweep: 82,
  },
  kick: {
    windup: 0.205, active: 0.15, recover: 0.34, reach: 1.05, lunge: 0.36,
    damage: 7, cost: 12, pressure: 120, sweep: 0,
  },
  rise: {
    windup: 0.145, active: 0.20, recover: 0.38, reach: 1.37, lunge: 0.23,
    damage: 79, cost: 0, pressure: 120, sweep: 85,
  },
}

export const SKILL = {
  // Reaction is a minimum delay after a cue, plus the next perception sample.
  recruit: { hp: 0.85, damage: 0.72, tell: 1.17, reaction: 0.23, defense: 0.60, gap: 1.12 },
  veteran: { hp: 1.0, damage: 1, tell: 1.0, reaction: 0.15, defense: 1.0, gap: 0.87 },
  master: { hp: 1.1, damage: 1.19, tell: 0.91, reaction: 0.12, defense: 1.25, gap: 0.70 },
  // Legend uses Master's health, damage and visible windups. Its advantage
  // comes from shorter decision gaps, better reads and covering the flanks.
  legend: { hp: 1.1, damage: 1.19, tell: .91, reaction: .105, defense: 1.37, gap: .62 },
} satisfies Record<Difficulty, object>

export const ROLE = {
  rider:   { hp: 100, damage: 1,    tell: 0,    defense: 0,    speed: 4.25 },
  guard:   { hp: 67,  damage: 0.45, tell: 0.25, defense: 0.26, speed: 3.55 },
  heavy:   { hp: 105, damage: 0.56, tell: 0.32, defense: 0.38, speed: 3.10 },
  captain: { hp: 166, damage: 0.60, tell: 0.18, defense: 0.57, speed: 4.15 },
} satisfies Record<Kind, object>

// The arm crosses the center at 42% of release. Use a single continuous
// function so opposite cuts mirror and the contact frame follows the rig.
export function bladeYaw(move: Move, t: number) {
  // On emergence the wrist snaps up as the lead boot breaks the surface.
  const release = move === MOVES.rise ? .024 * smooth((t - .019) / .057) * (1 - smooth(t / .274)) : 0
  const u = clamp(t + release)
  return move.sweep * Math.PI / 180 * (2 * smooth(u / (0.72414 + u * 0.27586)) - 1)
}

export function sweepReach(move: Move, yaw: number, phase: number, drawIn = 0) {
  const compact = move === MOVES.cut || move === MOVES.backcut
  const chamber = compact ? 0.095 * (1 - smooth(phase / 0.12))
    : move === MOVES.rise ? 0.04 * (1 - smooth(phase / 0.073)) : 0
  const tucked = drawIn * smooth((phase - .105) / .179) * (1 - smooth((phase - .565) / .304))
  return move.reach - tucked - 0.087 * (yaw / (move.sweep * Math.PI / 180)) ** 2 - chamber
}

export function bladeReach(attack: Attack, t: number, drawIn = 0) {
  const move = MOVES[attack]
  if (move.sweep) return sweepReach(move, bladeYaw(move, t), t, drawIn)
  // At the start of an overhead the weapon points into the air. The edge
  // must descend to shoulder height before its forward reach can count.
  if (attack === 'overhead' && t < 0.45) return move.reach * smooth((t - 0.16) / 0.29)
  const extension = t <= 0.45 ? smooth(t / 0.45) : smooth((1 - t) / 0.55)
  if (attack === 'thrust') return 0.59 + (move.reach - 0.59) * extension
  return move.reach * (0.18 + 0.82 * extension)
}

/** The shoulders are wider than the chest is deep. Use two overlapping
 * round volumes aligned with the defender so a near miss in front doesn't
 * register as a hit, but a transverse cut can still catch either arm. */
export function touches(
  attack: Attack, dx: number, dz: number, facing: number, start: number, end: number, reach: number,
) {
  const { width, depth } = targetProfile(attack)
  if (dx * dx + dz * dz > (reach + width) ** 2) return false
  const x = (width - depth) * Math.cos(facing)
  const z = -(width - depth) * Math.sin(facing)
  return arcTouches(dx + x, dz + z, start, end, reach, depth) ||
    arcTouches(dx - x, dz - z, start, end, reach, depth)
}
