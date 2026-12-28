import * as T from 'three'
import { BREAKER_RADIUS, fightingFor, FOOTHOLD_RADIUS, outnumbered, PAD, TOWER, dune, type Citadel } from '../command.ts'
import { clamp, smooth } from '../combat/geometry.ts'
import type { Match } from '../shared.ts'
import { sequence } from '../world/field.ts'
import { palace } from '../world/palace.ts'
import { Assembly, weatheredMetal } from './caravan.ts'
import { retireBuffers } from './retire.ts'

const iron = 0x303032, edge = 0x806749, dark = 0x141310
const hub = new T.Vector3(TOWER.x,TOWER.y,TOWER.z)

function spindle(metal: T.Material) {
  const assembly = new Assembly(), barrel = new Assembly(), slits = new Assembly()
  const root = new T.Group()
  // Arrested above a low magnetic cradle. The upper section spins slowly
  // while the fire-control yoke underneath tracks the moving target.
  assembly.drum(iron,0,5.1,0,5.11,8.6,0,0,3.92)
  assembly.drum(dark,0,13,0,3.96,7.76,0,0,1.73)
  assembly.drum(iron,0,17.6,0,1.71,2,0,0,.83)
  assembly.drum(edge,0,20,0,.28,4.66,0,0,.133)
  assembly.drum(dark,0,-1.13,0,1,4.1,0,0,4.6)
  for (let i=0; i<7; i++) {
    assembly.drum(i===3 ? edge : dark,0,1.36+.46*i,0,5.3-i*.064,.25)
  }
  for (let i=0; i<24; i++) {
    const a=i*Math.PI/12, sin=Math.sin(a), cos=Math.cos(a)
    const height=i%3 ? 9.1 : 13.51
    const r=i%3 ? 4.56 : 4.27
    assembly.add(new T.BoxGeometry(.55,height,.65),i%3 ? iron : edge, sin*r, height*.5+3.21, cos*r,-.216,0,a)
    slits.add(new T.BoxGeometry(.203,5,.052),0xff9736, sin*5.015, 6.786, cos*5.015,-.227,0,a)
  }
  const shell=assembly.bake(metal)
  const lights=slits.bake(new T.MeshBasicMaterial({vertexColors:true,color:new T.Color(3,1.76,1.44)}))
  lights.castShadow=false
  shell.add(lights)
  barrel.box(dark,0,0,3.1,5.4,1.87,3.14,.29)
  for (const sign of [-1,1]) {
    const x=sign*1.77
    barrel.box(iron,x,0,4.46,1.63,2.19,7.45,.31)
    barrel.drum(edge,x,0,7.7,.8,1.23,Math.PI/2)
    barrel.drum(iron,x,0,9.08,.53,2.76,Math.PI/2)
    barrel.drum(dark,x,0,10.63,.72,1.62,Math.PI/2)
    for (let j=0; j<6; j++) barrel.drum(iron,x,0,10.11+.26*j,.77,.135,Math.PI/2)
  }
  const gun=barrel.bake(metal)
  root.add(shell,gun)
  root.position.copy(hub)
  return { root, shell, gun }
}

function weakPoint() {
  // Keep the core visible against sky or armour from every launch bearing.
  // Only the active firing window receives a world-space marker.
  const material = new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,
    uniforms:{ time:{value:0} },
    vertexShader:`
      varying vec2 local;
      void main(){
        local=position.xy;
        vec4 eye=modelViewMatrix*vec4(0.,0.,0.,1.);
        eye.xy+=position.xy;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform float time;
      varying vec2 local;
      void main(){
        float r=length(local)/${BREAKER_RADIUS.toFixed(2)};
        float border=1.-smoothstep(.045,.108,abs(r-.94));
        float core=1.-smoothstep(.0,.42,r);
        float glow=exp(-1.38*r*r)*(.42+.10*cos(time*5.));
        vec3 colour=mix(vec3(1.,.57,.013),vec3(1.,.94,.39),core+border*.55);
        float ink=1.-smoothstep(.10,.17,abs(r-.94));
        gl_FragColor=vec4(colour*max(.22,1.-ink+border),clamp(glow+core+ink,0.,1.));
      }`,
  })
  const point = new T.Mesh(new T.PlaneGeometry(14,14),material)
  point.frustumCulled=false
  point.renderOrder=55
  return point
}

