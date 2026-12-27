import { mounted, dune } from '../command.ts'
import { wingPosition } from '../combat/basin.ts'
import { MathUtils, Vector3 } from 'three'
import type { Camera, Object3D, Scene } from 'three'
import { Locomotion } from '../fighters/kinematics.ts'
import { companion, type Actor, type Army, type CombatEvent, type Match } from '../shared.ts'
import { findContacts, impact, type Contacts } from './contacts.ts'
import { Spray } from './spray.ts'

const FALL_CONTACT = 0.53

// The rig can delay a step to finish a turn or lunge. Wait for the actual
// tread to touch down, and require clearance before it can stamp again.
class Boot {
  private readonly sole = new Vector3()
  private lifted = false

  contact(joint: Object3D, first = false) {
    const sole = this.sole.set(0, -0.089, -0.079).applyMatrix4(joint.matrixWorld)
    if (sole.y > 0.016) this.lifted = true
    if ((!first && !this.lifted) || Math.abs(sole.y) > 0.0015) return null
    this.lifted = false
    return sole
  }
}

class Track {
  readonly gait = new Locomotion()
  readonly left = new Boot()
  readonly right = new Boot()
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

function onFoot(spray: Spray, a: Actor, track: Track, previous: number, now: number, dt: number,
  distanceSq: number) {
  const speed = Math.hypot(a.vx, a.vz)
  const moving = speed >= 0.35 && a.action !== 'stagger' && a.phase !== 'active' && a.attack !== 'rise'
  if (track.joints) {
    const left = track.left.contact(track.joints.left)
    const right = track.right.contact(track.joints.right, track.firstStep)
    const sole = left ?? right
    if (!moving || !sole) return
    track.firstStep = false
    const m = (left ? track.joints.left : track.joints.right).matrixWorld.elements
    spray.foot(sole.x, sole.z, now, Math.atan2(m[8], m[10]), left ? -1 : 1,
      a, speed, distanceSq)
    return
  }

  // With no visible model, use the leg solver's right/left half-cycle crossings.
  if (!moving) return
  const gait = track.gait
  const wrapped = gait.gait < previous
  const left = previous < Math.PI && gait.gait >= Math.PI
  if (!track.firstStep && !wrapped && !left) return
  const side = left ? -1 : 1
  const sweep = gait.gait + (wrapped ? 2 * Math.PI : 0) - previous
  const since = track.firstStep || sweep <= 0 ? 0 : (gait.gait - (left ? Math.PI : 0)) / sweep
  track.firstStep = false
  const at = now - dt * since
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
  spray.foot(x, z, at, a.yaw - toe, side, a, speed, distanceSq)
}

function diveStyle(a: Actor | undefined, match: Match) {
  if (a && companion(a)) return a.rank === undefined ? 'wing' : 'troop'
  return match.actors.some(companion) ? 'lead' : 'solo'
}

function path(spray: Spray, a: Actor, track: Track, now: number, dt: number, match: Match) {
  const dx = a.x - track.x, dz = a.z - track.z
  const length = Math.hypot(dx, dz)
  if (length === 0) return
  const buried = a.action === 'burrow'
  if (length > 4 || (!buried && (a.progress < 0.11 || a.progress > 0.91))) {
    track.carry = 0
    return
  }
  // Space the banks in metres. Interpolate birth times for a multi-step frame.
  // A later dive can overlap both flank duels, even after the riders land.
  const style = buried ? diveStyle(a, match) : 'roll'
  const spacing = buried ? 0.237 : 0.274
  // Cut the bank along actual motion, even while braking into a turn or
  // sliding around the rim. Throw the outside crest higher on tight bends.
  const steering = a.sand?.phase === 'travel'
  const yaw = steering ? Math.atan2(-dx, -dz) : a.moveYaw
  const turn = steering ? Math.sin(a.moveYaw - yaw) : undefined
  let d = spacing - track.carry
  for (; d <= length; d += spacing) {
    const f = d / length
    spray.trail(track.x + f * dx, track.z + f * dz, yaw, now - dt * (1 - f), style, turn)
  }
  track.carry = spacing - (d - length)
}

export function createSand(scene: Scene) {
  const spray = new Spray(scene)
  const tracks = new Map<number, Track>()
  const eye = new Vector3()
  let now = 0, sampledAt = 0, frame = 0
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
    // Combat may emit on any of several ticks before the next pose. Measure
    // from the previous sample so a replay can start partway into the match.
    const at = now + Math.max(0, match.time - sampledAt)
    switch (e.type) {
      case 'wave':
        // A command-post phase change moves the same soldiers through the gate.
        if (match.citadel) break
        if (match.raid?.phase === 'reinforcements') {
          const target = match.raid[match.raid.choice]
          spray.breach(target.x, target.z, match.player.yaw, at, true, 'lead')
          for (const a of match.actors) {
            if (a.kind === 'rider' && a !== match.player && a.hp > 0) spray.reinforcements(a, at)
          }
        }
        if (match.wave > 1) {
          for (const a of match.actors) {
            if (a.kind !== 'rider' && a.hp > 0 && a.action !== 'dead') spray.reinforcements(a, at)
          }
        }
        break
      case 'death': {
        // Follow the victim through knockback. The strike point is above the
        // ground and often a full metre from where the body actually lands.
        const victim = match.actors.find(a => a.id === e.target)
        if (victim) trackFor(victim).fallAt = at + Math.max(0, FALL_CONTACT - victim.elapsed)
        break
      }
      case 'roll':
      case 'burrow':
      case 'emerge': {
        const actor = match.actors.find(a => a.id === e.source)
        if (e.type === 'emerge') {
          spray.breach(e.x, e.z, e.yaw, at, true, diveStyle(actor, match))
          break
        }
        if (actor) {
          const track = trackFor(actor)
          track.x = e.x
          track.z = e.z
          track.carry = 0
        }
        if (e.type === 'roll') spray.takeoff(e.x, e.z, e.yaw, at)
        else spray.breach(e.x, e.z, e.yaw, at + 0.085, false, diveStyle(actor, match))
        break
      }
    }
  }

