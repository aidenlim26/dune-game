// Ground plane only. The renderer and the fixed-step simulation share the same
// right-handed axes: -Z is forward and positive yaw turns toward -X.
export const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))

export function smooth(t: number) {
  const x = clamp(t)
  return x * x * (3 - 2 * x)
}

export function heading(x: number, z: number) {
  return Math.atan2(-x, -z)
}

export function signedAngle(radians: number) {
  return Math.atan2(Math.sin(radians), Math.cos(radians))
}

export function steer(yaw: number, target: number, maxTurn: number) {
  return yaw + clamp(signedAngle(target - yaw), -maxTurn, maxTurn)
}

export function offset(right: number, forward: number, yaw: number) {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return { x: right * c - forward * s, z: -right * s - forward * c }
}

export function move(right: number, forward: number, yaw: number) {
  const length = Math.max(1, Math.hypot(right, forward))
  return offset(right / length, forward / length, yaw)
}

/**
 * A blade sweeps a sector on the ground. Test a target disk against the
 * closest point on that sector, including the rounded corners at the tip.
 * The sector runs between two consecutive simulation samples (< π radians).
 */
export function arcTouches(
  dx: number, dz: number, start: number, end: number, reach: number, radius: number,
) {
  if (dx * dx + dz * dz > (reach + radius) ** 2) return false
  const sweep = signedAngle(end - start)
  const center = start + sweep * 0.5
  const half = Math.abs(sweep) * 0.5
  const angle = center + clamp(signedAngle(heading(dx, dz) - center), -half, half)
  const x = -Math.sin(angle)
  const z = -Math.cos(angle)
  const distance = clamp(x * dx + z * dz, 0, reach)
  return (dx - x * distance) ** 2 + (dz - z * distance) ** 2 <= radius ** 2 + 1e-9
}
