import {
  BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial,
  PlaneGeometry, PointLight, Points, RingGeometry, ShaderMaterial, Vector3, type PerspectiveCamera, type Scene,
} from 'three'
import { BLAST } from '../combat/basin.ts'
import { clamp } from '../combat/geometry.ts'
import type { CombatEvent, Match } from '../shared.ts'
import { sequence } from '../world/field.ts'
import { weatheredMetal } from './caravan.ts'
import { extractor } from './extractor.ts'
import { retireBuffers } from './retire.ts'
import { sandCharge } from './surf.ts'

function fireball() {
  const geo = new BufferGeometry()
  const random = sequence(1875)
  const positions = [], seeds = []
  for (let i=0;i<156;i++) {
    const a = random()*Math.PI*2, d = .1+random()
    positions.push(Math.sin(a)*d,(random()-.26)*1.42,Math.cos(a)*d)
    seeds.push(random(),random(),random(),Number(i<88))
  }
  geo.setAttribute('position',new Float32BufferAttribute(positions,3))
  geo.setAttribute('seed',new Float32BufferAttribute(seeds,4))
  const mat = new ShaderMaterial({
    transparent: true, depthWrite:false,
    uniforms: { age:{value:0}, size:{value:1} },
    vertexShader: `
      uniform float age,size;
      attribute vec4 seed; varying vec4 data;
      void main(){
        float t=max(0.,age-seed.x*.28);
        vec3 p=position*(1.-exp(-t*4.2))*(1.2+seed.z*1.5);
        p.y+=t*(1.25+seed.x*1.8);
        if(seed.w>.5) p=position*t*7.+vec3(0.,2.5*t-6.*t*t,0.);
        vec4 at=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*at;
        float width=seed.w>.5?.025+.055*seed.y : .31+(.72+seed.y)*sqrt(t);
        gl_PointSize=clamp(size*width/max(.1,-at.z),1.,380.);
        data=vec4(t,seed.zyw);
      }`,
    fragmentShader: `
      varying vec4 data;
      float hash(vec2 p){
        vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float field(vec2 p){
        vec2 q=floor(p),u=smoothstep(vec2(0.),vec2(1.),fract(p));
        return mix(mix(hash(q),hash(q+vec2(1,0)),u.x),mix(hash(q+vec2(0,1)),hash(q+1.),u.x),u.y);
      }
      void main(){
        vec2 v=gl_PointCoord-.5;
        float t=data.x, d=length(v)*2.;
        if(d>1.||t<=0.)discard;
        vec2 p=v*7.+data.y*65.+vec2(t,t*.42);
        float noise=field(p)*.58+field(p*2.71)*.28+field(p*6.31)*.14;
        float smoke=smoothstep(.26,1.18,t+data.z*.37+noise*.31);
        float heat=smoothstep(.26,.67,noise+.28-t*.55-d*.31);
        vec3 fire=mix(vec3(1.5,.103,.012),vec3(2.,.96,.38),heat);
        vec3 c=mix(fire,vec3(.047,.037,.032)+noise*.2,smoke);
        float alpha=(1.-smoothstep(.37,1.,d+.31*(noise-.46)))*(1.-smoothstep(.41,2.1,t))*.84;
        if(data.w>.5){ c=vec3(1.,.78,.29);alpha=(1.-d*d)*(1.-smoothstep(.23,.92,t)); }
        gl_FragColor=vec4(c,alpha);
      }`,
  })
  const cloud = new Points(geo,mat)
  cloud.frustumCulled = false
  cloud.visible = false
  return { cloud, mat, at: -100, scale: 1 }
}

