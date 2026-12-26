import { MathUtils, Vector3 } from 'three'
import type { Camera, Scene } from 'three'
import { Locomotion } from '../fighters/kinematics.ts'
import type { Actor, CombatEvent, Match } from '../shared.ts'
import { findContacts, impact, type Contacts } from './contacts.ts'
import { Spray } from './spray.ts'

const FALL_CONTACT = 0.53

class Track {
  readonly gait = new Locomotion()
  readonly sole = new Vector3()
  joints: Contacts = null
  x: number
  z: number
  frame = 0
  carry = 0
  firstStep = true
  fallAt = Infinity

  constructor(a: Actor) {
    this.x = a.x
    this.z = a.z
  }
}

/** The fighter's leg solver enters stance at phase zero (right) and pi
 * (left). Reuse its clock so sidesteps, sprinting and lunges stay in phase. */
function onFoot(spray: Spray, a: Actor, track: Track, previous: number, now: number, dt: number,
  close: boolean) {
  const gait = track.gait
  const speed = Math.hypot(a.vx, a.vz)
  if (speed < 0.35 || a.action === 'stagger' || a.phase === 'active' || a.attack === 'rise') return
  const wrapped = gait.gait < previous
  const left = previous < Math.PI && gait.gait >= Math.PI
  if (!track.firstStep && !wrapped && !left) return
  const side = left ? -1 : 1
  const sweep = gait.gait + (wrapped ? 2 * Math.PI : 0) - previous
  const since = track.firstStep || sweep <= 0 ? 0 : (gait.gait - (left ? Math.PI : 0)) / sweep
  track.firstStep = false
  const at = now - dt * since
  const scale = a.kind === 'heavy' ? 1.1 : 1
  if (track.joints) {
    const boot = left ? track.joints.left : track.joints.right
    const m = boot.matrixWorld.elements
    const sole = track.sole.set(0, -0.089, -0.079).applyMatrix4(boot.matrixWorld)
    if (sole.y < 0.064) {
      spray.foot(sole.x, sole.z, at, Math.atan2(m[8], m[10]), side,
        a.vx / speed, a.vz / speed, speed, scale, close)
    }
    return
  }
  const c = Math.cos(a.yaw), s = Math.sin(a.yaw)
  // With no posed model, project the nominal half stride along the moving hips.
  const half = 0.28 + 0.117 * MathUtils.smoothstep(gait.speed, 0, 4) + 0.088 * gait.run
  const lead = gait.move * half
  const toe = (0.258 - 0.15 * gait.move) * side - gait.travelYaw
  const lateral = side * (0.187 - 0.054 * gait.move)
  const right = lateral * Math.cos(gait.travelYaw) + gait.lateral * lead * 0.956 + 0.079 * Math.sin(toe)
  const front = 0.079 * Math.cos(toe) + gait.forward * lead + lateral * Math.sin(gait.travelYaw)
    - side * 0.157 * (1 - gait.move)
  const x = a.x + (track.x - a.x) * since + right * c - front * s
  const z = a.z + (track.z - a.z) * since - right * s - front * c
  spray.foot(x, z, at, a.yaw - toe, side, a.vx / speed, a.vz / speed, speed, scale, close)
}

function path(spray: Spray, a: Actor, track: Track, now: number, dt: number) {
  const dx = a.x - track.x, dz = a.z - track.z
  const length = Math.hypot(dx, dz)
  if (length === 0) return
  const buried = a.action === 'burrow'
  if (length > 4 || (!buried && (a.progress < 0.11 || a.progress > 0.91))) {
    track.carry = 0
    return
  }
  // Space the banks in metres. Interpolate birth times for a multi-step frame.
  const spacing = buried ? 0.237 : 0.274
  let d = spacing - track.carry
  for (; d <= length; d += spacing) {
    const f = d / length
    spray.trail(track.x + f * dx, track.z + f * dz, a.moveYaw, now - dt * (1 - f), buried)
  }
  track.carry = spacing - (d - length)
}

export function createSand(scene: Scene) {
  const spray = new Spray(scene)
  const tracks = new Map<number, Track>()
  const eye = new Vector3()
  let now = 0, frame = 0
  let disposed = false

  function trackFor(a: Actor) {
    let track = tracks.get(a.id)
    if (!track) {
      track = new Track(a)
      tracks.set(a.id, track)
    }
    return track
  }

  function event(e: CombatEvent, match: Match) {
    if (disposed) return
    switch (e.type) {
      case 'wave':
        if (match.wave > 1) {
          for (const a of match.actors) {
            if (a.kind !== 'rider' && a.hp > 0 && a.action !== 'dead') spray.reinforcements(a, now)
          }
        }
        break
      case 'death': {
        // Follow the victim through knockback. The strike point is above the
        // ground and often a full metre from where the body actually lands.
        const victim = match.actors.find(a => a.id === e.target)
        if (victim) trackFor(victim).fallAt = now + Math.max(0, FALL_CONTACT - victim.elapsed)
        break
      }
      case 'roll':
      case 'burrow': {
        const actor = match.actors.find(a => a.id === e.source)
        if (actor) {
          const track = trackFor(actor)
          track.x = e.x
          track.z = e.z
          track.carry = 0
        }
        if (e.type === 'roll') spray.takeoff(e.x, e.z, e.yaw, now)
        else spray.breach(e.x, e.z, e.yaw, now + 0.085, false)
        break
      }
      case 'emerge':
        spray.breach(e.x, e.z, e.yaw, now, true)
        break
    }
  }

  function update(dt: number, match: Match, camera: Camera) {
    if (disposed) return
    if (dt > 0 && Number.isFinite(dt)) {
      now += dt
      ++frame
      camera.getWorldPosition(eye)
      for (const a of match.actors) {
        const track = trackFor(a)
        if (!track.joints) track.joints = findContacts(scene, a)
        const previous = track.gait.gait
        track.gait.advance(a, dt)
        if (a.action === 'dead') {
          if (track.fallAt !== Infinity && impact(spray, a, track.joints, now, track.fallAt)) {
            track.fallAt = Infinity
          }
        } else if (a.action === 'roll' || a.action === 'burrow') {
          path(spray, a, track, now, dt)
        } else {
          track.carry = 0
          const close = (a.x - eye.x) ** 2 + (a.z - eye.z) ** 2 < 13 ** 2
          onFoot(spray, a, track, previous, now, dt, close)
        }
        track.x = a.x
        track.z = a.z
        track.frame = frame
      }
      for (const [id, track] of tracks) if (track.frame !== frame) tracks.delete(id)
    }
    spray.flush(now)
  }

  function reset() {
    tracks.clear()
    frame = now = 0
    spray.reset()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    tracks.clear()
    spray.dispose()
  }

  function setQuality(q: 'low' | 'medium' | 'high') {
    spray.density = q === 'high' ? 1 : q === 'medium' ? 0.68 : 0.38
  }

  return { event, update, reset, dispose, setQuality }
}
