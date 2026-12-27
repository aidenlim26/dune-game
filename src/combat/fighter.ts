import type { Action, Actor, Attack, CombatEvent, Difficulty, Input, Kind, Phase, Rank } from '../shared.ts'
import { RADIUS, SAND_COOLDOWN, SAND_TRAVEL_TIME } from '../shared.ts'
import { clamp, heading, move, smooth } from './geometry.ts'
import { BODY_RADIUS, BURROW_COST, BURROW_TIME, CHARGE_TIME, MOVES, PARRY_WINDOW, ROLE,
  ROLL_COST, ROLL_TIME, SKILL } from './moves.ts'

const HOLD_TO_TRAVEL = .14
const SURFACE_TIME = .25
type SandExit = Extract<Actor['sand'], { phase: 'surface' }>['exit']

export type Notify = (event: CombatEvent) => void
interface StrikeOptions {
  holdCut?: boolean
  additionalWarning?: number
  sprint?: boolean
  inside?: boolean
}

/** Extend the part of a held attack still to come. Changing its duration
 * must not move the animation backward at the transition to a heavy. */
function attackProgress(elapsed: number, duration: number, atCharge: number) {
  if (!atCharge) return elapsed / duration
  return atCharge + (1 - atCharge) * (elapsed - CHARGE_TIME) / (duration - CHARGE_TIME)
}

/** Animation, collision and AI all use this one action clock. */
export class Fighter implements Actor {
  readonly rank?: Rank
  readonly force: number
  drill?: number
  level?: number
  hp: number
  readonly maxHp: number
  readonly maxStamina: number
  stamina: number
  vx = 0
  vz = 0
  action: Action = 'idle'
  attack: Attack | null = null
  elapsed = 0
  progress = 0
  phase: Phase = 'none'
  phaseT = 0
  drawIn = 0
  inside = false
  binding = false
  private plantedYaw?: number
  private carry = 0
  moveYaw = 0
  hitYaw = 0
  hitAge = 10
  hitPower = 0
  hitAttack?: Attack
  fallMotion?: Actor['fallMotion']
  sprinting = false
  sandCooldown = 0
  sand?: Actor['sand']
  private sandPress?: { exit: 'rise' | 'roll'; until: number }
  riposte = 0
  private blockRecovery = 0
  highGuard = false
  private watchedId = -1
  private watchedSwing = -1
  private catchAt = 0
  // Time the blade was visible on the false line before a thrust.
  bait = 0
  guardIntercept?: Actor['guardIntercept']
  bladeClash?: Actor['bladeClash']

  readonly contacted = new Set<number>()
  deflected = false
  previousBlade: number | null = null
  sequence = 0
  counter = false
  driving = false
  consecutiveHits = 0
  private redirected = false
  private walkX = 0
  private walkZ = 0
  private wishX = 0
  private wishZ = 0
  private pushX = 0
  private pushZ = 0
  private oldX = 0
  private oldZ = 0
  private rootTravel = 0
  private travelDistance = 0
  private exitYaw = 0
  private duration = 0
  private preparation = 0
  private charging = false
  private regenDelay = 0
  private parryDelay = 0
  private timedGuard = false
  private combo = 0
  private nextBackcut = false
  private windupAtCharge = 0
  private progressAtCharge = 0

  constructor(
    readonly id: number, readonly kind: Kind, public x: number, public z: number,
    public yaw: number, readonly difficulty: Difficulty, private readonly emit: Notify,
    soldier?: { rank: Rank; hp: number; force: number }, health?: number,
    private readonly boundary?: (fighter: Fighter) => void,
    readonly rival = false,
  ) {
    this.rank = soldier?.rank
    this.force = soldier?.force ?? 1
    this.maxHp = health ?? soldier?.hp ?? Math.round(ROLE[kind].hp * (kind === 'rider' ? 1 : SKILL[difficulty].hp))
    this.hp = this.maxHp
    this.maxStamina = (id === 0 || rival) && kind === 'rider' ? 300 : 100
    this.stamina = this.maxStamina
    this.moveYaw = yaw
  }

