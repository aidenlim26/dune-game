import type { PerspectiveCamera } from 'three'
import { clamp, smooth } from '../combat/geometry.ts'
import { hostile, type Actor } from '../shared.ts'
import type { Preferences } from './preferences.ts'

const maxLift = .54
const lookAhead = 6

// Free look protects the nearest defender on the bearing. Looking across a
// locked defender's flank shouldn't drag the camera over an unrelated crowd.
function inFront(player: Actor, actors: readonly Actor[], lock: Actor | null, sin: number, cos: number) {
  let nearest = lookAhead
  let target: Actor | null = null
  for (const a of actors) {
    if (!hostile(a) || a.hp <= 0 || (lock && a.id !== lock.id)) continue
    const dx = a.x - player.x, dz = a.z - player.z
    const depth = -dx * sin - dz * cos
    if (depth < .3 || depth >= nearest || Math.abs(dx * cos - dz * sin) > (lock ? .9 : .4)) continue
    nearest = depth
    target = a
  }
  return target
}

function clearance(cam: PerspectiveCamera, player: Actor, actors: readonly Actor[], lock: Actor | null, wide: boolean) {
  const { x, y, z } = cam.position
  const target = inFront(player, actors, lock, Math.sin(cam.rotation.y), Math.cos(cam.rotation.y))
  const end = target ?? player
  const dx = end.x - x, dz = end.z - z
  const length = Math.hypot(dx, dz)
  if (length < .01) return 0
  // Chase also protects the crosshair down to the upper chest. In wide
  // view it points lower by design, so use the defender's lock marker.
  const aim = !target ? 1.8 : wide ? 1.49 : clamp(y + length * Math.tan(cam.rotation.x), 1.25, 1.49)
  let lift = 0
  for (const a of actors) {
    if (a.id === player.id || a.hp <= 0 || a.action === 'burrow' || a.action === 'roll') continue
    const ax = a.x - x, az = a.z - z
    // A dive can lower the lens into a passing hood, even just behind
    // the near plane. Start easing up before the head reaches the lens.
    if (y < 2) lift = Math.max(lift, (2 - y) * smooth((.95 - Math.hypot(ax, az)) / .49))
    if (a.id === end.id) continue
    const depth = (ax * dx + az * dz) / length
    const gap = length - depth
    const side = Math.abs(ax * dz - az * dx) / length
    if (depth <= 0 || gap <= .25 || side >= .56) continue

    // Similar triangles give the lens height needed to see over a hood.
    // Feather the edges and take the largest correction only once.
    const height = aim + (1.81 - aim) * length / gap
    const weight = smooth((.56 - side) / .34) * smooth((gap - .25) / .55)
    lift = Math.max(lift, weight * clamp(height - y, 0, maxLift))
  }
  return Math.min(lift, maxLift)
}

/** Apply once to the freshly composed chase pose before updating its world matrix. */
export class Sightlines {
  private lift = 0

  reset() { this.lift = 0 }

  apply(dt: number, cam: PerspectiveCamera, player: Actor, actors: readonly Actor[],
    lock: Actor | null, prefs: Pick<Preferences, 'view' | 'shake'>) {
    if (player.rank === undefined || prefs.view === 'eyes' || prefs.shake === 0) {
      this.reset()
      return
    }
    const desired = player.hp > 0 ? clearance(cam, player, actors, lock, prefs.view === 'wide') : 0
    const delta = desired * Math.min(1, prefs.shake / 50) - this.lift
    const step = delta * (1 - Math.exp(-(delta > 0 ? 15 : 6) * dt))
    this.lift += clamp(step, -1.7 * dt, 2.5 * dt)
    if (this.lift < .00001) {
      this.reset()
      return
    }
    cam.position.y += this.lift
    // Preserve the sightline six metres out in chase. Wide frames the
    // rider lower, so pivot closer to the rider as the boom extends.
    const boom = Math.hypot(cam.position.x - player.x, cam.position.z - player.z)
    const pivot = lookAhead - 2.3 * smooth((boom - 2.15) / .72)
    cam.rotation.x = Math.atan(Math.tan(cam.rotation.x) - this.lift / pivot)
  }
}
