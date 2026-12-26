import { RADIUS, type Support } from '../shared.ts'
import type { Fighter } from './fighter.ts'
import { clamp } from './geometry.ts'
import { BODY_RADIUS, ROLE, SKILL } from './moves.ts'
import type { Order } from './orders.ts'

// Inside this distance Soldier takes over footwork against a named opponent.
const CLOSE = 2.85
const distance = (a: Fighter, b: Fighter) => Math.hypot(a.x - b.x, a.z - b.z)

class Post {
  readonly order: Order
  readonly lane: number
  readonly pace: number
  readonly side: number
  readonly wing: boolean
  readonly initiative: number
  engaged = false
  claimedByPlayer = false
  claims = 0
  slot = 0
  // Preserve the assigned opponent while a reserve steps out of close combat.
  mark?: Post
  sequence = 0
  lastTurn = -Infinity

  // Each defender has a separate opening. A change of opponent cannot
  // clear it and a thrust across the field cannot close it.
  turn?: Post
  until = 0
  clearAt = 0
  next?: Post
  score = Infinity
  busy = false

  constructor(readonly f: Fighter, front: number, random: () => number) {
    const rear = Math.abs(f.z - front) > 0.8
    const width = Math.abs(f.x)
    this.side = Math.sign(f.x) || (random() < 0.5 ? -1 : 1)
    this.initiative = random()
    this.wing = f.kind === 'captain' ? width > 3 || rear :
      f.kind === 'rider' && (width > 5 || (rear && this.initiative > 0.52))
    // The Legion keeps files. Ash leads with the centre. Court wings
    // bend around the outside, with riders breaking out in loose pairs.
    const spread = this.wing ? (f.kind === 'captain' ? 2.5 : 1.35) :
      f.kind === 'heavy' ? -Math.min(width * 0.12, 0.65) : 0
    this.lane = f.x + spread * this.side
    this.pace = f.kind === 'guard' ? 2.72 :
      f.kind === 'heavy' ? 3.07 - Math.min(width * 0.08, 0.6) :
      f.kind === 'captain' ? (this.wing ? 4.1 : 3.18) : 3.38 + 0.82 * this.initiative
    this.order = { target: null, x: f.x, z: f.z, speed: 0, mayAttack: false, advancing: false, flank: false }
  }
}

/** Plan on a slower cadence, but check deaths, attack windows and
 * destinations on every physics step. Only Soldier steers a fighter. */
export class Formation {
  private readonly riders: Post[]
  private readonly army: Post[]
  private readonly posts: Post[]
  private readonly byId: Post[] = []
  private intercept?: Post
  private review = 0
  private alive = 0

  constructor(actors: Fighter[], random: () => number,
    private readonly available?: (f: Fighter, rider: Fighter) => boolean) {
    const riders = actors.filter(f => f.kind === 'rider').sort((a, b) => a.z - b.z)
    const army = actors.filter(f => f.kind !== 'rider').sort((a, b) => b.z - a.z)
    this.riders = riders.map(f => new Post(f, riders[0].z, random))
    this.army = army.map(f => new Post(f, army[0].z, random))
    this.posts = [...this.riders, ...this.army]
    for (const p of this.posts) this.byId[p.f.id] = p
  }

  order(fighter: Fighter): Order {
    return this.byId[fighter.id].order
  }

  /** Cover a breach before distributing the other duels. A running rider
   * is audible nearby. A quiet flanker can still approach from behind.
   * Existing swings keep their original mark through the whole release. */
  private coverPlayer() {
    const rider = this.byId[0]
    this.intercept = undefined
    if (!rider || !rider.f.hp || rider.f.submerged || rider.claims) return
    const p = rider.f
    const audible = p.sprinting || p.attack || Math.hypot(p.vx, p.vz) > 3
    let best = Infinity
    for (const post of this.army) {
      const { f } = post
      if (!f.ready || this.available?.(f, p) === false) continue
      const d = distance(f, p)
      if (d > 6.5) continue
      const tracking = post.mark === rider
      const facing = -(p.x - f.x) * Math.sin(f.yaw) - (p.z - f.z) * Math.cos(f.yaw)
      const hearing = audible ? (f.difficulty === 'legend' ? 5 : 3.65) : 1.9
      if (!tracking && d > hearing && facing < .15 * d) continue
      const score = d - (tracking ? 1.25 : 0) - (f.rank ?? 0) * .16 + (facing < 0 ? .5 : 0)
      if (score < best) { best = score; this.intercept = post }
    }
    if (this.intercept) {
      this.intercept.mark = rider
      this.intercept.slot = rider.claims++
    }
  }