  get planted() { return this.plantedYaw !== undefined }

  get ready() {
    return this.action === 'idle' || (this.action === 'guard' && !this.blockRecovery && !this.binding)
  }

  get parrying() {
    return this.action === 'guard' && this.timedGuard && this.elapsed >= this.catchAt &&
      this.elapsed <= this.catchAt + (this.binding ? .245 : PARRY_WINDOW)
  }

  get submerged() {
    return this.action === 'burrow' && this.elapsed >= 0.09
  }

  get evading() {
    return this.submerged || (this.attack === 'rise' && this.elapsed < 0.08) ||
      (this.action === 'roll' && this.elapsed >= 0.07 && this.elapsed <= 0.38)
  }

  get leavesOpening() {
    return this.action === 'attack' && this.phase === 'recover' && this.phaseT < 0.6
  }

  get releaseIn() {
    return this.preparation - this.elapsed
  }

  get canFeint() {
    return this.phase === 'windup' && this.phaseT < 0.70 && this.attack !== 'rise'
  }

  get mobileStrike() {
    return this.attack === 'cut' || this.attack === 'backcut' ||
      this.attack === 'reverse' || this.attack === 'sweep'
  }

  canRedirect(request: Attack) {
    const initial = this.attack === 'backcut' ? 'cut' : this.attack
    return this.canFeint && !this.redirected && !this.counter && request !== initial &&
      (initial === 'cut' || initial === 'thrust' || initial === 'overhead' ||
        initial === 'sweep' || initial === 'collar') &&
      (request === 'cut' || request === 'thrust' || request === 'overhead' ||
        request === 'sweep' || request === 'reverse' || request === 'collar')
  }

  private enter(action: Action, duration = 0) {
    this.sand = undefined
    this.sandPress = undefined
    this.plantedYaw = undefined
    this.inside = this.binding = false
    this.blockRecovery = 0
    this.highGuard = false
    this.catchAt = this.bait = 0
    this.action = action
    this.elapsed = 0
    this.duration = duration
    this.progress = 0
    this.attack = null
    this.phase = 'none'
    this.phaseT = 0
    this.rootTravel = 0
    this.sprinting = false
    this.counter = false
    this.driving = false
    this.guardIntercept = this.bladeClash = undefined
    if (action === 'slip' || action === 'roll' || action === 'burrow' || action === 'dead' || action === 'stagger') {
      this.walkX = this.walkZ = this.wishX = this.wishZ = 0
      this.riposte = this.combo = 0
    }
  }

  guard(raise: boolean, timed = true, catchAfter = 0) {
    if (raise && this.action !== 'guard' && this.stamina >= 3) {
      this.enter('guard')
      this.catchAt = catchAfter
      this.timedGuard = timed && this.parryDelay <= 0
      if (this.timedGuard) this.parryDelay = 0.44
    } else if (!raise && this.action === 'guard') {
      this.enter('idle')
    }
  }

  /** A held guard absorbs the impact. The wrist must settle before
   * striking back. Only a timed deflection earns a free fast attack. */
  absorb(pressure: number) {
    this.riposte = 0
    this.blockRecovery = .10 + Math.min(.09, pressure * .0016)
  }

  /** Commit to the visible high line. Only the same fighter's immediate
   * change of line can slip underneath. Other blades still meet the guard. */
  coverHigh(source: Fighter, timed: boolean) {
    this.guard(true, timed)
    if (this.action !== 'guard') return
    this.highGuard = true
    this.watchedId = source.id
    this.watchedSwing = source.sequence - Number(source.bait > 0)
    this.catchAt = Math.max(0, source.releaseIn - 0.04)
  }

