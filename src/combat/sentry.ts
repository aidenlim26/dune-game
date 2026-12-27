import { BREAKER_RADIUS, defences, dune, mounted, PAD, REARM, TOWER, type Citadel } from '../command.ts'
import type { Input, Position } from '../shared.ts'
import type { Fighter, Notify } from './fighter.ts'
import { clamp, heading } from './geometry.ts'
import { SKILL } from './moves.ts'
import { LANDING } from './sortie.ts'

type Sight = NonNullable<Input['sight']>

function ray(sight: Sight) {
  const slope = Math.cos(sight.pitch)
  return { x: -Math.sin(sight.yaw) * slope, y: Math.sin(sight.pitch), z: -Math.cos(sight.yaw) * slope }
}

export function aimed(sight: Sight, weak: Position) {
  const dir = ray(sight)
  const x = weak.x - sight.x, y = weak.y - sight.y, z = weak.z - sight.z
  const along = x * dir.x + y * dir.y + z * dir.z
  return along > 0 && x*x + y*y + z*z - along*along <= BREAKER_RADIUS ** 2
}

// The target appears on the near face even if the rider has circled the base.
function beacon(player: Fighter, index: number) {
  const a = heading(TOWER.x - player.x, TOWER.z - player.z) + [-.83, .76, -.25, .42][index % 4]
  return { x: TOWER.x + Math.sin(a) * 4.25, y: TOWER.y + (index % 2 ? 1.65 : .3),
    z: TOWER.z + Math.cos(a) * 4.25 }
}

function launch(p: Fighter, c: Citadel, input: Input, now: number) {
  const y = dune(p.x, p.z) + (mounted(c, 0) ? 4.53 : 1.53)
  const sight = input.sight ?? { x: p.x, z: p.z, y, yaw: input.yaw, pitch: 0 }
  const dir = ray(sight)
  const hit = c.weak && aimed(sight, c.weak)
  const start = { x: p.x + dir.x, y, z: p.z + dir.z }
  const range = Math.hypot(TOWER.x - sight.x, TOWER.y - sight.y, TOWER.z - sight.z)
  const end = hit ? c.weak! : {
    x: sight.x + dir.x * range,
    y: Math.max(.1, sight.y + dir.y * range),
    z: sight.z + dir.z * range,
  }
  c.reload = REARM
  c.rocket = { start, end, fired: now, duration: clamp(range / 141, .24, 1.27), hit: hit ? 'guns' : null }
}

export class Sentry {
  private pulse = 0
  private nextBurst = 2
  private volley = 0
  private readonly struck = new Set<number>()

  constructor(private readonly c: Citadel & { launcher: boolean }, private readonly actors: Fighter[],
    private readonly emit: Notify, private readonly random: () => number) {
    this.pulse = Math.floor(random()*4)
    c.weak = beacon(actors[0], this.pulse)
  }

  private sweep(now: number) {
    const { c, actors } = this
    const tuning = defences[actors[0].difficulty]
    if (!c.burst && now >= this.nextBurst) {
      let target = actors[0]
      if (this.volley++ % (actors[0].difficulty === 'legend' ? 3 : 2) === 1) {
        let nearest = Infinity
        for (let i = 1; i < 50; i++) {
          const f = actors[i]
          const d = (f.x - PAD.x) ** 2 + (f.z - PAD.z) ** 2
          if (f.hp && d < nearest) { target = f; nearest = d }
        }
      }
      const yaw = heading(target.x - TOWER.x, target.z - TOWER.z)
      const point = (side: number) => {
        const x = target.x + target.vx * (tuning.warning+.41) + Math.cos(yaw) * side
        const z = target.z + target.vz * (tuning.warning+.41) - Math.sin(yaw) * side
        return { x, z, y: dune(x,z) + .2 }
      }
      c.burst = { start: point(-9), end: point(9), fires: now + tuning.warning, ends: now + tuning.warning + .82 }
      this.struck.clear()
      this.nextBurst = now + tuning.salvo
    }
    const b = c.burst
    if (!b || now < b.fires) return
    if (now >= b.ends) { c.burst = null; return }
    const t = (now - b.fires) / (b.ends - b.fires)
    const x = b.start.x + (b.end.x - b.start.x) * t, z = b.start.z + (b.end.z - b.start.z) * t
    for (let i = 0; i < 50; i++) {
      const f = actors[i]
      if (!f.hp || f.evading || this.struck.has(i) || (f.x-x)**2 + (f.z-z)**2 > 2.45**2) continue
      this.struck.add(i)
      const sabotaged = c.burner?.state === 'fired'
      const damage = Math.min(f.hp, Math.round((i ? 20 : 41) * SKILL[f.difficulty].damage * (sabotaged ? .62 : 1)))
      f.hp -= damage
      const yaw = heading(f.x - TOWER.x, f.z - TOWER.z)
      const event = { source: -1, target: i, x: f.x, z: f.z, yaw, damage }
      this.emit({ ...event, type: 'shell' })
      if (!f.hp) {
        const mount = mounted(c, i)
        if (mount) { mount.landedAt = now; mount.speed = 0 }
        f.die()
        this.emit({ ...event, type: 'death' })
      } else if (!mounted(c,i)) {
        f.impulse(yaw, 6, .75)
        f.stagger(.29)
      }
    }
  }

