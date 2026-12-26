import type { Attack, Kind } from '../shared.ts'
import { smooth } from './geometry.ts'
import { bladeYaw, MOVES, sweepReach } from './moves.ts'

const rad = Math.PI / 180
export const BLADE_ROOT = 0.097
export const BLADE: Record<Kind, { length: number, bend: number, point: number }> = {
  rider: { length: 0.393, bend: 0.019, point: 0.007 },
  guard: { length: 0.647, bend: 0.005, point: 0.007 },
  heavy: { length: 0.678, bend: -0.002, point: 0.021 },
  captain: { length: 0.716, bend: 0.018, point: 0.036 },
}

/** Shared grip target for the arm rig and predicted guard contact.
 * Coordinates are attacker-local metres. Yaw is radians to the left.
 * Elevation and roll are in degrees to match the animation controls. */
export function bladePose(attack: Exclude<Attack, 'kick'>, t: number, length: number, drawIn = 0) {
  const move = MOVES[attack]
  if (attack === 'thrust' || attack === 'overhead') {
    const hit = t < 0.45 ? smooth(t / 0.45) : smooth((1 - t) / 0.55)
    const f = smooth(t)
    const target = move.reach - length
    if (attack === 'thrust') {
      return {
        x: 0.294 - 0.29 * hit, y: 1.114 + 0.147 * hit, z: 0.02 - (target + 0.02) * hit,
        yaw: 15 * rad * (1 - hit), elevation: 8 - 8 * hit, roll: -19 - 37 * hit,
      }
    }
    return {
      x: 0.294 - 0.412 * f - 0.118 * hit, y: 1.844 - 0.987 * f - 0.058 * hit,
      z: -0.113 - (target - 0.113) * hit - 0.175 * f * (1 - hit),
      yaw: (5 + 14 * f * (1 - hit)) * rad,
      elevation: t < 0.45 ? 105 - 116 * smooth((t + 0.08) / 0.61) : -5.56 - 62.44 * smooth((t - 0.39) / 0.59),
      roll: -2,
    }
  }
  const heavy = attack === 'heavy', rise = attack === 'rise', back = attack === 'backcut'
  const yaw = bladeYaw(move, t)
  const u = yaw / (move.sweep * rad) * 0.5 + 0.5
  const pulse = Math.sin(u * Math.PI)
  let elevation: number, gripHeight: number, roll: number
  if (attack === 'reverse') {
    // The edge leaves the underside of the fist. Keep the wrist above the
    // line of impact as the elbow draws an inside-out hook across the body.
    elevation = length < 0.5 ? -39 - 18 * u - 13 * pulse ** 2 : -37 - 19 * u
    gripHeight = 1.63 - 0.20 * u + 0.021 * pulse
    roll = 32 + 23 * pulse
  } else if (attack === 'sweep') {
    elevation = -9 + 16 * u
    gripHeight = 0.94 + 0.12 * u - 0.042 * pulse
    roll = -72 - 15 * pulse
  } else if (attack === 'collar') {
    elevation = 2 - 4 * u
    gripHeight = 1.49 + 0.05 * u
    roll = -77 - 11 * pulse
  } else {
    elevation = rise ? -19 + 53 * u : back ? -22 + 53 * u : heavy ? 19 - 48 * u : 13 - 34 * u
    gripHeight = rise ? 0.463 + 1.284 * u + 0.135 * pulse : back ? 1.073 + 0.353 * u
      : heavy ? 1.58 - 0.767 * u : 1.416 - 0.386 * u
    roll = (back ? 1 : -1) * (42 + 18 * pulse)
  }
  // The spine and grip travel different arcs. At the contact frame both
  // agree with the simulation ray and effective blade length.
  // The point clears the ground first. Cock the hand behind it while the
  // body comes out of the sand, then unwrap the wrist into the rising arc.
  if (rise) {
    const radius = sweepReach(move, yaw, t, drawIn)
    const forward = length * Math.cos(elevation * rad)
    const angle = yaw + 0.284 * (1 - smooth(t / 0.068))
    return { x: -radius * Math.sin(yaw) + forward * Math.sin(angle),
      y: gripHeight, z: -radius * Math.cos(yaw) + forward * Math.cos(angle),
      yaw: angle, elevation, roll }
  }
  const handRadius = sweepReach(move, yaw, t, drawIn) - length * Math.cos(elevation * rad)
  return {
    x: -handRadius * Math.sin(yaw * 0.973),
    y: gripHeight,
    z: -handRadius * Math.cos(yaw * 0.973),
    yaw, elevation, roll,
  }
}