  drawnBy(source: Fighter) {
    return this.highGuard && this.watchedId === source.id &&
      this.watchedSwing + 1 === source.sequence && source.bait > 0
  }

  spend(cost: number, delay = 0.46) {
    this.stamina = Math.max(0, this.stamina - cost)
    this.regenDelay = Math.max(this.regenDelay, delay)
  }

  windup(attack: Attack) {
    const base = MOVES[attack].windup
    return this.kind === 'rider' ? base :
      (Math.max(.22,base) + ROLE[this.kind].tell) * SKILL[this.difficulty].tell
  }

  /** A click commits on press, changing into a heavy only if held continuously. */
  strike(request: Attack, options: StrikeOptions = {}) {
    const backswing = request === 'cut' && this.combo > 0 && this.nextBackcut
    const attack = backswing ? 'backcut' : request
    const data = MOVES[attack]
    const inside = !!options.inside && attack === 'reverse'
    const quick = this.riposte > 0 && attack !== 'kick' && attack !== 'rise'
    const chain = this.phase === 'recover'
    const forwardSpeed = -Math.sin(this.yaw) * this.vx - Math.cos(this.yaw) * this.vz
    const drive = request === 'thrust' && options.sprint === true && this.action === 'idle' &&
      !quick && forwardSpeed > 4.8 && this.stamina >= data.cost + 6
    const tell = this.windup(attack) + (this.kind==='rider' ? 0 : options.additionalWarning ?? 0)
    this.preparation = (inside ? .178 : tell) * (quick ? 0.62 : chain ? 0.87 : 1)
    this.charging = options.holdCut === true && !quick && request === 'cut'
    // Chaining shortens the windup. A held follow-up must still be able to
    // enter its charged pose before the blade can inflict any damage.
    if (this.charging) this.preparation = Math.max(this.preparation, CHARGE_TIME + 0.02)
    this.redirected = this.phase === 'windup'
    const bait = this.redirected && request === 'thrust' && this.elapsed >= .067 &&
      (this.attack === 'cut' || this.attack === 'backcut' || this.attack === 'overhead')
    const shown = bait ? this.elapsed : 0
    this.enter('attack', this.preparation + data.active + data.recover)
    this.bait = shown
    this.inside = inside
    this.attack = attack
    this.phase = 'windup'
    this.previousBlade = null
    this.counter = quick
    this.driving = drive
    this.windupAtCharge = this.progressAtCharge = 0
    this.nextBackcut = attack === 'cut' || attack === 'collar' || attack === 'sweep'
    this.combo = 1.04
    this.contacted.clear()
    this.drawIn = 0
    this.deflected = false
    this.sequence++
    this.spend(quick ? 0 : inside ? 15 : data.cost + (drive ? 6 : 0))
    this.riposte = 0
    this.emit({
      type: 'windup', source: this.id, x: this.x, z: this.z, yaw: this.yaw,
      attack, riposte: quick,
    })
  }

  // A failed wrist check leaves both hands out of position.
  bind() {
    this.enter('guard')
    this.binding = this.timedGuard = true
    this.catchAt = .032
    this.parryDelay = .55
    this.riposte = 0
    this.spend(22, .61)
  }

  slip(yaw: number) {
    this.enter('slip', .26)
    this.moveYaw = yaw
    this.spend(12, .48)
  }

  roll(yaw: number) {
    const fromSand = this.sand?.phase === 'surface'
    this.enter('roll', ROLL_TIME)
    this.moveYaw = yaw
    this.travelDistance = 2.66
    if (!fromSand) this.spend(ROLL_COST, 0.66)
    this.emit({ type: 'roll', source: this.id, x: this.x, z: this.z, yaw })
  }

  burrow(yaw: number, distance: number, exitYaw = yaw) {
    this.enter('burrow', BURROW_TIME)
    this.sand = { phase: 'dive' }
    this.moveYaw = yaw
    this.exitYaw = exitYaw
    this.travelDistance = distance
    this.sandCooldown = SAND_COOLDOWN
    this.spend(BURROW_COST, 0.8)
    this.emit({ type: 'burrow', source: this.id, x: this.x, z: this.z, yaw })
  }

