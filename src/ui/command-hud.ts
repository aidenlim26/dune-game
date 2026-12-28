import { Vector3, type PerspectiveCamera } from 'three'
import { lane, pursueHold } from './assault.ts'
import { BACK, BREAKER_RADIUS, canCall, fightingFor, FOOTHOLD_RADIUS, guardDetail, outnumbered, FRONT, GATE, HALL, PAD, REAR, THRONE, TOWER, WIDTH, type Citadel } from '../command.ts'
import { aimed } from '../combat/sentry.ts'
import { clamp, heading, signedAngle } from '../combat/geometry.ts'
import type { Match } from '../shared.ts'

const gold = '#ffdb86', pale = '#fff7d9', green = '#89ede2', red = '#ff8863'
const focus = new Vector3()
type Ink = CanvasRenderingContext2D
const font = 'px "Barlow Semi Condensed", sans-serif'

export function warning(m: Match, c: Citadel) {
  const b = c.burst
  if (!b) return false
  const dx = b.end.x-b.start.x, dz = b.end.z-b.start.z
  const lead = Math.max(0, (b.fires + b.ends)/2-m.time)
  const x = m.player.x + m.player.vx*lead-b.start.x, z = m.player.z + m.player.vz*lead-b.start.z
  const u = clamp((dx*x+dz*z)/Math.max(.01,dx*dx+dz*dz))
  return (x-u*dx)**2 + (z-u*dz)**2 < 25
}

// North stays up. The arrow is the worm's heading, the cone the camera's.
// They can diverge by a full half turn when firing over a shoulder.
function map(g: Ink, m: Match, c: Citadel, cam: PerspectiveCamera, w: number, h: number, unit: number) {
  if (w<645 || h<395) return
  const p = m.player
  const u = Math.min(unit,w/1000,h/760)
  const left = w*.963-u*166, top = h*.075
  g.save()
  g.translate(left,top)
  g.scale(u,u)
  g.fillStyle = '#19140ed1'
  g.fillRect(0,0,166,146)
  g.fillStyle = '#f8d6989c'
  g.fillRect(0,0,166,1.5)
  g.beginPath(); g.rect(2,2,162,142); g.clip()
  g.translate(83,73)
  const inside = c.phase==='hall' && p.z < FRONT
  // Fit the whole approach first, then close in as the wings land.
  let leftEdge=-WIDTH, rightEdge=WIDTH, front=FRONT+34
  for (const a of m.actors) {
    if (!a.hp || a.id>=50) continue
    leftEdge=Math.min(leftEdge,a.x)
    rightEdge=Math.max(rightEdge,a.x)
    front=Math.max(front,a.z)
  }
  const rear = Math.min(REAR, p.z)
  const zoom = inside ? 2.12 : Math.min(150/(rightEdge-leftEdge),126/(front-rear))
  const mx = inside ? 0 : (leftEdge+rightEdge)/2, mz = inside ? -56 : (front+rear)/2
  const X = (x: number) => zoom*(x-mx), Z = (z: number) => zoom*(z-mz)
  g.fillStyle = '#e6d8ae12'
  for (let k=-200;k<201;k+=20) {
    g.fillRect(X(k),-73,1,146)
    g.fillRect(-83,Z(k),166,1)
  }
  g.fillStyle = '#a5916e91'
  g.fillRect(X(-WIDTH),Z(REAR),WIDTH*2*zoom,(FRONT-REAR)*zoom)
  g.fillStyle = '#201b17'
  g.fillRect(X(-HALL),Z(BACK),2*HALL*zoom,(FRONT-8-BACK)*zoom)
  if (c.brokenAt>=0) g.fillRect(X(-GATE),Z(FRONT-9),GATE*2*zoom,10*zoom)
  const f = c.foothold
  const target = pursueHold(m,c) ? f : inside ? THRONE : c.brokenAt<0 ? TOWER : {x:0,z:FRONT}
  g.fillStyle = gold
  g.fillRect(X(target.x)-2.5,Z(target.z)-2.5,5,5)
  if (c.burner && c.brokenAt<0) {
    g.strokeStyle = gold
    g.strokeRect(X(PAD.x)-3,Z(PAD.z)-3,6,6)
  }
  for (const a of m.actors) {
    if (!a.hp || !a.id || a.id===100 || (a.id>=80 && c.brokenAt<0)) continue
    const squad = c.burner?.ids.includes(a.id) && c.brokenAt<0
    g.fillStyle = squad ? gold : a.id<50 ? green : red
    if (a.id>=50 && c.guns[a.id] && !(a.id>=80 && f.state==='secured')) {
      g.fillStyle=c.guns[a.id]?.kind==='machine' ? '#fff2cd' : '#ff733e'
      g.beginPath()
      g.moveTo(X(a.x),Z(a.z)-2.8)
      g.lineTo(X(a.x)-2.4,Z(a.z)+2)
      g.lineTo(X(a.x)+2.4,Z(a.z)+2)
      g.fill()
      continue
    }
    const r = squad ? 2 : 1.22
    g.fillRect(X(a.x)-r,Z(a.z)-r,2*r,2*r)
  }
  if (fightingFor(f)) {
    const radius = Math.max(4,FOOTHOLD_RADIUS*zoom)
    g.strokeStyle = f.holding && outnumbered(f) ? red : green
    g.lineWidth = 1.6
    g.beginPath(); g.arc(X(f.x),Z(f.z),radius,0,Math.PI*2); g.stroke()
    g.strokeStyle = gold
    g.lineWidth = 2.4
    g.beginPath(); g.arc(X(f.x),Z(f.z),radius+2,-Math.PI/2,Math.PI*(2*f.progress-.5)); g.stroke()
  }
  if (c.burst) {
    const b = c.burst
    g.strokeStyle = '#ff652d'
    g.lineWidth = 3
    g.beginPath(); g.moveTo(X(b.start.x),Z(b.start.z)); g.lineTo(X(b.end.x),Z(b.end.z)); g.stroke()
  }
  g.translate(X(p.x),Z(p.z))
  g.save()
  g.rotate(-cam.rotation.y)
  g.fillStyle = '#fff9d939'
  g.beginPath(); g.moveTo(0,0); g.arc(0,0,35,-2.24,-.9); g.fill()
  g.restore()
  g.rotate(-(c.mounts[0].landedAt<0 ? c.mounts[0].yaw : cam.rotation.y))
  g.fillStyle = pale
  g.strokeStyle = '#191610'
  g.lineWidth = 2.4
  g.beginPath(); g.moveTo(0,-8); g.lineTo(5,6); g.lineTo(0,3); g.lineTo(-5,6); g.closePath()
  g.stroke(); g.fill()
  g.restore()
}