function forceField() {
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{ power:{value:0}, t:{value:0}, center:{value:new T.Vector3()} },
    vertexShader:`
      varying vec3 pos;
      varying vec3 normalEye;
      void main(){
        pos=(modelMatrix*vec4(position,1.)).xyz;
        normalEye=normalMatrix*normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }`,
    fragmentShader:`
      uniform float power,t;
      uniform vec3 center;
      varying vec3 pos,normalEye;
      void main(){
        float grazing=pow(1.-abs(normalize(normalEye).z),2.);
        vec3 p=pos*.25;
        float drift=sin(p.x*3.+t*3.)*.6 + sin(p.z*4.-.84*t)*.25;
        float streak=sin(p.y*7.+drift+sin(p.x*1.71-p.z*.83+t))*.5+.5;
        float hot=exp(-length(pos-center)*.041);
        vec3 glow=mix(vec3(.022,.35,.88),vec3(.54,.92,1.),streak*.28+grazing*.5+hot*.37);
        gl_FragColor=vec4(glow,power*(.25+hot*.43+grazing*.22+streak*.112));
      }`,
  })
  const mesh=new T.Mesh(new T.SphereGeometry(1,64,32),material)
  mesh.position.set(0,0,-56)
  mesh.scale.set(65,63,58)
  mesh.renderOrder=10
  return mesh
}

