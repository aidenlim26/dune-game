import {
  AdditiveBlending, Color, Group, InstancedMesh, MeshBasicMaterial, Object3D,
  PlaneGeometry, SphereGeometry, Vector3, CylinderGeometry,
  type Material, type PerspectiveCamera, type Texture,
} from 'three'
import { dune, wardens, weapons, type Weapon } from '../command.ts'
import type { Actor, Match } from '../shared.ts'
import { Assembly } from './caravan.ts'
import { crest, saddle } from './approach.ts'

const obsidian=0x211e1d, steel=0x494540, brass=0xbf8544, sand=0x947555
const along=Math.PI/2
function receiver(metal:Material, kind:Weapon) {
  const a=new Assembly(), flame=kind==='flame'
  a.box(obsidian,0,-.025,.045,.092,.13,.51,.013)
  a.box(steel,0,.025,.068,.097,.061,.47,.008)
  a.box(sand,0,-.047,.234,.083,.128,.105,.017)
  a.box(0x28201b,0,-.103,-.045,.06,.156,.065,.01,.12)
  for(const side of [-1,1]){
    a.box(brass,side*.05,.01,.052,.005,.009,.345)
    for(let i=0;i<10;i++) a.box(obsidian,side*.05,.029,.035-.02*i,.007,.02,.009)
  }
  a.box(0x120d0a,0,.064,.12,.064,.026,.048)
  a.box(brass,0,.082,.12,.012,.016,.014)
  if(flame) {
    a.drum(steel,0,.008,-.407,.052,.54,along)
    a.drum(0x912f12,0,-.11,-.224,.089,.34,along)
    for(let i=0;i<3;i++) a.drum(brass,0,-.11,-.11-.108*i,.092,.024,along)
    for(let i=0;i<7;i++) a.drum(i%2 ? obsidian : brass,0,.01,-.28-.043*i,.057,.032,along)
    a.drum(brass,0,.009,-.642,.074,.117,along,0,.043)
    a.drum(obsidian,0,.009,-.701,.06,.017,along)
    a.drum(0xff7011,0,-.04,-.717,.014,.046,along)
    for(const s of [-1,1]) a.drum(0x874829,s*.051,-.04,-.468,.009,.4,along-.19)
  } else {
    a.drum(steel,0,.012,-.47,.023,.64,along)
    a.box(steel,0,.007,-.317,.082,.099,.257,.008)
    a.box(0x191715,0,-.098,-.192,.131,.15,.159,.008)
    for(let i=0;i<6;i++) {
      a.drum(brass,-.072,-.065,-.132-i*.024,.009,.069)
      a.drum(obsidian,0,.012,-.474-i*.025,.036,.016,along)
    }
    a.drum(obsidian,0,.012,-.732,.037,.132,along)
    a.drum(steel,0,.012,-.775,.04,.016,along)
    a.box(obsidian,0,.053,-.43,.026,.051,.035)
    a.box(0xffb945,0,.082,-.43,.008,.012,.015)
  }
  const mesh=new InstancedMesh(a.bake(metal).geometry,metal,34)
  mesh.name=weapons[kind].name
  return mesh
}