  private surface(exit: SandExit) {
    this.sand = { phase: 'surface', exit }
    this.duration = Math.max(this.elapsed, BURROW_TIME / 2) + SURFACE_TIME
  }

  /** The initial dive is shared by quick ambushes and held travel. The
   * first sustained hold hands steering to the rider until they surface. */
  guideSand(input: Input) {
    if (!this.sand) return false
    if (this.sand.phase === 'dive') {
      if (!input.holdBurrow) {
        this.sand = undefined
        return false
      }
      if (this.elapsed < HOLD_TO_TRAVEL) return false
      this.sand = { phase: 'travel', remaining: SAND_TRAVEL_TIME }
    }
    this.yaw = input.yaw
    // Once a quiet landing is visible, queue the next ordinary command.
    if (this.sand.phase === 'surface' && this.sand.exit === 'quiet' && this.progress >= .71) return false
    const dir = move(input.right, input.forward, input.yaw)
    const moving = dir.x !== 0 || dir.z !== 0
    const press = input.evade ? 'roll' : input.cut || input.sweep ? 'rise' : null
    if (press) this.sandPress = { exit: press, until: this.elapsed + .13 }
    if (moving) this.moveYaw = heading(dir.x, dir.z)
    else if (this.sand.phase === 'travel' && input.holdBurrow) this.moveYaw = input.yaw

    if (this.sand.phase === 'travel') {
      if (input.holdBurrow && this.sand.remaining > 0) {
        // Reuse the walking acceleration so changes of direction arc and
        // reversing brakes through zero. Without WASD, follow the lens.
        this.velocity(-8.4 * Math.sin(this.moveYaw), -8.4 * Math.cos(this.moveYaw))
        return true
      }
      const exit = this.sandPress && this.sandPress.until >= this.elapsed ? this.sandPress.exit :
        input.holdEvade ? 'roll' : input.holdCut ? 'rise' : 'quiet'
      this.surface(exit)
    } else if (this.sand.exit === 'quiet' && press) {
      // Accept either order of release and click while still out of sight.
      this.sand.exit = press
    }
    return true
  }

  stagger(duration: number) {
    this.enter('stagger', duration)
    this.regenDelay = duration + 0.12
  }

  die(attack?: Attack) {
    if (attack) this.fallMotion = { vx: this.vx, vz: this.vz, attack }
    this.enter('dead', 1.18)
    this.hp = 0
  }

  private travel(yaw: number, distance: number) {
    const step = distance - this.rootTravel
    this.rootTravel = distance
    this.x -= step * Math.sin(yaw)
    this.z -= step * Math.cos(yaw)
  }

  // The stride lands at full extension. Keep a possible charge planted until
  // the hold decision so switching to heavy can never move the root backward.
  private strideAt(seconds: number) {
    if (this.inside) return .075 * smooth(seconds / this.preparation)
    const data = MOVES[this.attack!]
    // Step through the small gap opened by the clash. A thrust already has
    // a full-length lunge and must not stack it with this counterstep.
    const counterstep = this.counter && data.sweep ? 0.14 : 0
    const start = Math.max(this.preparation * (this.driving ? 0.38 : 0.72),
      this.charging ? CHARGE_TIME : 0)
    const end = this.preparation + data.active * 0.45
    return (data.lunge + (this.driving ? 0.42 : counterstep)) * smooth((seconds - start) / (end - start))
  }