  private assign(team: Post[], foes: Post[], support?: Support) {
    for (const foe of foes) {
      foe.claims = 0
      foe.claimedByPlayer = false
    }
    // Reserve committed attacks before assigning anyone else. Include
    // the player's close opponent for spacing, never issue player input.
    for (const p of team) {
      const { f, mark } = p
      if (f.hp <= 0) continue
      if (f.id === 0) {
        let closest: Post | undefined
        let best = p.engaged ? 2.35 : 12
        for (const foe of foes) {
          if (foe.f.hp <= 0) continue
          const d = distance(f, foe.f)
          if (d < best) { best = d; closest = foe }
        }
        if (closest) {
          if (best < 3.55) p.engaged = true
          closest.claimedByPlayer = best < 2.35
          closest.claims++
        }
      } else if (mark && (f.action === 'attack' || f.action === 'burrow')) {
        p.slot = mark.claims++
      }
    }
    if (team === this.army) this.coverPlayer()
    // A call changes the rider's assignment. It never interrupts an attack
    // or grants a second simultaneous strike against a staggered enemy.
    if (support) {
      const ally = this.byId[support.ally], foe = this.byId[support.enemy]
      if (ally.f.ready && foe.f.hp > 0) {
        ally.mark = foe
        ally.slot = foe.claims++
      }
    }
    for (const p of team) {
      const { f } = p
      if (support?.ally === f.id && f.ready) continue
      if (p === this.intercept || !f.id || f.hp <= 0 || f.action === 'attack' || f.action === 'burrow') continue
      let best = Infinity
      let mark: Post | undefined
      for (const foe of foes) {
        const enemy = foe.f
        if (enemy.hp <= 0) continue
        const d = distance(f, enemy)
        const lateral = p.engaged ? 0 : Math.abs(enemy.x - p.lane) * 0.42
        // Finish an uncontested advance down a clear file. A retreat
        // across the line or a diversion sideways releases the file.
        const inFile = !p.engaged && lateral < 0.55 && d < 11
        const duel = p.mark === foe ? (inFile ? 5.8 : d < 3.6 ? 2.1 : 0.8) : 0
        // A free soldier can peel a threatening blade off a nearby ally.
        const ally = foe.mark?.f
        const pressure = ally && ally !== f && ally.hp > 0 && distance(enemy, ally) < 2.6
          ? (enemy.phase === 'windup' ? 1 : 0) + (1 - ally.hp / ally.maxHp) * 0.7 : 0
        // Prefer another duel to crowding the player, unless under attack.
        const claimed = foe.claims + Number(foe.claimedByPlayer && ally !== f && p.engaged)
        const crowd = claimed * (p.engaged ? 2.25 : 4.35)
        const score = d + lateral + crowd + (enemy.submerged ? 3 : 0) - duel - pressure
        if (score < best) { best = score; mark = foe }
      }
      p.mark = mark
      if (mark) p.slot = mark.claims++
    }
  }

  private nominate(p: Post, defender: Post, now: number) {
    const { f } = p
    const target = defender.f
    if (f.action === 'burrow' || f.phase === 'windup' || (f.phase === 'active' && !f.deflected)) {
      defender.busy = true
      defender.clearAt = Math.max(defender.clearAt, now + 0.12)
      if (p.sequence !== f.sequence) {
        p.sequence = f.sequence
        p.lastTurn = now
        const gap = target.id === 0 ? SKILL[f.difficulty].gap : 0.48
        defender.clearAt = Math.max(defender.clearAt, now + gap)
        defender.turn = undefined
      }
      return
    }
    if (!f.ready || target.evading || (f.stamina < 8 && !f.riposte)) return
    const counter = f.riposte > 0 && target.bladeClash
    if (!counter && (target.action === 'stagger' || now < defender.clearAt)) return
    const holding = defender.turn === p && now < defender.until
    // A capped wait makes all long waits tie, starving later reserves.
    // Decay the cost of a turn instead, using initiative to break first ties.
    // A fresh reserve must be able to beat the last attacker from further out.
    const cost = defender.claims > 2 ? 4.5 : 1.8
    const recent = p.lastTurn === -Infinity ? -p.initiative * 0.14 : cost / (1 + now - p.lastTurn)
    const score = distance(f, target) + recent - (holding ? 1.15 : 0) - (counter ? 3 : 0)
    if (score < defender.score) {
      defender.score = score
      defender.next = p
    }
  }

