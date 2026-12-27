import { BREAKER_RADIUS, canCall, defences, dune, mounted, PAD, TOWER, VENT_PERIOD, type Citadel } from '../command.ts'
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

export class Sentry {
  private nextVent = VENT_PERIOD
  private face = 0
  private nextBurst = 2
  private volley = 0
  private readonly fired = new Set<number>()
  private readonly struck = new Set<number>()

  constructor(private readonly c: Citadel, private readonly actors: Fighter[],
    private readonly emit: Notify, private readonly random: () => number) {
    this.face = Math.floor(random()*4)
    c.weak = beacon(actors[0], this.face)
  }

  // The commander spots a target. Two other seats can fire in parallel
  // on their own, even while the commander is fighting or dismounting.
  private crew(called: boolean) {
    const { c, actors } = this
    let best: Fighter | undefined, distance = Infinity
    for (let i=1; i<50; i++) {
      const a = actors[i]
      if (c.guns[i]?.kind !== 'machine' || !a.hp || a.submerged || this.fired.has(i)) continue
      if (!called && !mounted(c,i)) continue
      const d = Math.hypot(a.x-actors[0].x, a.z-actors[0].z)
      if (d < distance) { best=a; distance=d }
    }
    return best
  }

  private launch(now: number, target: Position, sight?: Sight) {
    const { c } = this
    const gunner = this.crew(!!sight)
    if (!gunner && !sight) return
    // An unmanned rack at the staging ridge keeps a last survivor's
    // aimed order viable if every specialist has fallen.
    const source = gunner?.id ?? -1
    const mount = gunner && mounted(c,source)
    const x = gunner?.x ?? -14, z = gunner?.z ?? 116
    const y = mount ? dune(mount.x,mount.z)+4.53 : dune(x,z)+1.53
    const hit = !sight || aimed(sight,target)
    let end = target
    if (sight && !hit) {
      const dir = ray(sight)
      const d = Math.hypot(TOWER.x-sight.x,TOWER.y-sight.y,TOWER.z-sight.z)
      end = { x:sight.x+dir.x*d, y:Math.max(.1,sight.y+dir.y*d), z:sight.z+dir.z*d }
    }
    const yaw = heading(end.x-x,end.z-z)
    const start = { x:x-Math.sin(yaw), y, z:z-Math.cos(yaw) }
    const duration = clamp(Math.hypot(end.x-x,end.y-y,end.z-z)/141,.24,1.27)
    this.fired.add(source)
    c.rockets.push({ source, called:!!sight, start, end, fired:now, duration, hit })
    this.emit({ type:'launch', source, ...start, yaw })
  }

  private salvo(input: Input, available: boolean, now: number) {
    const { c } = this
    if (!c.weak) return
    const signal = input.signal || (mounted(c,0) && (input.cut || input.sweep))
    if (available && signal && input.sight && canCall(c)) {
      c.called = true
      this.launch(now,c.weak,input.sight)
    }
    // The two rack crews reload through one vent. The aimed channel
    // stays independent so a player can save a full cycle.
    if (now + 1e-8 >= c.nextSalvo) {
      c.nextSalvo += 2 * VENT_PERIOD
      const count = Math.min(2,c.shield-c.rockets.filter(r=>r.hit).length)
      for (let i=0; i<count; i++) this.launch(now,c.weak)
    }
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
    b.progress = ready ? Math.min(1, b.progress + dt / 1.6) : 0
    b.state = !alive ? 'failed' : !ready ? 'moving' : b.progress < 1 ? 'arming' : 'fired'
    if (b.state !== 'fired') return
    this.emit({ type: 'sabotage', source: b.ids[0], ...PAD, yaw: 0 })
  }

  tick(dt: number, now: number, input: Input, available: boolean) {
    const { c, actors } = this
    const p = actors[0]
    // No shot or casualty can change the clock or consume a later vent.
    if (now + 1e-8 >= this.nextVent) {
      this.nextVent += VENT_PERIOD
      this.fired.clear()
      c.called = false
      this.face = (this.face + 1 + Math.floor(this.random()*3)) % 4
      c.weak = beacon(p, this.face)
      this.emit({ type:'vent',source:-1, ...c.weak, yaw:p.yaw })
    }
    const close = this.nextVent - VENT_PERIOD + defences[p.difficulty].window
    if (now + 1e-8 >= close) c.weak = null
    this.salvo(input,available,now)
    this.sabotage(dt,now)
    c.pulse = (c.weak ? close : this.nextVent) - now
    for (let i=c.rockets.length-1; i>=0; i--) {
      const shot = c.rockets[i]
      if (now-shot.fired < shot.duration) continue
      c.rockets.splice(i,1)
      c.impact = { ...shot.end, at:now }
      const event = { source:shot.source, ...shot.end, yaw:p.yaw }
      if (!shot.hit) this.emit({ type:'miss', ...event })
      else if (--c.shield > 0) this.emit({ type:'plate', ...event })
      else {
        c.phase = 'breach'
        c.brokenAt = now
        c.burst = c.weak = null
        c.rockets.length = 0
        c.pulse = 0
        if (c.burner?.state !== 'fired') c.burner = null
        this.emit({ type:'rupture', source:shot.source, ...TOWER, yaw:p.yaw })
        return
      }
    }
    this.sweep(now)
  }
}
