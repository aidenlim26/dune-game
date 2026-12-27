import type { Input } from '../shared.ts'
import { opposed, STEP } from '../shared.ts'
import type { Fighter, Notify } from './fighter.ts'
import { clamp, heading, move, offset, signedAngle, steer } from './geometry.ts'
import { BURROW_COST, MOVES, ROLE, ROLL_COST } from './moves.ts'

type Request = 'inside' | 'bind' | 'slip' | 'cut' | 'reverse' | 'sweep' | 'collar' | 'thrust' | 'overhead' | 'kick' | 'roll' | 'burrow'

function command(input: Input): Request | null {
  if (input.slip) return 'slip'
  if (input.bind) return 'bind'
  if (input.inside) return 'inside'
  if (input.evade) return 'roll'
  if (input.burrow) return 'burrow'
  if (input.kick) return 'kick'
  if (input.reverse) return 'reverse'
  if (input.collar) return 'collar'
  if (input.sweep) return 'sweep'
  if (input.thrust) return 'thrust'
  if (input.overhead) return 'overhead'
  return input.cut ? 'cut' : null
}

// Pick a landing point once when diving, so a moving enemy can escape the
// attack. The dash still works as an escape if no enemy is in the aim cone.
function dive(player: Fighter, actors: Fighter[], input: Input) {
  const { yaw } = input
  let target: Fighter | undefined
  let best = Infinity
  for (const other of actors) {
    if (!opposed(player, other) || other.hp <= 0) continue
    const dx = other.x - player.x
    const dz = other.z - player.z
    const range = Math.hypot(dx, dz)
    const aim = heading(dx, dz)
    const angle = Math.abs(signedAngle(aim - yaw))
    const score = angle + range * 0.035
    const cone = 0.65 + 0.68 * clamp((2.1 - range) / 1.2)
    if (angle <= cone && range <= 7.4 && score < best) {
      best = score
      target = other
    }
  }
  if (!target) return player.burrow(yaw, 5.6)
  const dx = target.x - player.x
  const dz = target.z - player.z
  const range = Math.hypot(dx, dz)
  if (range >= 2) return player.burrow(heading(dx, dz), range - 1.79)

  // Already inside blade range: slide off the attack line instead of simply
  // hiding in place. A/D selects the side against an opponent straight ahead.
  const right = dx * Math.cos(yaw) - dz * Math.sin(yaw)
  const forward = -dx * Math.sin(yaw) - dz * Math.cos(yaw)
  const side = Math.abs(right) > 0.25 ? Math.sign(right) : input.right || 1
  const delta = offset(side * 0.54, clamp(forward - 1.33, -0.75, 0.48), yaw)
  player.burrow(heading(delta.x, delta.z), Math.hypot(delta.x, delta.z),
    heading(dx - delta.x, dz - delta.z))
}

/** Exactly one pending edge. Later button presses replace earlier ones. */
export class Controller {
  private queued: Request | 'guard' | null = null
  private buffer = 0
  private held = false
  private guarded = false
  private sprintLocked = false

  constructor(private readonly emit: Notify) {}

  private execute(player: Fighter, actors: Fighter[], input: Input, action: Request) {
    const cost = action === 'slip' ? 12 : action === 'bind' ? 22 : action === 'inside' ? (player.riposte > 0 ? 0 : 15) :
      action === 'roll' ? ROLL_COST : action === 'burrow' ? BURROW_COST :
      player.riposte > 0 && action !== 'kick' ? 0 : MOVES[action].cost
    if (action === 'burrow' && player.sandCooldown > 0) return
    if (player.stamina < cost) {
      this.emit({ type: 'exhausted', source: player.id, x: player.x, z: player.z, yaw: player.yaw })
      return
    }
    if (action === 'slip') {
      const dir = move(input.right || (input.forward ? 0 : -1), input.forward, input.yaw)
      player.slip(heading(dir.x, dir.z))
    } else if (action === 'bind') player.bind()
    else if (action === 'inside') player.strike('reverse', { inside: true })
    else if (action === 'roll') {
      const dir = move(input.right, input.forward, input.yaw)
      const angle = dir.x || dir.z ? heading(dir.x, dir.z) : (input.yaw) + Math.PI
      player.roll(angle)
    } else if (action === 'burrow') {
      dive(player, actors, input)
    } else {
      player.strike(action, { holdCut: this.held, sprint: input.sprint && input.forward > 0 })
    }
  }