  /** Short horizon pose prediction for a raised guard. Current movement
   * persists, impulses decay, and the attacker's committed lunge continues.
   * This estimate never changes intent, position, or the outcome of a hit. */
  forecast(dt: number) {
    const stride = this.attack ? Math.max(0, this.strideAt(this.elapsed + dt) - this.rootTravel) : 0
    const push = (1 - Math.exp(-11 * dt)) / 11
    return {
      x: this.x + this.walkX * dt + this.pushX * push - stride * Math.sin(this.plantedYaw ?? this.yaw),
      z: this.z + this.walkZ * dt + this.pushZ * push - stride * Math.cos(this.plantedYaw ?? this.yaw),
    }
  }

  private release(holdCut: boolean, live: boolean) {
    const old = MOVES[this.attack!]
    if (this.charging && !holdCut) this.charging = false
    if (this.charging && this.elapsed >= CHARGE_TIME) {
      this.charging = false
      const extra = MOVES.heavy.cost - old.cost
      if (this.stamina >= extra) {
        this.spend(extra)
        this.windupAtCharge = CHARGE_TIME / this.preparation
        this.progressAtCharge = CHARGE_TIME / this.duration
        this.preparation = MOVES.heavy.windup
        this.duration = this.preparation + MOVES.heavy.active + MOVES.heavy.recover
        this.attack = 'heavy'
        this.nextBackcut = true
      }
    }
    const data = MOVES[this.attack!]
    if (this.elapsed >= this.duration) {
      this.enter('idle')
      return
    }
    const t = this.elapsed - this.preparation
    if (t < 0) {
      this.phaseT = attackProgress(this.elapsed, this.preparation, this.windupAtCharge)
    } else if (t < data.active) {
      if (this.phase === 'windup' && live) {
        this.emit({
          type: 'swing', source: this.id, x: this.x, z: this.z, yaw: this.yaw,
          attack: this.attack!, riposte: this.counter,
        })
      }
      this.phase = 'active'
      this.phaseT = t / data.active
    } else {
      this.phase = 'recover'
      this.phaseT = (t - data.active) / data.recover
    }
    this.progress = attackProgress(this.elapsed, this.duration, this.progressAtCharge)
    // Plant the lead boot before extension. The point can turn slightly
    // but a mouse flick cannot redirect the committed step.
    if (this.phase === 'recover' && this.phaseT >= .32) this.plantedYaw = undefined
    else if (this.elapsed >= this.preparation * (this.driving ? .38 : .70) &&
        (this.attack === 'thrust' || this.attack === 'heavy' || this.attack === 'overhead')) {
      if (!this.planted) {
        this.plantedYaw = this.yaw
        this.carry = clamp(-this.walkX * Math.sin(this.yaw) - this.walkZ * Math.cos(this.yaw), 0, 2.8)
      }
    }
    const stride = this.strideAt(this.elapsed)
    if (!this.deflected && stride > this.rootTravel) this.travel(this.plantedYaw ?? this.yaw, stride)
  }