const up=new T.Vector3(0,1,0)
function salvos() {
  const sparks=new T.InstancedMesh(new T.CylinderGeometry(1,.76,1,6),new T.MeshBasicMaterial({
    color:0xffbe57, toneMapped:false,
  }), 58)
  const path=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({
    color:0xff7421, transparent:true, opacity:.55, depthWrite:false,
  }), 36)
  const flare=new T.Mesh(new T.SphereGeometry(.79,9,6),new T.MeshBasicMaterial({color:new T.Color(5,2,.6)}))
  const splash=new T.Mesh(new T.SphereGeometry(1,10,6),new T.MeshBasicMaterial({color:0xf9ab4a,transparent:true,opacity:.64}))
  const group=new T.Group()
  group.add(path,sparks,flare,splash)
  sparks.frustumCulled=path.frustumCulled=false
  const item=new T.Object3D(), dir=new T.Vector3(), target=new T.Vector3()
  function trace(a: T.Vector3, b:T.Vector3, width:number) {
    dir.subVectors(b,a)
    const d=dir.length()
    item.position.lerpVectors(a,b,.5)
    item.quaternion.setFromUnitVectors(up,dir.normalize())
    item.scale.set(width,d,width)
    item.updateMatrix()
  }
  const rocket=new T.Mesh(new T.CylinderGeometry(.066,.115,2.45,9),new T.MeshBasicMaterial({
    color:new T.Color(4.3,1.58,.31),depthWrite:false,transparent:true,
  }))
  rocket.renderOrder=56
  const missiles = [rocket,rocket.clone(),rocket.clone()]
  for (const mesh of missiles) mesh.name = 'Squad breaker'
  // Fade a short plume back along each track. Trails share one draw and
  // begin at the muzzle, so they never extend behind a moving rider.
  const exhaust = new T.CylinderGeometry(.085,.285,1,7,1,true)
  const alpha = []
  for (let i=0;i<exhaust.attributes.position.count;i++) {
    const nose = exhaust.attributes.position.getY(i)>0
    alpha.push(1,nose ? .8 : .64,nose ? .48 : .39,nose ? .85 : 0)
  }
  exhaust.setAttribute('color',new T.Float32BufferAttribute(alpha,4))
  const trails = new T.InstancedMesh(exhaust,new T.MeshBasicMaterial({
    transparent:true,vertexColors:true,depthWrite:false,toneMapped:false,
  }),missiles.length)
  trails.frustumCulled=false
  trails.renderOrder=55
  group.add(...missiles,trails)
  const a=new T.Vector3(), b=new T.Vector3(), p=new T.Vector3()
  return {
    group,
    draw(c:Citadel,t:number,gun:T.Mesh,reduced:boolean) {
      trails.count=0
      trails.material.opacity=reduced ? .36 : .84
      for (let i=0; i<missiles.length; i++) {
        const rocket=missiles[i], shot=c.rockets[i]
        rocket.visible=!!shot
        if (!shot) continue
        const { start,end,fired,duration }=shot
        a.copy(start); b.copy(end)
        const age=clamp((t-fired)/duration)
        rocket.position.lerpVectors(a,b,age)
        rocket.quaternion.setFromUnitVectors(up,dir.subVectors(b,a).normalize())
        rocket.scale.y=1+age*.84
        const length=Math.min(28,a.distanceTo(rocket.position))
        item.position.copy(rocket.position).addScaledVector(dir,-length*.5)
        item.quaternion.copy(rocket.quaternion)
        item.scale.set(1,length,1)
        item.updateMatrix()
        trails.setMatrixAt(trails.count++,item.matrix)
      }
      if (trails.count) trails.instanceMatrix.needsUpdate=true
      const burst=c.burst
      const live=!!burst && c.brokenAt<0 && t<burst.ends
      const firing=live && t>=burst.fires
      sparks.visible=flare.visible=splash.visible=firing
      path.visible=live
      if(!live) return
      const duration=Math.max(.1,burst.ends-burst.fires)
      const progress=clamp((t-burst.fires)/duration)
      const at=(v:T.Vector3,f:number)=>{
        v.set(burst.start.x+(burst.end.x-burst.start.x)*f,0,burst.start.z+(burst.end.z-burst.start.z)*f)
        v.y=dune(v.x,v.z)+.22
        return v
      }
      at(target,progress)
      gun.lookAt(target)
      path.material.opacity=firing ? .3 : reduced ? .59 : .55 + .24*Math.sin(t*9)
      // Warning segments conform to the rolling sand.
      for(let i=0;i<path.count;i++) {
        trace(at(a,i/path.count),at(b,(i+.86)/path.count),.193)
        path.setMatrixAt(i,item.matrix)
      }
      path.instanceMatrix.needsUpdate=true
      if(!firing) return

      const clock=t*3.8
      const count=sparks.count
      flare.position.lerpVectors(hub,target,Math.min(.21,10.98/hub.distanceTo(target)))
      flare.scale.setScalar(reduced ? .94 : 1.16+.41*Math.sin(t*18))
      splash.position.copy(target)
      splash.scale.set(1.22,.34,1.22)
      for(let i=0;i<count;i++) {
        const u=(i/count+clock)%1
        if(i<37) {
          at(p,clamp(progress-u*.084))
          p.x+=1.17*Math.sin(i*41.25); p.z+=1.14*Math.cos(i*7.14)
          p.y+=Math.sin(i*.62)*.37
          trace(a.lerpVectors(flare.position,p,u),b.lerpVectors(flare.position,p,Math.min(1,u+.035)),.066)
        } else {
          const angle=i*2.4
          a.set(target.x+Math.sin(angle)*u*3.3,target.y+u*(1-u)*5.5,target.z+Math.cos(angle)*u*3.3)
          trace(a,b.copy(a).addScaledVector(up,.13),.057)
        }
        sparks.setMatrixAt(i,item.matrix)
      }
      sparks.instanceMatrix.needsUpdate=true
    },
  }
}

