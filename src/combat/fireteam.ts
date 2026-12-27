import { BACK, FRONT, GATE, HALL, REAR, WIDTH, dune, mounted, wardens, weapons,
  type Citadel, type Gun, type Weapon } from '../command.ts'
import type { Input, Position } from '../shared.ts'
import type { Fighter, Notify } from './fighter.ts'
import { clamp, heading, signedAngle, steer } from './geometry.ts'
import { SKILL } from './moves.ts'
import { HALL_ENTRY, LANDING } from './sortie.ts'

function issue(kind: Weapon): Gun {
  return {kind, rounds:weapons[kind].capacity, reload:0, fired:-10, raised:true, pitch:0}
}

// Keep the mixed teams distinct even when a formation splits or loses its lead.
export function loadout() {
  return Array.from({length:100}, (_,id): Gun | null => {
    if (!id) return null
    if (id<50) return id%10===2 ? issue('machine') : id%10===8 ? issue('flame') : null
    if ([51,58,62,67,71,78,81,86,89,94].includes(id)) return issue('machine')
    return [54,55,60,69,73,76,82,85,90,93].includes(id) ? issue('flame') : null
  })
}

function cool(g: Gun, dt: number) {
  if (!g.reload) return
  g.reload=Math.max(0,g.reload-dt)
  if (!g.reload) g.rounds=weapons[g.kind].capacity
}

// Both sides trace through the same door, terrain and armour. Never use
// a camera behind a corner as the sole origin of a damaging ray.
function solid(c: Citadel, x: number, y: number, z: number) {
  if (z<FRONT && z>REAR && Math.abs(x)<WIDTH &&
      (z<BACK || Math.abs(x)>HALL || (z>HALL_ENTRY && (Math.abs(x)>GATE || c.brokenAt<0)))) return true
  return y < dune(x,z)
}
function clear(c: Citadel, a: Position, b: Position) {
  const n=Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)*1.7)
  for (let i=1;i<n;i++) {
    const t=i/n
    if (solid(c,a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t)) return false
  }
  return true
}

function level(c: Citadel, f: Fighter) {
  return dune(f.x,f.z)+(mounted(c,f.id) ? 3.05 : 0)
}
function discharge(c: Citadel, gun: Gun, source: Fighter, actors: Fighter[], now: number,
    yaw: number, pitch: number, camera: Position | undefined, emit: Notify) {
  const flame=gun.kind==='flame', human=source.id===0
  const length=weapons[gun.kind].range
  const dx=-Math.sin(yaw), dz=-Math.cos(yaw), slope=Math.tan(pitch)
  const start={x:source.x+.19*Math.cos(yaw),y:level(c,source)+1.37,z:source.z-.19*Math.sin(yaw)}
  const origin=camera ?? start
  let blocked=length
  let first: Fighter | undefined
  const point=(d:number)=>({x:origin.x+dx*d, y:origin.y+slope*d, z:origin.z+dz*d})
  const offset=Math.max(0,(start.x-origin.x)*dx+(start.z-origin.z)*dz)
  blocked+=offset
  for (let d=offset+.25;d<blocked;d+=.55) {
    if (solid(c,origin.x+dx*d,origin.y+slope*d,origin.z+dz*d)) { blocked=d; break }
  }
  const hit=(target:Fighter,d:number) => {
    const ward=wardens.some(i=>i===target.id)
    // A personal field stops fast rounds. Heat bleeds through it, but a
    // committed blade remains the quickest way past a palace shield.
    // A long burst stays dangerous, with falloff on the open approach.
    const jet=source.id<50 ? 2.2 : 2.55
    const firePower=human ? 7 : flame ? jet : d>34 ? 2.15 : 3
    const reduction = ward ? (flame ? (human && d-offset<6.5 ? .43 : .33) : 0) : 1
    const scale=source.id<50 ? 1 : SKILL[source.difficulty].damage
    const damage=Math.min(target.hp,Math.round(firePower*reduction*scale))
    const event={source:source.id,target:target.id,x:target.x,y:level(c,target)+1.12,z:target.z,yaw,damage}
    if (damage) {
      target.hp-=damage
      if (target.hitAge>.32 && !mounted(c,target.id)) target.impulse(yaw,.42,.27)
    }
    emit({type:gun.kind,...event})
    if (!target.hp) {
      const mount=mounted(c,target.id)
      if (mount) { mount.landedAt=now; mount.speed=0 }
      target.die()
      emit({type:'death',...event})
    }
    if (!flame) blocked=d
    return ward
  }
  let shield=false
  for (let i=source.id<50?50:0, end=i+50;i<end;i++) {
    const a=actors[i]
    if (!a.hp || a.evading) continue
    const x=a.x-origin.x,z=a.z-origin.z
    const d=x*dx+z*dz
    if (d<=offset || d>blocked) continue
    const width=flame ? .45+(d-offset)*.225 : .41
    if (Math.abs(x*dz-z*dx)>width) continue
    const foot=level(c,a), y=origin.y+slope*d
    const spread=flame ? .25+.115*(d-offset) : 0
    if (y<foot+.04-spread || y>foot+1.92+spread) continue
    if (!clear(c,start,{x:a.x,y:clamp(y,foot+.22,foot+1.8),z:a.z})) continue
    if (flame) shield=hit(a,d)||shield
    else { first=a; blocked=d }
  }
  if (first) shield=hit(first,blocked)
  const end=point(blocked)
  if (!first && !flame) emit({type:gun.kind,source:source.id,...start,yaw})
  if (flame) emit({type:'jet',source:source.id,...start,yaw})
  c.tracers.push({source:source.id,kind:gun.kind,start,end,at:now,shield})
  gun.fired=now
  if (!--gun.rounds) gun.reload=weapons[gun.kind].reload
}

