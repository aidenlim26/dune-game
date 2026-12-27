import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import type { Actor, Attack, CombatEvent, Match } from '../shared.ts'
import type { Inspection } from './inspection.ts'
import { hostile } from '../shared.ts'
import type { Preferences } from './preferences.ts'
import { cameraClearance, rideHeight, RELOAD } from '../combat/basin.ts'
import { dune, REARM, TOWER, THRONE } from '../command.ts'
import { clearArm, crest, saddle } from './approach.ts'
import { Sightlines } from './sightlines.ts'
import { clamp, heading, signedAngle, smooth } from '../combat/geometry.ts'

const { lerp } = MathUtils
const TAU = 2 * Math.PI
const blend = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)
const stand = -0.204
const first = -0.10
const distance = (a: Actor, b: Actor) => Math.hypot(a.x - b.x, a.z - b.z)
const liveOpponent = (a: Actor) => hostile(a) && a.hp > 0
const bearing = (a: Actor, b: Actor) => heading(b.x - a.x, b.z - a.z)

// Transfer weight along the optical axis, with a small bank towards the
// leading shoulder. This leaves the reticle and the mouse bearing together.
// Pairs are metres of forward travel and radians of bank at full extension.
const strokes = {
  cut: [.039, .009], backcut: [.035, -.009], sweep: [.056, .016],
  collar: [.041, .008], reverse: [.027, -.011], heavy: [.064, .014],
  thrust: [.069, .002], overhead: [.055, .004], kick: [.048, -.006], rise: [.043, .008],
} as const satisfies Record<Attack, readonly [number, number]>

export function supportTarget(match: Match, yaw: number) {
  let best: Actor | null = null
  let cost = Infinity
  for (const a of match.actors) {
    if (!liveOpponent(a)) continue
    const d = distance(match.player, a)
    const rel = Math.abs(signedAngle(bearing(match.player, a) - yaw))
    if (rel > .48 || d > 12) continue
    const score = d * .02 + rel
    if (score < cost) {
      best = a
      cost = score
    }
  }
  return best
}