export function battlefield(g: Ink, m: Match, c: Citadel, cam: PerspectiveCamera, w: number, h: number, unit: number) {
  map(g,m,c,cam,w,h,unit)
  const p = m.player, tower = c.brokenAt<0
  const inside = c.phase==='hall' && p.z < FRONT
  const behind = p.z < FRONT && !inside && (Math.abs(p.x)>WIDTH || p.z<=REAR)
  const hold = pursueHold(m,c) && !behind
  const guards = inside && !hold ? guardDetail(m.actors,c) : []
  const nearest = guards.map(i=>m.actors[i]).sort((a,b)=>
    (a.x-p.x)**2+(a.z-p.z)**2 - (b.x-p.x)**2-(b.z-p.z)**2)[0]
  const target = hold ? {x:c.foothold.x,y:1.1,z:c.foothold.z} : nearest ? {x:nearest.x,y:2.2,z:nearest.z} : tower ? c.weak ?? TOWER : inside ? {...THRONE,y:2.45} :
    behind ? { x:Math.sign(p.x || 1)*(WIDTH+6),y:4,z:p.z<=REAR && Math.abs(p.x)<WIDTH+3 ? REAR-5 : FRONT+8 }
      : { x:0, y:6, z:FRONT-4 }
  const {x,y,z} = target
  const d = Math.hypot(p.x-x,p.z-z)
  if (c.resolution || (hold && c.foothold.holding) || (!tower && (d<3.4 || m.time-c.brokenAt<1.05))) return
  const {position,rotation} = cam
  const on = c.weak && canCall(c) && aimed({x:position.x,y:position.y,z:position.z,yaw:rotation.y,pitch:rotation.x}, c.weak)
  const u = Math.min(unit,w/435)
  const label = tower ? !c.weak ? 'Vent  ·  '+Math.ceil(c.pulse)+' s' :
    on ? (c.mounts[0].landedAt<0 ? 'LMB' : '4')+'  ·  Call shot' :
    !canCall(c) ? (c.rockets.length ? 'Inbound' : 'Called') : 'Sentry  ·  '+c.pulse.toFixed(1)+' s'
    : (hold ? lane(c.foothold) : nearest ? (c.foothold.reserveIds.includes(nearest.id) ? 'Reserve' : 'Royal guard') :
      inside ? 'Emperor' : behind ? 'South approach' : 'Gate') + '  ·  ' + Math.ceil(d) + ' m'
  focus.set(x,y,z).project(cam)
  const turn = signedAngle(heading(x-p.x,z-p.z) - rotation.y)
  const visible = focus.z >= -1 && focus.z < 1 && Math.abs(focus.x)<.92 && Math.abs(focus.y)<.91
  const px = visible || (focus.z<1 && Math.abs(focus.x)<1) ? (.5+focus.x*.5)*w : turn<0 ? w : 0
  const py = focus.z<1 ? (.5-focus.y*.5)*h : h*.5
  const radius = tower && visible ? h*cam.projectionMatrix.elements[5]*BREAKER_RADIUS*.66/Math.max(1,d) : 0
  const bx = clamp(px,89*u,w-89*u)
  let by = clamp(py-radius-31*u,44*u,h*.75)
  if (bx < w*.28 && by < h*.22) by = h*.26
  if (bx > w*.72 && by < h*.28) by = h*.31
  g.save()
  g.translate(bx,by)
  g.scale(u,u)
  g.font = '600 16'+font
  g.textAlign = 'center'
  const width = g.measureText(label).width+25
  g.fillStyle = '#160f0ccd'
  g.fillRect(-width/2,-15,width,29)
  g.fillStyle = on ? green : gold
  g.fillRect(-width/2,-15,width,1.5)
  g.fillText(label,0,5)
  if (!visible || !tower) {
    g.translate(0,22)
    if (!visible) g.rotate(Math.atan2(py-by,px-bx)-Math.PI/2)
    g.beginPath(); g.moveTo(-7,-4); g.lineTo(0,5); g.lineTo(7,-4); g.fill()
  }
  g.restore()
}