class Marksman {
  target: Fighter | null=null
  look=0
  pause=0
  remaining=0
  yaw=0
  pitch=0
}

export class Fireteam {
  private readonly kit={machine:issue('machine'),flame:issue('flame')}
  private readonly shooters: (Marksman|null)[]
  constructor(private readonly c: Citadel, private readonly actors:Fighter[],
    private readonly emit:Notify, private readonly random:()=>number) {
    this.shooters=c.guns.map(g=>g ? new Marksman() : null)
  }

  update(dt:number, now:number, input: Input) {
    const c=this.c
    while (c.tracers.length && c.tracers[0].at<now-.42) c.tracers.shift()
    cool(this.kit.machine,dt)
    cool(this.kit.flame,dt)
    for (let i=1;i<c.guns.length;i++) {
      const g=c.guns[i]
      if (g) cool(g,dt)
    }
    if (input.equip) {
      const next=this.kit[input.equip]
      c.guns[0]=c.guns[0]===next ? null : next
      c.launcher=!c.guns[0] && c.brokenAt<0
    } else if (input.collar && (c.guns[0] || c.brokenAt<0)) {
      c.guns[0]=null
      c.launcher=c.brokenAt<0 && (!c.launcher || !!mounted(c,0))
    }
  }

  trigger(now:number,input:Input) {
    const g=this.c.guns[0], p=this.actors[0]
    if (!g || g.reload || now-g.fired<weapons[g.kind].interval || p.action!=='idle' ||
       (!input.cut && !input.sweep && !input.holdCut)) return
    const sight=input.sight
    const recoil=g.kind==='machine' && now-g.fired<.16 ? .004 : 0
    g.pitch=sight?.pitch ?? 0
    discharge(this.c,g,p,this.actors,now,(sight?.yaw ?? input.yaw)+recoil*(this.random()-.5),
      g.pitch+recoil*this.random(),sight,this.emit)
  }

  // Pin a lane in short bursts. A burst keeps its original bearing so a
  // step, a roll or a dive through the sand can beat a Legendary gunner.
  cover(dt:number,now:number,f:Fighter) {
    const c=this.c, g=c.guns[f.id], brain=this.shooters[f.id]
    if (!g || !brain) return false
    const friendly=f.id<50, inside=f.id>=80
    if (c.brokenAt<0 && (inside || c.burner?.ids.includes(f.id))) {
      g.raised=false
      return false
    }
    const flame=g.kind==='flame', elite=!friendly && f.difficulty==='legend'
    const overwatch=!flame && !friendly && !inside && f.difficulty!=='recruit'
    const reach=flame ? 11.2 : friendly ? 33 : overwatch ? 68 : elite ? 48 : 40
    if (brain.look<=now || (brain.target && !brain.target.hp)) {
      brain.look=now+.15+this.random()*.1
      let best=Infinity, target:Fighter|null=null
      for (let i=friendly?50:0,end=i+50;i<end;i++) {
        const a=this.actors[i]
        if (!a.hp || a.submerged || (a.z<FRONT)!==(f.z<FRONT)) continue
        const d=Math.hypot(f.x-a.x,f.z-a.z)
        if (d>reach || (d>2.65 && i!==0 && d>best+4)) continue
        const priority=i===0 && overwatch && now-(c.guns[0]?.fired ?? -10)<.72 ? 10 : i===0 && elite ? 4 : 0
        const score=d<2.65 ? d-20 : d-priority-(brain.target===a ? 1.4 : 0)
        if (score<best) { target=a; best=score }
      }
      if (target!==brain.target) {
        brain.target=target
        brain.pause=now+(elite ? .32 : .52)+this.random()*.46
        brain.remaining=0
      }
    }
    const a=brain.target
    const d=a ? Math.hypot(a.x-f.x,a.z-f.z) : Infinity
    g.raised=f.action==='idle' && d>=2.65
    if (!a || !g.raised || a.evading || d>reach || (f.id<50 && now-c.mounts[Math.floor(f.id/5)].landedAt<LANDING)) return false
    const base=heading(a.x-f.x,a.z-f.z)
    // Long-range crews keep advancing between bursts. A stationary
    // back rank at maximum range can otherwise fire into the rear of
    // the column forever without entering the melee.
    const advance=flame && d>7 ? .95 : overwatch && d>32 && !brain.remaining ? 2.55 : 0
    const side=Math.sin(now*1.8+f.id)*.55
    f.velocity(-Math.sin(base)*advance+Math.cos(base)*side,-Math.cos(base)*advance-Math.sin(base)*side)
    if (brain.remaining && Math.abs(signedAngle(base-brain.yaw))>.55) brain.remaining=0
    f.yaw=steer(f.yaw,brain.remaining ? brain.yaw : base,dt*4.35)
    if (f.hitAge<.29 || brain.pause>now || g.reload || Math.abs(signedAngle(f.yaw-base))>.26) return true
    if (!brain.remaining) {
      const error=(this.random()-.5)*(elite ? .034 : .068)
      brain.yaw=base+error
      brain.pitch=Math.atan2(level(c,a)-level(c,f)-.28,d)
      brain.remaining=flame ? 5 : elite ? 5 : 4
    }
    g.pitch=brain.pitch
    if (now-g.fired>=weapons[g.kind].interval) {
      discharge(c,g,f,this.actors,now,brain.yaw,brain.pitch,undefined,this.emit)
      if (!--brain.remaining) brain.pause=now+(elite ? (inside ? 1.83 : 1.35) : friendly || f.difficulty==='recruit' ? 2.35 : 2.08)+this.random()*.97
    }
    return true
  }
}
