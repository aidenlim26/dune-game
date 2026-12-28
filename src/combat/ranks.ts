import { fightingFor, FRONT, GATE, mobilised, mounted, PAD, REAR, THRONE, WIDTH, type Citadel } from '../command.ts'
import { opposed } from '../shared.ts'
import { resolve, separate } from './contact.ts'
import type { Fighter, Notify } from './fighter.ts'
import { clamp } from './geometry.ts'
import { BODY_RADIUS, BURROW_COST, ROLE } from './moves.ts'
import type { Order } from './orders.ts'
import { Soldier } from './soldier.ts'
import { HALL_ENTRY } from './sortie.ts'

class Post {
  readonly soldier: Soldier
  readonly order: Order
  readonly near: Fighter[] = []
  readonly group: Fighter[] = []
  readonly pace: number
  readonly x: number
  readonly z: number
  next = 0
  claims = 0
  nextStrike = 0
  breached = false
  constructor(readonly f: Fighter, random: () => number) {
    this.x = f.x
    this.z = f.z
    this.pace = ROLE[f.kind].speed * (.86 + .14 * random())
    this.soldier = new Soldier(f, random, f.id >= 90 || f.id % 3 === 0)
    this.order = { x: f.x, z: f.z, target: null, speed: 0, mayAttack: false, advancing: true, flank: false, brace: f.id >= 80 }
  }
}

function route(f: Fighter, c: Citadel, player: Fighter, order: Order) {
  const flank = c.order === 'flank'
  const file = (f.id * 13 % 19) - 9
  const wing = Math.sign(f.x) || 1
  // A player squad that jumps off behind the fortress must round both corners.
  if (f.z <= REAR - BODY_RADIUS && Math.abs(f.x) < WIDTH + 2) {
    order.x = wing * (WIDTH + 4)
    order.z = REAR - 4
  } else if (Math.abs(f.x) >= WIDTH && f.z < FRONT + 2) {
    order.x = wing * (WIDTH + 4)
    order.z = FRONT + 6
  } else if (c.burner?.ids.includes(f.id) && c.burner.state !== 'failed' && c.brokenAt < 0) {
    order.x = PAD.x + (f.id % 5 - 2) * .97
    order.z = PAD.z + (f.id % 2)
  } else if (c.brokenAt < 0) {
    order.x = flank ? wing * (19 + file) : file * 1.65 + clamp(player.x * .3, -6, 6)
    order.z = FRONT + 3 + (f.id % 4) * 1.5
  } else if (f.z > HALL_ENTRY - 1) {
    const lane = flank ? wing * (7 + file * .2) : file * .85
    order.x = lane
    order.z = Math.abs(f.x) > GATE - 1 ? FRONT + 2 : HALL_ENTRY - 3
  } else {
    // Send the lead pair in each file to the ring. Keep the rest free
    // to follow the commander if they push deeper into the hall.
    if (!flank && fightingFor(c.foothold) && f.id % 5 < 2) {
      order.x = c.foothold.x + file * .35
      order.z = c.foothold.z + (f.id % 5 ? 1.5 : -1.5)
      return
    }
    const rally = !flank && player.z < HALL_ENTRY
    order.x = flank ? wing*(11 + file*.5) : clamp((rally ? player.x : 0)+file*.92,-17,17)
    order.z = rally ? clamp(player.z - 2 + (f.id%5), THRONE.z+1, HALL_ENTRY-2) :
      THRONE.z + 6 + (f.id % 5) * 1.8
  }
}

export class Ranks {
  private readonly posts: Post[]
  private readonly sorted: Fighter[] = []
  private readonly roots = new Uint8Array(100)

  constructor(private readonly actors: Fighter[], random: () => number) {
    this.posts = actors.slice(0, 100).map(f => new Post(f, random))
  }