function wreck() {
  const seed=sequence(994)
  const particles=new T.BufferGeometry()
  const direction=[],data=[]
  for(let i=0;i<360;i++) {
    const angle=seed()*Math.PI*2
    const speed=2+seed()*13
    direction.push(Math.cos(angle)*speed,seed()*13-3,Math.sin(angle)*speed)
    data.push(seed(),seed(),seed(),i<200 ? 1 : 0)
  }
  particles.setAttribute('position',new T.Float32BufferAttribute(direction,3))
  particles.setAttribute('randomness',new T.Float32BufferAttribute(data,4))
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{ time:{value:0}, scale:{value:0}, heat:{value:0} },
    vertexShader:`
      attribute vec4 randomness;
      uniform float time,scale;
      varying vec4 mood;
      void main(){
        float age=max(0.,time-randomness.z*.43);
        bool chunk=randomness.w>.5;
        vec3 p=position*(chunk ? age : 1.-exp(-age*2.));
        p.y+=chunk ? -age*age*5.4 : age*2.1;
        vec4 eye=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        float width=chunk ? .07+randomness.y*.61 : (3.+randomness.y*6.)*min(age*5.,1.)+age;
        gl_PointSize=clamp(scale*width/max(.3,-eye.z),1.,530.);
        mood=vec4(age,randomness.xyw);
      }`,
    fragmentShader:`
      varying vec4 mood;
      uniform float heat;
      float hash(vec2 p) {
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p) {
        vec2 v=floor(p),a=smoothstep(vec2(0.),vec2(1.),fract(p));
        return mix(mix(hash(v),hash(v+vec2(1,0)),a.x),mix(hash(v+vec2(0,1)),hash(v+1.),a.x),a.y);
      }
      void main() {
        vec2 xy=gl_PointCoord*2.-1.;
        float r=length(xy);
        if(mood.x<=0.||r>1.) discard;
        vec2 p=xy*3.8+vec2(mood.z*46.,mood.x);
        float billow=.55*noise(p)+.3*noise(p*2.67)+.15*noise(p*5.1);
        float phase=mood.x*.74+billow*.3+mood.z*.35;
        float flame=1.-smoothstep(.51,1.11,phase);
        vec3 soot=vec3(.069,.059,.052)*(.6+billow);
        vec3 color=mix(soot,vec3(1.3,.21,.021)*(1.62-billow),flame*heat);
        float opacity=(1.-smoothstep(.15,1.,r+billow*.38))*(1.-smoothstep(.72,4.,mood.x))*.87;
        if(mood.w>.5) {
          opacity=1.-smoothstep(1.7,3.46,mood.x);
          color=mix(vec3(.026),vec3(1.2,.7,.12),flame*heat);
        }
        gl_FragColor=vec4(color,opacity);
      }`,
  })
  const cloud=new T.Points(particles,material)
  cloud.position.copy(hub)
  cloud.frustumCulled=false
  return cloud
}

// Flush segmented light wells echo the imperial floor plates. One recessed
// track marks the playable boundary and the inner track fills with the hold.
function floorSignal() {
  const root = new T.Group()
  root.name = 'Foothold'
  const count = 64
  function track(r: number, width: number) {
    const pieces: number[] = []
    const vertex = (angle: number, radius: number) =>
      pieces.push(radius*Math.cos(angle),radius*Math.sin(angle),0)
    for (let i=0; i<count; i++) {
      const a = i*2*Math.PI/count, b = (i+.86)*2*Math.PI/count
      vertex(a,r-width); vertex(a,r); vertex(b,r)
      vertex(a,r-width); vertex(b,r); vertex(b,r-width)
    }
    const segments = new T.BufferGeometry()
    segments.setAttribute('position',new T.Float32BufferAttribute(pieces,3))
    const mesh = new T.Mesh(segments,new T.MeshBasicMaterial({ color:0xffda94 }))
    mesh.rotation.x = -Math.PI/2
    mesh.rotation.z = Math.PI/2
    root.add(mesh)
    return mesh
  }
  const edge = track(FOOTHOLD_RADIUS,.14)
  const fill = track(FOOTHOLD_RADIUS-.22,.24)
  fill.material.color.setHex(0xfff3cf)
  return {root, draw(c: Citadel) {
    const f = c.foothold
    root.visible = !c.resolution && fightingFor(f)
    if (!root.visible) return
    root.position.set(f.x,.058,f.z)
    edge.material.color.setHex(!f.holding ? 0xffcf78 : outnumbered(f) ? 0xff713d : 0x88f7e2)
    fill.geometry.setDrawRange(0,6*Math.floor(count*f.progress))
  }}
}