  /** Start a step by advancing the old action, then accept new intents. */
  begin(dt: number, holdCut: boolean, live: boolean) {
    this.oldX = this.x
    this.oldZ = this.z
    this.wishX = this.wishZ = 0
    this.sprinting = false
    this.elapsed += dt
    this.hitAge += dt
    if (this.hitAge >= 1) this.consecutiveHits = 0
    this.blockRecovery = Math.max(0, this.blockRecovery - dt)
    this.riposte = Math.max(0, this.riposte - dt)
    this.sandCooldown = Math.max(0, this.sandCooldown - dt)
    this.regenDelay = Math.max(0, this.regenDelay - dt)
    this.parryDelay = Math.max(0, this.parryDelay - dt)
    this.combo = Math.max(0, this.combo - dt)
    if (live && this.regenDelay <= 0 && this.ready) {
      // The rider can keep moving three times as long. Catching one's breath
      // still refills the bar in the same time. A held guard keeps its cost.
      const regen = this.action === 'guard' ? 4 : this.maxStamina * .26
      this.stamina = Math.min(this.maxStamina, this.stamina + regen * dt)
    }
    if (this.action === 'attack') {
      this.release(holdCut, live)
      return
    }
    if (this.binding && this.elapsed >= .28) this.stagger(.235)
    if (this.duration === 0) return
    if (this.sand?.phase === 'travel') {
      this.sand.remaining = Math.max(0, this.sand.remaining - dt)
      if (!live) this.surface('quiet')
    }
    this.progress = clamp(this.elapsed / this.duration)
    if (this.action === 'dead') return
    if (this.action === 'slip') this.travel(this.moveYaw, 1.06 * smooth(this.progress))
    if (this.action === 'roll') {
      this.travel(this.moveYaw, this.travelDistance * smooth(this.progress))
    } else if (this.action === 'burrow') {
      if (this.sand?.phase === 'travel' || this.sand?.phase === 'surface') {
        // Keep clearance, camera and rig on the same monotone clock. The
        // middle pose can last until release without pushing opponents away.
        this.progress = Math.min(.5, this.elapsed / BURROW_TIME)
        if (this.sand.phase === 'surface') {
          this.progress += .5 * clamp(1 + (this.elapsed - this.duration) / SURFACE_TIME)
        }
      } else this.travel(this.moveYaw, this.travelDistance * smooth((this.progress - 0.15) / 0.76))
    }
    if (this.progress < 1) return
    if (this.action === 'burrow' && live) {
      const exit = this.sand?.phase === 'surface' ? this.sand.exit : 'rise'
      if (exit === 'quiet') this.enter('idle')
      else if (exit === 'roll') this.roll(this.moveYaw)
      else {
        if (this.sand?.phase !== 'surface') this.yaw = this.exitYaw
        this.emit({ type: 'emerge', source: this.id, x: this.x, z: this.z, yaw: this.yaw })
        this.strike('rise')
      }
    } else {
      this.enter('idle')
    }
  }

  velocity(x: number, z: number) {
    if (this.plantedYaw !== undefined) {
      // Carry only the momentum already behind the blade. Brake on landing.
      const speed = this.carry * (1 - smooth(-this.releaseIn / MOVES[this.attack!].active))
      this.wishX = -Math.sin(this.plantedYaw) * speed
      this.wishZ = -Math.cos(this.plantedYaw) * speed
    } else {
      this.wishX = x
      this.wishZ = z
    }
  }

  impulse(yaw: number, speed: number, power: number, attack?: Attack) {
    this.hitAttack = attack
    this.bladeClash = undefined
    this.hitYaw = yaw
    this.hitAge = 0
    this.hitPower = power
    this.pushX -= speed * Math.sin(yaw)
    this.pushZ -= speed * Math.cos(yaw)
  }

  integrate(dt: number) {
    const follow = 1 - Math.exp(-(this.action === 'attack' ? 27 : 18) * dt)
    this.walkX += (this.wishX - this.walkX) * follow
    this.walkZ += (this.wishZ - this.walkZ) * follow
    const drag = 11
    const dragFactor = Math.exp(-drag * dt)
    this.x += this.walkX * dt + this.pushX * (1 - dragFactor) / drag
    this.z += this.walkZ * dt + this.pushZ * (1 - dragFactor) / drag
    this.pushX *= dragFactor
    this.pushZ *= dragFactor
    this.constrain()
  }

  constrain() {
    if (this.boundary) return this.boundary(this)
    const distance = Math.hypot(this.x, this.z)
    const limit = RADIUS - BODY_RADIUS
    if (distance > limit) {
      this.x *= limit / distance
      this.z *= limit / distance
    }
  }

  approach(nx: number, nz: number) {
    return Math.max(0, (this.x - this.oldX) * nx + (this.z - this.oldZ) * nz)
  }

  measure(dt: number) {
    // Measure actual displacement after wall/body contacts to avoid foot
    // skating when running into a wall or pushing against a stronger fighter.
    this.vx = (this.x - this.oldX) / dt
    this.vz = (this.z - this.oldZ) / dt
  }
}