/** The camera may breathe and recoil. These offsets never enter hit detection. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(54, 16 / 9, 0.025, 550)
  readonly focus = new Vector3()
  private lookYaw = 0
  private lookPitch = stand
  private raised = 0
  private orbiting = false
  private orbitYaw = 0
  private orbitPitch = 0
  private near = 0
  private lift = 0
  private lateral = 0
  private forward = 0
  private pace = 0
  private stride = 0
  private crouch = 0
  private impact = 0
  private kick = 0
  private kickSide = 0
  private phase = 0
  private tilt = 0
  private drive = 0
  private bank = 0
  private wasFirst = false
  private readonly sightlines = new Sightlines()

  constructor(private prefs: Preferences) {
    this.camera.rotation.order = 'YXZ'
  }

  get yaw() { return this.lookYaw + this.orbitYaw }
  get pitch() { return this.lookPitch + this.orbitPitch }
  get isFirst() { return this.prefs.view === 'eyes' }

  reset(approach?: Actor) {
    this.sightlines.reset()
    this.raised = approach ? 1 : 0
    this.lookYaw = approach ? heading(TOWER.x - approach.x, TOWER.z - approach.z) : 0
    this.lookPitch = this.isFirst ? first : stand
    this.pace = this.stride = this.crouch = this.tilt = 0
    this.drive = this.bank = 0
    this.orbiting = false
    this.orbitPitch = this.orbitYaw = 0
    this.lateral = this.forward = this.near = this.lift = 0
    this.impact = this.kick = this.kickSide = this.phase = 0
    this.wasFirst = this.isFirst
  }

  /** Holding free look moves only the lens, never the movement or attack direction. */
  orbit(on: boolean) {
    this.orbiting = on && !this.isFirst
  }

  move(dx: number, dy: number) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return
    const scale = (0.00055 + this.prefs.sensitivity * 0.000035)
    if (this.orbiting) {
      this.orbitYaw = signedAngle(this.orbitYaw - dx * scale)
      const vertical = dy * scale * (this.prefs.invertY ? -1 : 1)
      this.orbitPitch = clamp(this.orbitPitch - vertical, -1.03 - this.lookPitch, 0.84 - this.lookPitch)
      return
    }
    this.lookYaw = (this.lookYaw - dx * scale) % TAU
    const maxDown = this.isFirst ? 1.35 : 1.03
    const maxUp = this.isFirst ? 1.33 : 0.84
    this.lookPitch = clamp(this.lookPitch - dy * scale * (this.prefs.invertY ? -1 : 1), -maxDown, maxUp)
  }

  aim() { return this.lookYaw }

  onEvent(e: CombatEvent, playerId: number) {
    const incoming = e.target === playerId
    if (!incoming && e.source !== playerId) return
    const amount = e.type === 'death' ? 0.68 :
      e.type === 'parry' ? 0.53 : e.type === 'block' ? 0.28 :
      e.type === 'break' ? 0.64 : e.type === 'hit' ?
        (incoming ? 0.62 : e.attack === 'heavy' || e.attack === 'rise' ? 0.52 : 0.36) :
      e.type === 'emerge' ? 0.47 : 0
    if (!amount) return
    this.impact = Math.min(0.99, Math.max(this.impact, amount) + 0.06)
    this.kick = (incoming ? 1 : -0.42) * amount
    this.kickSide = (e.attack === 'backcut' || e.attack === 'reverse' ? -1 : 1) * amount
  }

  private followStrike(actor: Actor, dt: number) {
    const attack = actor.action === 'attack' && !actor.bladeClash && actor.attack
    let travel = 0, turn = 0
    if (attack) {
      const [depth, angle] = strokes[attack]
      const t = actor.phaseT
      const weight = actor.phase === 'windup' ? -.39 * smooth(t) :
        actor.phase === 'active' ? 1.39 * smooth(t / .72) - .39 :
        1 - smooth((t - .03) / .84)
      travel = weight * depth
      turn = weight * angle
    }
    const damping = blend(attack ? 32 : 29, dt)
    this.drive = lerp(this.drive, travel, damping)
    this.bank = lerp(this.bank, turn, damping)
  }

  private lens(fov: number) {
    if (Math.abs(this.camera.fov - fov) < 0.01) return
    this.camera.fov = fov
    this.camera.updateProjectionMatrix()
  }

  /** Returns depth along the title camera's axis, used by the focus pass. */
  portrait(time: number, army = false, pose?: Inspection, head?: Vector3) {
    const cam = this.camera
    const movement = this.prefs.shake / 100
    const arc = Math.sin(time * 0.15) * 0.045 * movement
    const fov = 40
    this.lens(fov)
    const zoom = pose?.zoom ?? 0
    const depth = lerp(army ? 2.55 : 1.84, zoom < 0 ? 3.42 : 1.09, Math.abs(zoom))
      + .07 * Math.sin(time * .215) * movement * (1 - Math.abs(zoom))
    const offset = 2 * Math.tan(fov * Math.PI / 360) * depth * cam.aspect
    const x = offset * (cam.aspect < 0.85 ? 0.13 : 0.22)
    // Follow the skull only as we move in. A forward lean can otherwise put
    // the face outside the viewport when rotating past the sword shoulder.
    const follow = Math.max(zoom, 0)
    const height = lerp(army ? 1.34 : 1.20, zoom < 0 ? .91 : (head?.y ?? 1.56) - .102, Math.abs(zoom))
      + (pose?.lift ?? 0) + Math.sin(time * .28) * .018 * movement
    this.focus.set((head?.x ?? 0) * follow, height, lerp(5, head?.z ?? 5, follow))
    cam.position.set(this.focus.x - x + Math.sin(arc) * depth, height, this.focus.z + depth)
    cam.rotation.set(0.024, arc, 0, 'YXZ')
    cam.updateMatrixWorld()
    return depth
  }

  update(dt: number, match: Match, outro = 0, player = match.player) {
    const cam = this.camera
    const { x: px, z: pz } = player
    const pov = this.isFirst && player.hp > 0
    const motion = this.prefs.shake / 100
    const scale = motion * (pov ? 0.7 : 1)
    const h = match.harvest
    if (match.citadel && match.status === 'victory') {
      const end = smooth(outro/1.35)
      const gap = Math.max(.01,Math.hypot(px-THRONE.x,pz-THRONE.z))
      const dx = (px-THRONE.x)/gap, dz = (pz-THRONE.z)/gap
      const arc = 1.08+.24*end
      const lead = Math.cos(arc)*4.35, side = Math.sin(arc)*4.35
      const focusY = (match.citadel.resolution === 'captured' ? .98 : .79) + .22*(1-end)
      this.lens(48)
      // Put both silhouettes to the right of the result sheet, even
      // when the last approach came from a side aisle.
      this.focus.set(THRONE.x+dx*1.59,focusY,THRONE.z+dz*1.59)
      cam.position.set(THRONE.x+dx*lead+dz*side,1.88+.32*end,THRONE.z+dz*lead-dx*side)
      cam.lookAt(this.focus)
      cam.updateMatrixWorld()
      return
    }
    if (h && match.status === 'victory') {
      const pull = smooth(outro / 3.6)
      this.lens(57)
      cam.position.set(11 + 16 * pull, 5.7 + 6 * pull, 16 + 13 * pull)
      this.focus.set(0, 8.6 - 5.3*pull, -21)
      cam.lookAt(this.focus)
      cam.rotation.z = Math.sin(outro * 33) * motion * .014 * (1 - pull)
      cam.updateMatrixWorld()
      return
    }
    this.followStrike(player, dt)
    if (this.wasFirst !== pov) {
      this.lookPitch = clamp(this.lookPitch + (pov ? first - stand : stand - first), -0.78, 0.55)
      this.wasFirst = pov
    }

    if (pov) {
      this.orbiting = false
      this.orbitYaw = this.orbitPitch = 0
    } else if (!this.orbiting) {
      this.orbitYaw *= Math.exp(-16 * dt)
      this.orbitPitch *= Math.exp(-16 * dt)
    }
    const yaw = this.yaw

    // Keep the crown about half a screen below the top edge. Move the lens up
    // on a shallow arc as opponents close, to see their hands over the hood.
    let nearest = 4.2
    for (const a of match.actors) {
      if (!liveOpponent(a)) continue
      const d = distance(a, player)
      if (d < nearest && Math.abs(signedAngle(bearing(player, a) - yaw)) < 1.25) nearest = d
    }
    const near = 1 - MathUtils.smoothstep(nearest, 1.05, 3.9)
    this.near = lerp(this.near, near, blend(near > this.near ? 8.5 : 4.1, dt))
    const run = Math.hypot(player.vx, player.vz)
    const roll = player.action === 'roll' ? Math.sin(Math.PI * player.progress) : 0
    const sand = player.action === 'burrow' ? Math.sin(Math.PI * player.progress) : 0
    const dead = player.hp <= 0 ? clamp(outro * 1.18) : 0
    const sprint = player.sprinting ? 1 : 0
    const rhythm = clamp(run / 6.5)
    this.stride += dt * (6.8 + 5.1 * rhythm)
    this.pace = lerp(this.pace, rhythm * (roll || sand || dead ? 0 : 1), blend(13, dt))
    this.tilt = lerp(this.tilt, sprint, blend(7, dt))
    // Lower the eye to the wake without steering the player's aim.
    this.crouch = lerp(this.crouch, (pov ? 0.57 : 0.48) * roll + (pov ? .92 : .76) * sand + dead * 1.05, blend(19, dt))

    this.phase += dt
    this.impact = Math.max(0, this.impact - 3.25 * dt)
    this.kick *= Math.exp(-17 * dt)
    this.kickSide *= Math.exp(-19 * dt)
    const shake = this.impact ** 2 * scale
    const bob = Math.sin(this.stride * 2) * this.pace * scale * (pov ? 0.012 : 0.017)
    const sway = Math.sin(this.stride) * this.pace * scale * 0.015
    const kick = this.kick * scale
    const aimPitch = this.pitch + kick * 0.055
    const pitch = pov ? aimPitch : clamp(aimPitch - 0.19 * this.near - 0.11 * dead, -1.22, .84)
    const rollZ = scale * (this.bank + this.kickSide * 0.029 + 0.043 * roll * Math.sin(player.moveYaw - yaw) + 0.003 * Math.sin(this.stride) * this.pace)
    // Lag only translation. A mouse turn pivots immediately around the rider.
    // Velocity in camera space bounds the lag during dashes and direction changes.
    const sin = Math.sin(yaw), cos = Math.cos(yaw)
    const sideways = cos * player.vx - sin * player.vz
    const forward = -sin * player.vx - cos * player.vz
    this.lateral = lerp(this.lateral, clamp(sideways, -5, 5), blend(12, dt))
    this.forward = lerp(this.forward, clamp(forward, -6, 7), blend(10, dt))
    const side = sway - (pov ? 0 : this.lateral * .029 * scale)
    const drive = this.drive * scale
    const reach = pov ? -0.045 - drive : 1.88 - drive + scale * (this.tilt * .16 + this.forward * .031)
      + .38 * roll + .71 * sand + dead * .82
    const depth = reach * Math.cos(pitch)
    const lift = .095 * (1 - MathUtils.smoothstep(nearest, .9, 1.57))
    this.lift = lerp(this.lift, lift, blend(10, dt))
    const clearance = pov ? 0 : this.lift
    const height = (pov ? 1.61 : 1.91) - this.crouch + bob + clearance
    const y = Math.max(0.18, height - Math.sin(pitch) * reach)
    const lensPitch = !pov && y === 0.18 ? Math.atan2(height - y, depth) : pitch

    this.focus.set(px, height, pz)
    cam.position.set(
      px + sin * depth + cos * side,
      y, pz + cos * depth - sin * side,
    )
    cam.rotation.set(
      lensPitch + shake * (0.014 * Math.sin(this.phase * 84) + 0.006 * Math.sin(this.phase * 137)),
      yaw + this.kickSide * 0.018 * scale + 0.018 * shake * Math.cos(this.phase * 73),
      rollZ - scale * this.lateral * 0.0023, 'YXZ',
    )
    this.lens((pov ? 70 : 56) + motion * (this.tilt * 5 + sand * 5 + roll * 1.4 + 2 * this.kick))
    if (h) {
      const factor = h.phase === 'ride' ? 1 : 1 - smooth((match.time - h.landedAt) / .62)
      if (factor > 0) {
        const recoil = Math.max(0, 1 - (RELOAD - h.reload) / .32) ** 2
        const high = rideHeight(match.time, h.landedAt)
        const span = pov ? -.04 : 4.36 + recoil * .24
        const mountedPitch = this.pitch - (pov ? first : stand) + .031 + recoil * .071 * motion
        cam.position.x = lerp(cam.position.x, px + sin * span, factor)
        cam.position.z = lerp(cam.position.z, pz + cos * span, factor)
        cam.position.y += high + factor * ((pov ? 1.55 : 2.76) - cam.position.y - span*Math.sin(mountedPitch))
        cam.rotation.x = lerp(cam.rotation.x, mountedPitch, factor)
        cam.rotation.z += factor * motion * (.012 * Math.cos(match.time * 3.5) - player.vx * .004)
        this.focus.y += high
        this.lens(lerp(cam.fov, pov ? 70 : 60, factor))
      }
      if (!pov) {
        const hit = cameraClearance(px,pz,cam.position.x-px,cam.position.z-pz)
        if (hit < 1) cam.position.lerp(this.focus, 1 - hit)
      }
    }
    const c = match.citadel
    if (c) {
      const m = c.mounts[0]
      const riding = saddle(m, match.time)
      const ground = dune(px,pz) + riding * crest(m, match.time)
      this.raised = lerp(this.raised, (c.launcher || c.guns[0]) ? 1 : 0, blend(6,dt))
      const hold = Math.max(riding, this.raised)
      if (hold > .001) {
        const gun = c.guns[0]
        const kick = gun ? (gun.kind==='machine' ? .21 : .06)*Math.max(0,1-(match.time-gun.fired)/.105)**2 :
          Math.max(0, 1 - (REARM - c.reload) / .32) ** 2
        const span = pov ? -.04 : 2.34 + 3.15*riding + kick*.28
        const offset = lerp(.18, .028, riding) - (pov ? first : stand)
        const raised = clamp(this.pitch + offset + motion*kick*.064, -1.29, 1.41)
        const target = (pov ? 1.6 : 2.08 + 1.025*riding) - this.crouch
        cam.position.x = lerp(cam.position.x, px + sin * span * Math.cos(raised), hold)
        cam.position.z = lerp(cam.position.z, pz + cos * span * Math.cos(raised), hold)
        cam.position.y = lerp(cam.position.y, target - span * Math.sin(raised), hold)
        cam.rotation.x = lerp(cam.rotation.x, raised, hold)
        cam.rotation.z += motion * riding * .014 * Math.sin(match.time * 3.5)
        this.lens(lerp(cam.fov, pov ? 70 : 59, hold))
      }
      if (!pov) {
        const clear = clearArm(px,pz,cam.position.x-px,cam.position.z-pz,c.brokenAt < 0)
        if (clear < 1) cam.position.lerp(this.focus, 1-clear)
      }
      this.focus.y += ground
      cam.position.y = Math.max(cam.position.y + ground, ground + .32, dune(cam.position.x,cam.position.z) + .4)
    }
    if (!c || (this.raised < .01 && !saddle(c.mounts[0],match.time))) {
      this.sightlines.apply(dt, cam, player, match.actors, this.prefs)
    }
    cam.updateMatrixWorld()
  }
}