  private assign(post: Post, c: Citadel, now: number) {
    const { f, order } = post
    const rider = f.id < 50, inner = f.id >= 80, escort = f.id >= 96
    const point = c.foothold
    const bypass = inner && point.state !== 'secured' && f.difficulty !== 'recruit'
    const intercept = escort && bypass && f.difficulty !== 'veteran'
    const reserve = inner && point.reserveIds.includes(f.id)
    const counter = reserve && fightingFor(point)
    const reinforce = reserve && point.state === 'lost'
    const runner = c.brokenAt < 0 && c.burner?.ids.includes(f.id)
    const old = order.target
    if (old) this.posts[old.id].claims--
    order.target = null
    order.speed = post.pace
    order.flank = c.order === 'flank' && rider
    if (rider) route(f, c, this.actors[0], order)
    else {
      order.x = post.x
      order.z = inner && !escort && c.brokenAt >= 0 ? post.z + 11 : post.z
      if (counter) {
        // Form up on the announced wing, then wheel into the ring.
        const wing = point.side === 'west' ? -1 : 1
        order.x = now - c.brokenAt < 6 ? wing * 14 : point.x + wing * 2
        order.z = point.z - (f.id % 3)
      } else if (reinforce) {
        order.x = post.x
        order.z = THRONE.z + 9
      }
      if (f.id>=60 && !inner && mobilised(c,f.id<70?1:2,now+24)) {
        const flank = f.id<70 ? -1 : 1
        // Cut across the approach before turning in towards the assault.
        order.x = flank*(Math.abs(f.x)>39 ? 25 : 6+(f.id%5)*2.2)
        order.z = c.brokenAt>=0 ? FRONT+2 : 14+(f.id%5)*2.4
      }
    }
    post.next = now + .15 + .006 * (f.id % 7)
    if (inner && c.brokenAt < 0) return

    // On the breach the front pair in each squad pushes through the
    // skirmish, stopping only for a sword directly in their way.
    const rushing = rider && c.brokenAt >= 0 && f.id % 5 < 2 && f.z > FRONT
    const range = runner ? 0 : rushing ? 2.25 : rider ? (order.flank ? 6 : 11) : inner ? 19 : 14
    let best = Infinity
    for (let i = rider ? 50 : 0, end = rider ? 100 : 50; range && i < end; i++) {
      const enemy = this.actors[i]
      if (!enemy.hp || enemy.submerged || mounted(c, i)) continue
      const dx = enemy.x - f.x, dz = enemy.z - f.z
      const d2 = dx * dx + dz * dz
      if (d2 > range * range) continue
      // No targeting across the front curtain or around the gate jambs.
      if ((f.z < FRONT) !== (enemy.z < FRONT) &&
          (c.brokenAt < 0 || Math.max(Math.abs(f.x), Math.abs(enemy.x)) > GATE)) continue
      if (inner && enemy.z > FRONT - 1) continue
      // A feint outside the ring must not pull the counter away. Once
      // reinforced, the detail stays within reach of the throne.
      if (counter && Math.hypot(enemy.x-point.x, enemy.z-point.z) > 7) continue
      // Face an immediate pursuer during the withdrawal instead of
      // marching back through a closing blade.
      if (reinforce && (!bypass || d2 > 4**2) && Math.hypot(enemy.x, enemy.z-THRONE.z) > 19) continue
      // The outer pair moves first. The rear pair joins an unsecured
      // approach on Master and Legend, but holds the steps after success.
      if (escort) {
        const outer = Math.abs(post.x) > 2
        const reach = outer ? (bypass ? 19 : 16) : (intercept ? 16 : 7)
        if (Math.hypot(enemy.x,enemy.z-THRONE.z) > reach) continue
      }
      // Resist rider distractions without ignoring a nearer attacker
      // when enough swords already have the commander covered.
      const priority = (intercept || (reinforce && bypass)) && i === 0
      const score = Math.sqrt(d2) + this.posts[i].claims * 2.55 - (enemy === old ? 1.7 : 0) - (priority ? 12 : 0)
      if (score < best) {
        best = score
        order.target = enemy
      }
    }
    if (order.target) {
      this.posts[order.target.id].claims++
      order.speed = ROLE[f.kind].speed
    } else order.mayAttack = false
  }