  function update(dt: number, match: Match, camera: Camera) {
    if (disposed) return
    sampledAt = match.time
    if (dt > 0 && Number.isFinite(dt)) {
      now += dt
      ++frame
      camera.getWorldPosition(eye)
      if (match.raid && match.time < 3 && Math.floor(now * 15) !== Math.floor((now - dt) * 15)) {
        spray.tracks(match.raid.convoy.x, match.raid.convoy.z, now)
      }
      const riding = match.harvest?.phase === 'ride'
      if (match.harvest && (match.harvest.phase !== 'escape' || match.status === 'victory') &&
          Math.floor(now * 10) !== Math.floor((now - dt) * 10)) {
        spray.harvest(now, match.status === 'victory')
      }
      if (riding && Math.floor(now * 20) !== Math.floor((now - dt) * 20)) {
        spray.wake(match.player.x, match.player.z, now, 2.59)
        for (const side of [-1, 1]) {
          const { x, z } = wingPosition(match.player, match.time, side)
          spray.wake(x, z, now, 3.15)
        }
      }
      for (const a of match.actors) {
        if (riding && a.kind === 'rider') continue
        if (match.citadel && (mounted(match.citadel,a.id) || a.id === 100 || a.z < -21 ||
            (a.x-eye.x)**2+(a.z-eye.z)**2 > 18**2 || Math.abs(dune(a.x,a.z)) > .15)) continue
        const track = trackFor(a)
        if (match.citadel || !track.joints) track.joints = findContacts(scene, a)
        const previous = track.gait.gait
        if (!track.joints) track.gait.advance(a, dt)
        const distanceSq = (a.x - eye.x) ** 2 + (a.z - eye.z) ** 2
        if (a.action === 'dead') {
          if (track.fallAt !== Infinity && impact(spray, a, track.joints, now, track.fallAt, distanceSq)) {
            track.fallAt = Infinity
          }
        } else if (a.action === 'roll' || a.action === 'burrow') {
          path(spray, a, track, now, dt, match)
        } else {
          track.carry = 0
          onFoot(spray, a, track, previous, now, dt, distanceSq)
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
    frame = now = sampledAt = 0
    spray.reset()
  }

  function setArmy(army: Army | undefined): void {
    // The stage selects the terrain before sending the first combat event.
    // An outgoing battle can still have pending, unflushed launches.
    if (!disposed && spray.setArmy(army)) reset()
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

  return { event, update, reset, dispose, setQuality, setArmy }
}