  tick(dt: number, input: Input, player: Fighter, actors: Fighter[]) {
    if (player.sand && player.guideSand(input)) {
      // The exit chord belongs to this dive. It cannot become a second
      // attack, even if an interruption returns control early.
      this.queued = null
      this.guarded = input.guard
      return
    }
    this.buffer -= dt
    if (this.buffer <= 0) this.queued = null
    const press = command(input)
    const guardPressed = !this.guarded && input.guard
    this.guarded = input.guard
    if (guardPressed) {
      this.queued = 'guard'
      this.buffer = 0.105
    }
    if (press) {
      this.queued = press
      this.buffer = press === 'roll' ? 0.19 : 0.235
      // A follow-up clicked during hit-stop survives until the first legal
      // combo tick, including the longer recovery of a charged swing.
      if (player.attack && player.phase === 'active' && player.contacted.size) {
        const move = MOVES[player.attack]
        const grip = player.attack === 'reverse' && (press === 'reverse' || press === 'inside')
        const untilCombo = move.active * (1 - player.phaseT) + move.recover * (grip ? 1 : .46)
        this.buffer = Math.max(this.buffer, untilCombo + STEP)
      }
      this.held = press === 'cut' && input.holdCut
    } else if (!input.holdCut) {
      this.held = false
    }

    // A free view responds directly. Only the blade is turn-limited during
    // release, so dragging the mouse can steer but cannot hit a full circle.
    if (player.action === 'attack') {
      const speed = player.planted ? 1.5 : player.phase === 'active' ? (player.mobileStrike ? 6.1 : 4.8) :
        player.phase === 'windup' ? 10 : 18
      player.yaw = steer(player.yaw, input.yaw, dt * speed)
    } else if (player.action !== 'roll' && player.action !== 'burrow') {
      player.yaw = input.yaw
    }

    const recover = player.phase === 'recover'
    const next = this.queued
    const stepOut = next === 'slip' || next === 'roll' || next === 'burrow'
    const guardTap = next === 'guard'
    const feint = next && next !== 'guard' && (next === 'slip' || next === 'roll' || next === 'burrow'
      ? player.canFeint : next !== 'bind' && next !== 'inside' && player.canRedirect(next))
    // Missing the descending cut leaves the arm low. Guard and footwork
    // stay available even when another attack would be too early.
    const missed = player.attack === 'overhead' && !player.contacted.size
    // The short reverse draw cannot get another arc for free. Let the
    // wrist reset fully, or turn the return path into a different attack.
    const resetGrip = (next === 'reverse' || next === 'inside') && player.attack === 'reverse'
    const canAct = player.ready || feint || (recover && !resetGrip &&
      player.phaseT >= (stepOut ? 0.4 : missed ? 0.91 : 0.46))
    if (next && next !== 'guard' && canAct) {
      this.execute(player, actors, input, next)
      this.queued = null
    } else if (player.ready || (guardTap && player.canFeint) ||
        (recover && player.phaseT >= .64 && (guardTap || (input.guard && player.attack !== 'reverse')))) {
      // A held button restores ordinary guard. Only a new tap can start
      // a parry or interrupt the reverse grip reset to defend early.
      player.guard(input.guard || player.parrying || guardTap, guardTap)
      if (guardTap) this.queued = null
    }

    if (!player.ready && player.action !== 'attack') return
    const dir = move(input.right, input.forward, input.yaw)
    const moving = Math.hypot(dir.x, dir.z) > 0.1
    if (player.stamina >= 15 || !input.sprint) this.sprintLocked = false
    if (player.stamina <= 0) this.sprintLocked = true
    let speed = ROLE.rider.speed
    if (player.action === 'guard') {
      speed = 2.30
    } else if (player.action === 'attack') {
      const mobile = player.mobileStrike
      if (player.phase === 'recover') speed *= mobile ? 0.59 + player.phaseT * 0.37 : 0.45 + player.phaseT * 0.5
      else if (player.phase === 'windup') speed *= mobile ? 0.82 : 0.66
      else speed *= mobile ? 0.50 : 0.33
    } else if (input.sprint && moving && !this.sprintLocked) {
      speed = 7.15
      player.sprinting = true
      player.spend(12 * dt, 0.35)
    }
    // Small backpedal penalty, applied to the whole vector after normalization.
    speed *= 1 + clamp(input.forward, -1, 0) * 0.09
    player.velocity(dir.x * speed, dir.z * speed)
  }
}
