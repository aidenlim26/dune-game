import { BACK, FRONT, GATE, HALL, mobilised, PAD, RADIUS, REAR, THRONE, WIDTH, type Citadel, type Mount, type Spawn } from '../command.ts'
import type { Input } from '../shared.ts'
import type { Fighter } from './fighter.ts'
import { clamp, heading, steer } from './geometry.ts'
import { BODY_RADIUS } from './moves.ts'

type Point = { x: number; z: number }
export const HALL_ENTRY = -28
export const LANDING = .59

function block(p: Point, r: number, left: number, right: number, back: number, front: number) {
  const l = p.x - left + r, b = p.z - back + r, t = front + r - p.z, h = right + r - p.x
  const d = Math.min(l, h, b, t)
  if (d <= 0) return
  if (d === t) p.z = front + r
  else if (d === b) p.z = back - r
  else p.x = d === l ? left - r : right + r
}

function rim(p: Point, clearance: number) {
  const d = p.x * p.x + p.z * p.z
  if (d <= (RADIUS - clearance) ** 2) return
  const scale = (RADIUS - clearance) / Math.sqrt(d)
  p.x *= scale
  p.z *= scale
}

export function confine(f: Fighter, closed: boolean) {
  const r = BODY_RADIUS
  rim(f, r)
  if (f.z >= FRONT + r || f.z <= REAR - r || Math.abs(f.x) >= WIDTH + r) return
  block(f, r, -WIDTH, WIDTH, REAR, BACK)
  block(f, r, -WIDTH, -HALL, REAR, FRONT)
  block(f, r, HALL, WIDTH, REAR, FRONT)
  block(f, r, -WIDTH, -GATE, HALL_ENTRY, FRONT)
  block(f, r, GATE, WIDTH, HALL_ENTRY, FRONT)
  if (closed) block(f, r, -GATE, GATE, FRONT - 1, FRONT)

  // His feet stay planted. Keep blades and the capture prompt in reach
  // without putting the noncombatant in automated combat resolution.
  if (f.id === 100 || f.submerged) return
  const dx = f.x - THRONE.x, dz = f.z - THRONE.z
  if (dx*dx + dz*dz >= (2*r)**2) return
  const gap = Math.hypot(dx, dz)
  f.x = THRONE.x + (gap ? dx / gap : 0) * 2*r
  f.z = THRONE.z + (gap ? dz / gap : 1) * 2*r
}

// Three independent columns converge on different sections of the outer line.
function approach(id: number, flank = false) {
  const side = id <= 3 ? -1 : id <= 6 ? 0 : 1
  const slot = (id - 1) % 3
  if (side) return flank ? { x: side * (45 - slot * 9), z: -5 + slot * 4 }
    : { x: side * (34 - slot * 9), z: 8 + slot * 4 }
  // Keep the centre passage open. The middle three worms straddle
  // the ridge approach, even while the player is running down it.
  return { x: [-9,9,19][slot]*(flank ? 1.32 : 1), z: [20,22,29][slot] }
}

export function deploy(spawn: Spawn): Mount[] {
  const x = spawn === 'west' ? -74 : spawn === 'east' ? 74 : 0
  const z = x ? 86 : 60
  const mounts: Mount[] = [{ id: 0, x, z, yaw: heading(-x, FRONT - z), speed: x ? 10 : 0, landedAt: x ? -1 : 0 }]
  for (let id = 1; id < 10; id++) {
    const target = approach(id)
    const slot = (id - 1) % 3
    const middle = id >= 4 && id <= 6
    const x = middle ? [-26,12,34][slot] : Math.sign(target.x) * (136 - slot * 16)
    const z = middle ? 110 + (id % 2) * 19 : 35 + slot * 20
    const yaw = heading(target.x - x, target.z - z)
    mounts.push({ id, x, z, yaw, speed: 14 + id * 7 % 5, landedAt: -1 })
  }
  return mounts
}

// Lead rider is the mount pivot. Keep the centre line clear behind the lens.
const SEATS = [[0, 0], [-.84, 2.8], [.84, 3.55], [-.88, -1.85], [.88, -1.5]]
export function seat(m: Mount, actors: Fighter[]) {
  const s = Math.sin(m.yaw), c = Math.cos(m.yaw)
  for (let i = 0; i < 5; i++) {
    const f = actors[m.id * 5 + i], [right, forward] = SEATS[i]
    f.x = m.x + c * right - s * forward
    f.z = m.z - s * right - c * forward
    f.yaw = f.moveYaw = m.yaw
    f.vx = -s * m.speed
    f.vz = -c * m.speed
  }
}

export function ride(c: Citadel, m: Mount, input: Input, dt: number, time: number, actors: Fighter[]) {
  // The rear files follow circuits in the dunes. Commit a fresh file on
  // each breach or after a long engagement, even if the leader misses.
  const file = (m.id - 1) % 3
  const carrier = c.burner?.ids[0] === m.id * 5 && c.burner.state === 'moving'
  const reserve = m.id>0 && !carrier && !mobilised(c,file,time)
  let target = carrier ? { x: PAD.x, z: PAD.z + 4 } : approach(m.id,c.order==='flank')
  if (reserve) {
    const side = m.id<4 ? -1 : m.id>6 ? 1 : 0
    const a = time*.39 + file * Math.PI
    const x = side ? side*(103+file*16) : file===1 ? 44 : -36
    target = { x:x+Math.cos(a)*26, z:(side ? 51 : 126)+Math.sin(a)*28 }
  }
  if (m.id === 0) {
    m.yaw -= input.right * dt * 1.55
    const speed = input.forward < 0 ? -13 : input.forward > 0 ? 24 : input.sprint ? 0 : 10
    m.speed += clamp(speed - m.speed, -dt * 30, dt * 24)
  } else {
    const gap = Math.hypot(target.x - m.x, target.z - m.z)
    // Tighten the radius on a late order so the worm can double back
    // onto its new landing site instead of orbiting a missed waypoint.
    // The demolition team rides at the commander's full charge. Slow
    // down close to the pad so a hard turn cannot overshoot it.
    m.speed = carrier ? Math.min(24,Math.max(4,gap*1.9)) :
      Math.min(14 + m.id * 7 % 5, Math.max(3, gap * 1.05))
    m.yaw = steer(m.yaw, heading(target.x - m.x, target.z - m.z), dt * 2.1)
  }
  m.x -= Math.sin(m.yaw) * m.speed * dt
  m.z -= Math.cos(m.yaw) * m.speed * dt
  rim(m, 5)
  block(m, 5, -WIDTH, WIDTH, REAR, FRONT)
  const land = m.id === 0 ? input.evade ||
    (c.brokenAt >= 0 && Math.abs(m.x) <= GATE && m.z >= FRONT && m.z < FRONT+12 &&
      Math.cos(m.yaw)*m.speed > 0)
    : !reserve && Math.hypot(target.x - m.x, target.z - m.z) < 1.5
  if (land) {
    m.landedAt = time
    m.speed = 0
  }
  seat(m, actors)
}