// One shared draw per receiver type. The same shot endpoints drive the
// tracer, heat plume and sparks on a personal shield in either view.
export function arsenal(root:Group,metal:Material,soft:Texture) {
  const guns={machine:receiver(metal,'machine'),flame:receiver(metal,'flame')}
  const rays=new InstancedMesh(new CylinderGeometry(1,1,1,5),new MeshBasicMaterial({
    transparent:true,opacity:.86,depthWrite:false,blending:AdditiveBlending,
  }),80)
  const plume=new InstancedMesh(new PlaneGeometry(),new MeshBasicMaterial({
    map:soft,transparent:true,opacity:.9,depthWrite:false,blending:AdditiveBlending,
  }),1900)
  const field=new InstancedMesh(new SphereGeometry(1,14,10),new MeshBasicMaterial({
    color:0x4fbaff,transparent:true,opacity:.33,depthWrite:false,blending:AdditiveBlending,
  }),12)
  const batches=[...Object.values(guns),rays,plume,field]
  for (const mesh of batches) {mesh.frustumCulled=false;root.add(mesh)}
  const stamp=new Object3D(), up=new Vector3(0,1,0), start=new Vector3(), end=new Vector3(), axis=new Vector3()
  const color=new Color(), pivot=new Vector3()
  const muzzle=Array.from({length:100},()=>new Vector3())
  const shown=new Set<number>()
  function draw(mesh:InstancedMesh,r:number,h:number,d:number,lit=false) {
    if (mesh.count>=mesh.instanceMatrix.count) return
    stamp.scale.set(r,h,d)
    stamp.updateMatrix()
    mesh.setMatrixAt(mesh.count,stamp.matrix)
    if(lit) mesh.setColorAt(mesh.count,color)
    mesh.count++
  }
  return (m:Match,p:Actor,cam:PerspectiveCamera,pov:boolean,reduced:boolean) => {
    const c=m.citadel!, t=m.time
    for(const mesh of batches) mesh.count=0
    shown.clear()
    for(let id=0;id<c.guns.length;id++){
      const g=c.guns[id]
      if(!g || !g.raised) continue
      const f=id ? m.actors[id] : p
      if(!f.hp || f.action!=='idle') continue
      const worm=id<50 ? c.mounts[Math.floor(id/5)] : undefined
      const lift=worm ? saddle(worm,t) : 0
      if(lift && id) continue
      const first=!id && pov, gun=guns[g.kind]
      const yaw=id ? f.yaw : cam.rotation.y, pitch=id ? g.pitch : cam.rotation.x
      const kick=Math.max(0,1-(t-g.fired)/.115)**2
      const change=Math.sin(Math.PI*g.reload/weapons[g.kind].reload)
      const floor=lift && worm ? dune(worm.x,worm.z)+lift*crest(worm,t) : dune(f.x,f.z)
      if(first) {
        stamp.position.set(.216,-.189-.13*change,-.38+.061*kick)
          .applyQuaternion(cam.quaternion).add(cam.position)
      } else {
        stamp.position.set(f.x,floor+1.382-.075*lift,f.z)
        pivot.set(.203,-change*.09,-.315+.056*kick)
        stamp.rotation.set(pitch,yaw,0,'YXZ')
        stamp.position.add(pivot.applyQuaternion(stamp.quaternion))
      }
      stamp.rotation.set(pitch+.045*kick-.29*change,yaw,.48*change,'YXZ')
      draw(gun,1,1,1)
      muzzle[id].set(0,.01,g.kind==='flame'?-.73:-.81).applyQuaternion(stamp.quaternion).add(stamp.position)
      shown.add(id)
    }
    for(const id of wardens) {
      const a=m.actors[id]
      if(!a.hp || !c.tracers.some(s=>s.shield && t-s.at<.17 &&
         (s.end.x-a.x)**2+(s.end.z-a.z)**2<1.2)) continue
      stamp.position.set(a.x,1,a.z)
      stamp.rotation.set(0,a.yaw,0)
      draw(field,.54,1.06,.41)
    }
    for(const s of c.tracers) {
      const age=t-s.at, flame=s.kind==='flame'
      if(age<0 || age>(flame ? .41 : .104)) continue
      const friendly=s.source<50
      start.copy(shown.has(s.source) ? muzzle[s.source] : s.start)
      end.copy(s.end)
      axis.subVectors(end,start)
      const length=axis.length()
      if(!flame){
        const u=Math.min(1,age*12)
        const size=Math.min(length,Math.max(.36,length*.38))
        stamp.position.copy(start).addScaledVector(axis,.21+u*.57)
        stamp.quaternion.setFromUnitVectors(up,axis.normalize())
        if(friendly) color.setRGB(1.75,1.4,.64)
        else color.setRGB(2.9,.52,.13)
        const width=Math.min(.054,.012+length*.00086)
        draw(rays,width,size,width,true)
      }
      stamp.quaternion.copy(cam.quaternion)
      if(age<.061){
        stamp.position.copy(start)
        color.setRGB(5,2.8,.5)
        const flare=(reduced ? .23 : .47)*(1-age/.08)
        draw(plume,flare,flare,1,true)
      }
      if(!flame) continue
      // Stagger hot cores inside a wider, cooling orange plume.
      for(let i=0;i<19;i++){
        const u=age*2.6-i*.018
        if(u<0 || u>1) continue
        const seed=s.at*73+i*8.3
        const spread=u*u*.88+.055
        stamp.position.copy(start).addScaledVector(axis,u)
        stamp.position.x+=Math.sin(seed)*spread
        stamp.position.z+=Math.cos(seed*.71)*spread
        stamp.position.y+=Math.sin(seed*1.47)*spread+.35*u*u
        const size=(.3+u*2.45)*(.84+.19*Math.sin(seed))
        const power=(1-u*u)*(reduced ? .33 : .72)
        color.setRGB(2.3*power,(.74-.56*u)*power,.08*power)
        draw(plume,size,size,1,true)
      }
    }
    for(const mesh of batches) {
      mesh.visible=mesh.count>0
      if(!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate=true
      if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true
    }
  }
}
