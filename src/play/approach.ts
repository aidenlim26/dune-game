import { BACK, FRONT, GATE, HALL, REAR, WIDTH, dune, mounted, TOWER, type Citadel, type Mount } from '../command.ts'
import { HALL_ENTRY, LANDING } from '../combat/sortie.ts'
import type { Actor } from '../shared.ts'
import { heading, smooth } from '../combat/geometry.ts'

export function saddle(m: Mount, time: number) {
  const u = m.landedAt < 0 ? 0 : m.landedAt === 0 ? 1 : (time - m.landedAt) / LANDING
  return 1 - smooth(u)
}

export function crest(m: Mount, time: number) {
  return 3.12 + .15 * Math.sin(3.5*time + m.id*.71) + .065 * Math.sin(2.13*time + m.id)
}

// A mounted gunner mans the worm's breaker. Both the shoulder pose
// and the tube use the moving seat, even on a turn or during recoil.
export function rackAim(c: Citadel, a: Actor, time: number) {
  if (!a.hp || c.brokenAt>=0 || c.guns[a.id]?.kind!=='machine') return
  const m = mounted(c,a.id)
  if (!m) return
  const shot = c.rockets.find(r=>r.source===a.id)
  const target = shot?.end ?? c.weak ?? TOWER
  const y = dune(m.x,m.z) + crest(m,time) + 1.37
  const dx = target.x-a.x, dz = target.z-a.z
  return { y, yaw:heading(dx,dz), pitch:Math.atan2(target.y-y,Math.hypot(dx,dz)),
    kick:shot ? Math.max(0,1-(time-shot.fired)/.32)**2 : 0 }
}

// Clip the full camera arm, even on a diagonal across a thin jamb. The
// simulation has already put the player at least a body radius outside.
export function clearArm(x: number, z: number, dx: number, dz: number, closed: boolean) {
  let limit = 1
  function clip(left: number, right: number, back: number, front: number) {
    const pad = .26
    let lo = 0, hi = limit
    if (Math.abs(dx) < .00001) {
      if (x < left - pad || x > right + pad) return
    } else {
      const a = (left - pad - x) / dx, b = (right + pad - x) / dx
      lo = Math.max(lo, Math.min(a,b))
      hi = Math.min(hi, Math.max(a,b))
    }
    if (Math.abs(dz) < .00001) {
      if (z < back - pad || z > front + pad) return
    } else {
      const a = (back - pad - z) / dz, b = (front + pad - z) / dz
      lo = Math.max(lo, Math.min(a,b))
      hi = Math.min(hi, Math.max(a,b))
    }
    if (lo <= hi) limit = lo
  }
  clip(-WIDTH, WIDTH, REAR, BACK)
  for (const side of [-1,1]) {
    clip(side < 0 ? -WIDTH : HALL, side < 0 ? -HALL : WIDTH, BACK, HALL_ENTRY)
    clip(side < 0 ? -WIDTH : GATE, side < 0 ? -GATE : WIDTH, HALL_ENTRY, FRONT)
  }
  if (closed) clip(-GATE, GATE, FRONT-1, FRONT)
  return limit
}
