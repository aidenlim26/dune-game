import { companion, hostile, type Actor, type Army, type Match, type Objective } from '../shared.ts'
import type { Fighter } from './fighter.ts'
import type { Order } from './orders.ts'

const zones = {
  guard: [
    { name: 'Rally two riders at the ridge', x: -3, z: -3.8, radius: 3.6, hold: 2 },
    { name: 'Take the standard', x: 2.4, z: -10.2, radius: 3, hold: 4 },
  ],
  heavy: [
    { name: 'Seize the west relay', x: -5.8, z: -.6, radius: 3.6, hold: 4 },
    { name: 'Hold the crossing', x: 4.6, z: -6.4, radius: 3.9, hold: 9 },
  ],
  captain: [
    { name: 'Escort the bearer to the shallows', x: 4.4, z: -2.2, radius: 3.5, hold: 2 },
    { name: 'Raise the banner on the strand', x: -4, z: -9.2, radius: 3.3, hold: 4 },
  ],
} as const

type Point = Pick<Actor, 'x' | 'z'>
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

/** Win by completing both stages or by eliminating every defender.
 * A fallen player or bearer cannot claim victory on a simultaneous hit. */
export class Operation implements Objective {
  phase: 1 | 2 = 1
  progress = 0
  eliminationOnly = false
  remaining = 90
  reason = ''
  instruction = ''
  escort?: number
  readonly squad: number[] = []
  private secured = 0
  private readonly watch: number[] = []

  constructor(readonly army: Army, actors: Fighter[]) {
    if (army === 'guard' && actors[0].difficulty !== 'recruit') {
      // Pull from the rear file. These are members of the original twelve.
      const count = actors[0].difficulty === 'veteran' ? 2 : 3
      this.watch.push(...actors.filter(a => hostile(a) && a.z < -6)
        .sort((a, b) => gap(a, zones.guard[1]) - gap(b, zones.guard[1])).slice(0, count).map(a => a.id))
    }
    if (army === 'captain') {
      this.escort = actors.find(f => companion(f) && f.rank === 2)!.id
      this.squad.push(this.escort)
    } else {
      // Assign one support from each side of the second rank.
      this.squad.push(...actors.filter(f => companion(f) && f.z > 7)
        .sort((a, b) => Math.abs(a.x) - Math.abs(b.x)).slice(0, 2).map(f => f.id))
    }
  }

  get zone() { return zones[this.army][this.phase - 1] }

  canPursue(f: Fighter, rider: Fighter) {
    return this.eliminationOnly || !this.watch.includes(f.id) || gap(rider, zones.guard[1]) < 4 || gap(rider, f) < 2.35
  }

  /** Route the detail outside a duel. Soldiers retain their normal attack
   * permissions at close quarters. Let the bearer wait for their escort. */
  guide(f: Fighter, player: Fighter, order: Order) {
    if (this.eliminationOnly) return
    const post = this.watch.indexOf(f.id)
    if (post >= 0) {
      const flag = zones.guard[1]
      if (order.target && this.canPursue(f, order.target)) return
      const x = flag.x + [1.3, -1.3, 0][post]
      const z = flag.z + (post === 2 ? -.95 : .8)
      const stationed = Math.hypot(x - f.x, z - f.z) < .32
      order.mayAttack = order.flank = false
      order.target = null
      order.advancing = true
      order.speed = stationed ? 0 : 3
      order.x = stationed ? player.x : x
      order.z = stationed ? player.z : z
      return
    }
    if (order.target === player && gap(f, player) <= 6.5) return
    const slot = this.squad.indexOf(f.id)
    const bearer = f.id === this.escort
    const station = this.zone
    const distance = gap(f, station)
    if (slot < 0) {
      // Protect the ground instead of chasing every flanker out of the ring.
      if (!hostile(f) || f.rank !== 2 || distance < station.radius * .65 ||
          (order.target && gap(f, order.target) < 3.2)) return
    } else if (!bearer && distance < station.radius * .68 && order.target &&
        gap(order.target, station) < station.radius + 1) return
    if (!bearer && order.target && gap(f, order.target) < 1.75) return
    order.mayAttack = false
    order.target = null
    order.advancing = true
    order.flank = false
    order.x = station.x + (bearer ? .75 : (slot < 0 ? Math.sign(f.x) : slot ? 1 : -1) * 1.4)
    order.z = station.z + (slot < 0 ? -1 : .65)
    order.speed = bearer ? (gap(player, f) > 5.5 ? 0 : 1.68) : 3.25
  }

  update(dt: number, actors: Fighter[], eliminated: boolean): Match['status'] {
    const p = actors[0], zone = this.zone
    this.remaining = Math.max(0, this.remaining - dt)
    const bearer = this.escort === undefined ? undefined : actors[this.escort]
    if (p.hp <= 0) this.reason = 'You fell in battle'
    else if (bearer && bearer.hp <= 0) this.reason = 'The standard bearer fell'
    else if (eliminated) {
      this.reason = 'All defenders defeated'
      return 'victory'
    } else if (!this.remaining) this.reason = 'Time ran out'
    if (this.reason) return 'defeat'
    if (this.eliminationOnly) return 'playing'

    let defenders = 0, riders = 0, companions = 0
    for (const a of actors) {
      if (a.hp <= 0) continue
      if (companion(a)) companions++
      if (a.submerged || gap(a, zone) > zone.radius) continue
      if (hostile(a)) defenders++
      else riders++
    }
    const rally = this.army === 'guard' && this.phase === 1
    if (rally && companions < 2) {
      // With fewer than two companions the rally is impossible. Release
      // both details from their posts and keep the elimination route open.
      this.eliminationOnly = true
      this.squad.length = 0
      this.progress = this.secured = 0
      this.instruction = ''
      return 'playing'
    }
    for (let i = 0; i < this.squad.length; i++) {
      if (actors[this.squad[i]].hp > 0) continue
      const relief = actors.find(a => companion(a) && a.hp > 0 && !this.squad.includes(a.id))
      if (relief) this.squad[i] = relief.id
      else this.squad.splice(i--, 1)
    }
    const inside = gap(p, zone) <= zone.radius && !p.submerged
    const waiting = bearer && gap(bearer, zone) > zone.radius
    const contested = !rally && !bearer && defenders >= riders
    if (bearer && gap(p, bearer) > 5.5) this.instruction = 'Return to the bearer'
    else if (!inside) this.instruction = 'Move into the ring'
    else if (waiting) this.instruction = 'Protect the bearer'
    else if (rally && riders < 3) this.instruction = 'Hold for your riders'
    else if (contested) this.instruction = 'Contested · clear the ring'
    else this.instruction = ''
    const rate = this.instruction ? (inside ? 0 : -.35) : 1
    this.secured = Math.max(0, this.secured + dt * rate)
    this.progress = Math.min(1, this.secured / zone.hold)
    if (this.progress < 1) return 'playing'
    if (this.phase === 2) {
      this.reason = this.army === 'captain' ? 'Bearer escorted' :
        this.army === 'heavy' ? 'Crossing secured' : 'Standard taken'
      return 'victory'
    }
    this.phase = 2
    this.progress = this.secured = 0
    this.instruction = 'Advance to the next ring'
    return 'playing'
  }
}