  // Pass on the rider's own side of the player's line to the opponent.
  // Once alongside, Soldier handles the final approach and the strike.
  private clearLane(p: Post, target: Fighter) {
    const player = this.byId[0]?.f
    if (!player || player.hp <= 0 || player.submerged) return
    const d = distance(player, target)
    if (d < 0.01 || d > 5) return
    const ux = (player.x - target.x) / d, uz = (player.z - target.z) / d
    const x = p.f.x - player.x, z = p.f.z - player.z
    const behind = x * ux + z * uz
    if (behind < -1.2 || behind > 6) return
    const side = Math.sign(x * uz - z * ux) || p.side
    const { order } = p
    const across = (order.x - player.x) * uz - (order.z - player.z) * ux
    const shift = side * Math.max(0, 2.25 - side * across)
    order.x += uz * shift
    order.z -= ux * shift
  }

  private travel(p: Post, foe: Post) {
    const { f, order } = p
    const target = foe.f
    const dx = f.x - target.x, dz = f.z - target.z
    const d = Math.hypot(dx, dz)
    const forward = f.kind === 'rider' ? -1 : 1
    const support = !order.mayAttack && p.slot > 0
    const reserve = support && (foe.claims > 2 || foe.claimedByPlayer) && foe.mark !== p
    if (d < (reserve ? 5.6 : 3.55) || forward * dz > -1.5 || f.action === 'attack') p.engaged = true
    order.advancing = !p.engaged
    order.speed = p.engaged ? ROLE[f.kind].speed : p.pace
    order.flank = p.wing || (support && p.engaged)
    if (order.advancing) {
      const close = clamp((7 - d) / 3.5)
      order.x = p.lane + (target.x - p.lane) * close * 0.72
      order.z = target.z - forward * 1.1
    } else {
      const scale = 1 / Math.max(0.01, d)
      let reach = support ? 2.25 : 1.23
      let side = p.wing && d > 2.4 && !support ? p.side * forward * 0.7 : 0
      if (reserve) {
        // Fan out on the near side. Taper the sideways step past the
        // opponent's shoulder so the back ranks don't orbit the fight.
        reach = 3.35 + p.slot * 0.13 + p.initiative * 0.3
        const spread = clamp(0.8 - forward * dz * scale)
        side = Math.sign(dx || p.side) * forward * spread * 0.23
      }
      order.x = target.x + (dx * reach - dz * side) * scale
      order.z = target.z + (dz * reach + dx * side) * scale
    }
    // Issue a movement-only order to step clear. Keep the mark for turn
    // selection and restore it immediately on a threat or an opening.
    const regroup = reserve && f.action === 'idle' && !f.riposte && !target.submerged && d < CLOSE
    order.target = regroup ? null : target
    if (f.kind === 'rider' && (regroup || d >= CLOSE)) this.clearLane(p, target)
    if (p === this.intercept && d > CLOSE && !target.submerged && f.ready) {
      // Meet the runner's path. A sidestep still works once the sword commits.
      const lead = f.difficulty === 'legend' ? .37 : f.difficulty === 'master' ? .26 : .16
      order.x = target.x + dx / d + target.vx * lead
      order.z = target.z + dz / d + target.vz * lead
      order.speed = ROLE[f.kind].speed
      order.advancing = false
    }
    const limit = RADIUS - BODY_RADIUS
    const radius = Math.hypot(order.x, order.z)
    if (radius > limit) {
      order.x *= limit / radius
      order.z *= limit / radius
    }
  }

  update(dt: number, now: number, support?: Support) {
    let alive = 0
    for (const p of this.posts) {
      const { f, order } = p
      p.busy = false
      p.score = Infinity
      p.next = undefined
      order.mayAttack = false
      if (f.hp > 0) alive++
      if (f.hp <= 0 || (p.mark && p.mark.f.hp <= 0)) {
        p.mark = undefined
        order.target = null
        order.speed = 0
        order.x = f.x
        order.z = f.z
        order.advancing = order.flank = false
      }
    }
    this.review -= dt
    if (this.review <= 0 || this.alive !== alive) {
      this.assign(this.riders, this.army, support)
      this.assign(this.army, this.riders)
      this.review = 0.16
      this.alive = alive
    }
    for (const p of this.posts) {
      if (p.mark) this.nominate(p, p.mark, now)
    }
    for (const defender of this.posts) {
      const p = defender.next
      if (!p || defender.busy) continue
      if (defender.turn !== p || now >= defender.until) {
        if (defender.turn?.mark === defender) defender.turn.lastTurn = now
        defender.turn = p
        defender.until = now + 0.78
      }
      p.order.mayAttack = true
    }
    for (const p of this.posts) if (p.mark) this.travel(p, p.mark)
  }
}