function build(scene:T.Scene) {
  const metal=weatheredMetal()
  metal.roughness=.42
  metal.metalness=.5
  const base=palace(metal), tower=spindle(metal), shield=forceField(), shots=salvos()
  const core=weakPoint(), ash=wreck(), root=new T.Group()
  root.name='Imperial command base'
  base.gate.name='Gate'
  shield.name='Impact veil'
  core.name='Active emitter'
  tower.root.name='Suspended sentry'
  const charge=new T.Mesh(new T.CylinderGeometry(.63,.76,1.59,12),new T.MeshStandardMaterial({color:0x554b35,metalness:.46}))
  charge.position.set(PAD.x,.79,PAD.z)
  const beacon=new T.Mesh(new T.CylinderGeometry(.65,.65,.21,16),new T.MeshBasicMaterial({color:0xff9f20}))
  beacon.position.y=.57
  charge.add(beacon)
  const signal=floorSignal()
  root.add(signal.root,base.root,tower.root,shield,shots.group,core,ash,charge)
  scene.add(root)
  return {
    reset() { root.visible=false },
    draw(c: Citadel,t:number,cam:T.PerspectiveCamera,reduced:boolean) {
      root.visible=true
      signal.draw(c)
      const age=c.brokenAt<0 ? -1 : t-c.brokenAt
      base.gate.position.y=smooth((age-.05)/1.53)*13.1
      base.gate.visible=age<1.58
      tower.root.visible=age<2.3
      tower.root.position.y=TOWER.y+Math.sin(t*1.43)*.42 - smooth(age/2.26)*33
      tower.root.rotation.z=.61*smooth(age/1.74)
      tower.shell.rotation.y=t*.24
      core.visible=!!c.weak && age<0
      if (c.weak) core.position.copy(c.weak)
      core.material.uniforms.time.value=reduced ? 0 : t

      const last=c.impact ? t-c.impact.at : Infinity
      shield.visible=last<.92 && age<.52
      if(c.impact && shield.visible) {
        shield.material.uniforms.center.value.copy(c.impact)
        shield.material.uniforms.t.value=t
        shield.material.uniforms.power.value=(1-smooth(last/.92))*(reduced ? .47 : .91)
      }
      ash.visible=age>=0 && age<4.5
      ash.material.uniforms.time.value=age
      ash.material.uniforms.scale.value=cam.projectionMatrix.elements[5]*(typeof window === 'undefined' ? 900 : window.innerHeight)*.6
      ash.material.uniforms.heat.value=reduced ? .39 : 1
      charge.visible=c.burner?.state==='arming' && age<0
      shots.draw(c,t,tower.gun,reduced)
    },
    dispose() { retireBuffers([root],[]); root.removeFromParent() },
  }
}

export function createBastion(scene: T.Scene) {
  let kit: ReturnType<typeof build> | undefined
  return {
    draw(m: Match, cam: T.PerspectiveCamera, outro: number, reduced: boolean) {
      if(!m.citadel) return
      kit ??= build(scene)
      kit.draw(m.citadel,m.time+outro,cam,reduced)
    },
    reset() { kit?.reset() },
    dispose() { kit?.dispose() },
  }
}