  private sabotage(dt: number, now: number) {
    const b = this.c.burner
    if (!b || b.state === 'failed' || b.state === 'fired') return
    let alive = 0, ready = 0
    for (const id of b.ids) {
      const f = this.actors[id]
      if (!f.hp) continue
      alive++
      if (now - this.c.mounts[Math.floor(id / 5)].landedAt < LANDING || mounted(this.c, id)) continue
      if (f.ready && Math.hypot(f.x - PAD.x, f.z - PAD.z) <= 2.9) ready++
    }
    b.progress = ready ? Math.min(1, b.progress + dt / 2.3) : 0
    b.state = !alive ? 'failed' : !ready ? 'moving' : b.progress < 1 ? 'arming' : 'fired'
    if (b.state !== 'fired') return
    this.emit({ type: 'sabotage', source: b.ids[0], ...PAD, yaw: 0 })
  }

  tick(dt: number, now: number, input: Input, available: boolean) {
    const { c, actors } = this
    const p = actors[0]
    c.reload = Math.max(0, c.reload - dt)
    const tuning = defences[p.difficulty]
    // No empty field to wait on after a rout.
    const cleared = c.recovering && !actors.some(f => f.id>=50 && f.id<80 && f.hp)
    c.pulse = Math.max(0, Math.min(c.pulse,cleared ? 8 : Infinity) - dt)
    if (!c.pulse && !c.rocket?.hit) {
      if (c.weak) c.weak = null
      else {
        c.recovering = false
        this.pulse = (this.pulse + 1 + Math.floor(this.random()*3)) % 4
        c.weak = beacon(p, this.pulse)
        this.emit({ type:'vent',source:-1, ...c.weak, yaw:p.yaw })
      }
      c.pulse = c.weak ? tuning.window : 3.4
    }
    if (available && c.launcher && !c.rocket && !c.reload && (input.cut || input.sweep)) {
      launch(p, c, input, now)
      this.emit({ type: 'launch', source: 0, ...c.rocket!.start, yaw: input.yaw })
    }
    const rocket = c.rocket
    if (rocket && now - rocket.fired >= rocket.duration) {
      c.rocket = null
      c.impact = { ...rocket.end, at: now }
      if (!rocket.hit) {
        this.emit({ type: 'miss', source: 0, ...rocket.end, yaw: p.yaw })
      }
    }
    this.sabotage(dt,now)
    if (rocket?.hit && !c.rocket) {
      c.shield--
      c.weak = null
      if (c.shield) {
        c.pulse = tuning.cycle
        c.recovering = true
        this.emit({ type: 'plate', source: 0, ...rocket.end, yaw: p.yaw })
      }
    }
    if (c.shield === 0) {
      c.recovering = false
      c.phase = 'breach'
      c.brokenAt = now
      c.launcher = false
      c.burst = c.weak = c.rocket = null
      c.pulse = c.reload = 0
      if (c.burner?.state !== 'fired') c.burner = null
      this.emit({ type: 'rupture', source: 0, ...TOWER, yaw: p.yaw })
    } else this.sweep(now)
  }
}