  fallen(id: number) {
    const { order } = this.posts[id]
    if (order.target) this.posts[order.target.id].claims--
    order.target = null
  }

  tick(dt: number, c: Citadel, now: number, f: Fighter) {
    const post = this.posts[f.id], order = post.order
    if (post.next <= now || order.target?.hp === 0) this.assign(post, c, now)
    // On a flank order the lead pair in each file dive under the field
    // of fire just once. The gate must already be open and in reach.
    if (f.id<50 && !post.breached && c.order==='flank' && c.brokenAt>=0 &&
        now-c.brokenAt>1.5 && f.id%5<2 && f.z>=FRONT && f.z<FRONT+4 &&
        Math.abs(f.x)<GATE-.7 && f.ready && f.stamina>=BURROW_COST && !f.sandCooldown) {
      post.breached=true
      f.burrow(0,6.7)
      return
    }
    const target = order.target
    if (target) {
      order.mayAttack = this.posts[target.id].nextStrike <= now || f.riposte > 0
      const dx = f.x - target.x, dz = f.z - target.z
      const d = Math.hypot(dx, dz)
      const gap = (order.mayAttack ? 1.13 : 2.55) / Math.max(d, .01)
      order.x = target.x + dx * gap
      order.z = target.z + dz * gap
      const bracing = order.brace && target.sprinting && d < 8
      if (bracing && d > 2.85) {
        // Close the lane laterally without turning to chase a point
        // behind the line. The blade must stay facing the runner.
        order.x = target.x + clamp(.34*target.vx,-1.1,1.1)
        order.z = f.z
      } else if (target.id === 0 && d > 2.85) {
        const lead = Math.min(.65, d / 12)
        order.x += target.vx * lead
        order.z += target.vz * lead
      }
      order.advancing = !bracing && d > 3.15
    } else order.advancing = true
    const before = f.sequence
    post.soldier.tick(dt, now, post.near, order)
    if (target && f.sequence !== before) {
      this.posts[target.id].nextStrike = now + (target.id === 0 ? .67 : .29)
    }
  }

  private root(id: number) {
    while (this.roots[id] !== id) id = this.roots[id]
    return id
  }

  // Sweep on X, then join only interacting pairs. A cleave or clash crossing
  // several duels still uses one shared release and the usual contact order.
  contact(dt: number, ground: Fighter[], emit: Notify) {
    const sorted = this.sorted
    sorted.length = 0
    for (const f of ground) {
      if (!f.hp) continue
      sorted.push(f)
      const post = this.posts[f.id]
      post.near.length = post.group.length = 0
      this.roots[f.id] = f.id
    }
    sorted.sort((a, b) => a.x - b.x)
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i]
      for (let j = i + 1; j < sorted.length; j++) {
        const b = sorted[j]
        const dx = b.x - a.x, dz = b.z - a.z
        if (dx > 3.7) break
        const d2 = dx * dx + dz * dz
        if (d2 > 3.7 ** 2) continue
        this.posts[a.id].near.push(b)
        this.posts[b.id].near.push(a)
        if (d2 <= (2 * BODY_RADIUS + .04) ** 2 || ((a.attack || b.attack) && opposed(a,b))) {
          this.roots[this.root(b.id)] = this.root(a.id)
        }
      }
    }
    for (const f of ground) if (f.hp) this.posts[this.root(f.id)].group.push(f)
    // Resolve body motion before measuring velocity. Contact stores that
    // velocity on a lethal strike so a fallen fighter keeps the last stride.
    for (const f of sorted) {
      const group = this.posts[f.id].group
      if (group.length > 1) separate(group)
    }
    for (const f of ground) f.measure(dt)
    for (const f of sorted) {
      const group = this.posts[f.id].group
      if (group.length && group.some(member => member.attack)) resolve(group, emit)
    }
  }
}