function build(scene: Scene) {
  const root = new Group()
  const metal = weatheredMetal(), machine = extractor(metal), charge = sandCharge(metal)
  const ash = Array.from({length: 9},fireball)
  const glow = new PointLight(0xff8238,0,20)
  const shot = new Group(), trail = new Group()
  const exhaust = new MeshBasicMaterial({color:0xffcd75})
  const round = new Mesh(new CylinderGeometry(.083,.147,1.21,10),new MeshBasicMaterial({color:0x463934}))
  const flare = new Mesh(new CylinderGeometry(.117,.025,2.07,10),exhaust)
  flare.position.z = -1.49
  flare.rotation.x = round.rotation.x = Math.PI/2
  shot.add(round,flare)
  for (let i=0;i<19;i++) {
    const haze = new Mesh(new PlaneGeometry(1,1),new MeshBasicMaterial({
      color:0xffdfac,transparent:true,opacity:.2,depthWrite:false,side:DoubleSide,
    }))
    trail.add(haze)
  }
  const mark = new Mesh(new RingGeometry(.93,1,64),new MeshBasicMaterial({
    color:0xff5a2a,transparent:true,opacity:.91,side:DoubleSide,depthWrite:false,
  }))
  mark.rotation.x = -Math.PI/2
  const counter = mark.clone()
  counter.material = mark.material.clone()
  counter.material.color = new Color(0xffdd8a)
  root.add(machine.shell,charge.root,shot,trail,mark,counter,glow,...ash.map(a=>a.cloud))
  scene.add(root)
  let index = 0, blasts = 0, flashAt = -100
  const target = new Vector3()
  function burst(at: number,x: number,y: number,z: number,scale: number) {
    const puff = ash[index++%ash.length]
    puff.at = flashAt = at
    puff.scale = scale
    puff.cloud.scale.setScalar(scale)
    puff.cloud.position.set(x,y,z)
    glow.position.set(x,y,z+1.2)
  }
  return {
    root,
    reset() {
      for (const a of ash) a.at = -100
      flashAt = -100
      blasts = 0
      root.visible = false
    },
    event(e: CombatEvent,t: number) {
      if (e.type === 'rupture') burst(t,e.x,e.y ?? 7,e.z,2.21)
      if (e.type === 'feed') burst(t,e.x,e.y ?? 1.35,e.z,.31)
      if (e.type === 'sabotage') burst(t,e.x,1.3,e.z,.63)
      if (e.type === 'shell' || e.type === 'miss') burst(t,e.x,Math.max(.19,e.y ?? .19),e.z,1.16)
    },
    draw(m: Match, camera: PerspectiveCamera, eyes: boolean, outro: number, reduced: boolean) {
      const h = m.harvest!
      root.visible = true
      const ending = m.status === 'victory' || h.remaining === 0 ? outro : 0
      const clock = m.time + ending
      machine.draw(h,clock,ending,reduced)
      charge.draw(h,clock,m.player,camera.rotation.x,eyes)
      shot.visible = trail.visible = !!h.rocket
      if (h.rocket) {
        const {start,end,fired,duration} = h.rocket
        const u = clamp((m.time-fired)/duration)
        target.set(end.x,end.y,end.z)
        shot.position.set(start.x,start.y,start.z).lerp(target,u)
        shot.lookAt(target)
        trail.children.forEach((cloud,i)=>{
          const v = i/19
          cloud.position.set(start.x,start.y,start.z).lerp(target,Math.max(0,u-v*.53))
          cloud.quaternion.copy(camera.quaternion)
          cloud.rotateZ(v*17)
          cloud.scale.setScalar(v*.49+.063)
          cloud.visible = u>v*.53
        })
      }
      mark.visible = counter.visible = !!h.strike
      if (h.strike) {
        mark.position.set(h.strike.x,.04,h.strike.z)
        counter.position.copy(mark.position)
        mark.scale.setScalar(BLAST)
        counter.scale.setScalar(BLAST*clamp((h.strike.at-m.time)/1.86))
      }
      while (ending>0 && blasts<13 && ending>=blasts*.195) {
        const i = blasts++
        if (!h.remaining) {
          burst(clock, m.player.x + Math.sin(i*2.72)*3, 1.25, m.player.z - 2, 1.3 + i*.26)
        } else {
          burst(clock, Math.sin(i*2.72)*19, Math.max(2,9.4+4*Math.cos(i*3.6)-ending*3.3), -12.3, 3.54+i*.38)
        }
      }
      const pixelDepth = camera.projectionMatrix.elements[5]*window.innerHeight*.58
      for (const a of ash) {
        const age = clock-a.at
        a.cloud.visible = age>=0 && age<2.34
        a.mat.uniforms.age.value = age
        a.mat.uniforms.size.value = a.scale*pixelDepth
      }
      glow.intensity = reduced ? 0 : (ending ? 710 : 92)*clamp(1-(clock-flashAt)/.38)**2
    },
    dispose() {
      retireBuffers([root],[])
      root.removeFromParent()
    },
  }
}

export function createSiege(scene: Scene) {
  let kit: ReturnType<typeof build> | undefined
  return {
    reset() { kit?.reset() },
    event(e: CombatEvent,m: Match) { if (m.harvest) kit?.event(e,m.time) },
    draw(m: Match,cam: PerspectiveCamera,eyes: boolean,outro: number,reduced: boolean) {
      if (!m.harvest) return
      kit ??= build(scene)
      kit.draw(m,cam,eyes,outro,reduced)
    },
    dispose() { kit?.dispose() },
  }
}
