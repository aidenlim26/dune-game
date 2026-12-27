import {
  CylinderGeometry, DataTexture, Group, InstancedMesh, LinearFilter, MeshBasicMaterial,
  Object3D, PlaneGeometry, TorusGeometry, type Material, type PerspectiveCamera, type Scene,
} from 'three'
import { dune, REARM, type Citadel } from '../command.ts'
import { signedAngle, smooth } from '../combat/geometry.ts'
import { createFighter } from '../fighters/index.ts'
import type { Actor, Match } from '../shared.ts'
import { sequence } from '../world/field.ts'
import { arsenal } from './arsenal.ts'
import { crest, saddle } from './approach.ts'
import { Assembly, weatheredMetal } from './caravan.ts'
import { retireBuffers } from './retire.ts'
import { launcher } from './surf.ts'
import { carapace, worm } from './worm.ts'

// The crown and mantle follow the skull and rib cage through surrender or
// collapse. The ruler has no blade and never joins the melee simulation.
function regalia(metal: Material) {
  const king = createFighter('guard')
  const coronet = new Assembly(), collar = new Assembly()
  const gold = 0xf2bb63, onyx = 0x301c19
  for (let i=0; i<5; i++) {
    coronet.add(new TorusGeometry(.154 - .005*i, .009, 6, 40),
      i === 2 ? onyx : gold, 0, .057+i*.014, .001, Math.PI/2)
  }
  for (let i=0; i<27; i++) {
    const a = i*2*Math.PI/27, h = .067 + .062*Math.cos(3*a)**4
    coronet.drum(i%3 ? 0xb68947 : gold, .134*Math.sin(a), .123+h/2, -.134*Math.cos(a), .009, h, 0, 0, .004)
  }
  for (let i=0; i<7; i++) {
    const r = .172 + i*.024
    collar.add(new TorusGeometry(r,.013,8,48).scale(1,.76,1), i%3===1 ? onyx : gold,
      0,.504-i*.018,.005,Math.PI/2)
  }
  // A pleated mantle, cut away at the front for the arms.
  const pleats = new CylinderGeometry(.315,.421,1.26,88,10,true,-1.91,3.82)
  const v = pleats.getAttribute('position')
  for (let i=0; i<v.count; i++) {
    const fold = .055 * Math.sin(i % 89 * Math.PI * .5)
    const hem = (.63-v.getY(i))/1.26
    v.setXYZ(i,v.getX(i)*(1+fold),v.getY(i),v.getZ(i)*(.76+fold)+hem*.11)
  }
  pleats.computeVertexNormals()
  collar.add(pleats,0x7f1b11,0,-.19,.018)
  for (const sign of [-1,1]) {
    collar.box(0x802d1c,sign*.089,.161,-.18,.112,.46,.03,.01,sign*-.12)
    collar.box(gold,sign*.139,.164,-.199,.011,.46,.015,.003,sign*-.12)
  }
  const crown = coronet.bake(metal), mantle = collar.bake(metal)
  king.head.add(crown)
  king.chest.add(mantle)
  king.root.scale.setScalar(1.06)
  king.root.name = 'Sovereign'
  return { root: king.root,
    draw(a: Actor, dt: number, time: number, outcome: Citadel['resolution']) {
      king.root.position.set(a.x,0,a.z)
      king.root.rotation.y = a.yaw
      if (outcome === 'captured') king.kneel(dt,time)
      else king.update(a,dt,time)
      king.bladeBase.parent!.scale.setScalar(.001)
    },
    dispose() {
      crown.geometry.dispose()
      mantle.geometry.dispose()
      king.dispose()
    },
  }
}

function wakes() {
  const size = 64, pixels = new Uint8Array(size*size*4)
  const rand = sequence(8703)
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    const r = Math.hypot(i-32,j-32)/32
    const a = Math.max(0, 1-r*r)**3 * (76 + rand()*39 + 17*Math.sin(i*.5 + Math.cos(j*.58)))
    pixels.set([255,255,255,a],4*(i+j*size))
  }
  const tex = new DataTexture(pixels,size,size)
  tex.magFilter = tex.minFilter = LinearFilter
  tex.needsUpdate = true
  const clouds = new InstancedMesh(new PlaneGeometry(1,1), new MeshBasicMaterial({
    map:tex, color:0xe6bb89, depthWrite:false, transparent:true,
  }), 320)
  clouds.frustumCulled = false
  return clouds
}

export function createExpedition(scene: Scene) {
  const root = new Group(), metal = weatheredMetal()
  const tube = launcher(metal), skin = carapace(), dust = wakes(), stamp = new Object3D()
  const armory=arsenal(root,metal,dust.material.map!)
  const kit = new Assembly()
  kit.drum(0x3d2b22,0,0,0,.152,.55)
  for (let i=0;i<6;i++) kit.drum(i%2 ? 0xb1894f : 0xf8ba4c,0,.1*i-.25,0,.158,.037)
  const pack = kit.bake(metal)
  const lines = new Assembly()
  for (const s of [-1,1]) {
    lines.drum(0x281e13,s*.558,.344,-.55,.019,1.184,.48,s*.505)
    lines.drum(0xb49971,s*.557,.345,-.55,.009,1.221,.478,s*.52)
  }
  const lead = lines.bake(metal)
  const mounts = Array.from({length:10},() => {
    const body = worm(false,skin)
    const ropes = Array.from({length:5}, () => lead.clone())
    root.add(body.group,...ropes)
    return { body, ropes, yaw:0, turn:0, active:false }
  })
  let emperor = regalia(metal)
  root.add(tube,pack,dust,emperor.root)
  scene.add(root)

  function draw(match: Match, p: Actor, cam: PerspectiveCamera, pov: boolean, dt: number, outro: number, reduced=false) {
    const c = match.citadel!
    const time = match.time
    root.visible = true
    dust.count = 0
    for (const m of c.mounts) {
      const kit = mounts[m.id], { body, ropes } = kit
      const elapsed = m.landedAt < 0 ? 0 : time - m.landedAt
      const sink = m.landedAt === 0 ? 1 : smooth(elapsed/.86)
      const s = Math.sin(m.yaw), co = Math.cos(m.yaw)
      const dx = cam.position.x-m.x, dz = cam.position.z-m.z
      const along = dx*s+dz*co, across = dx*co-dz*s
      // On a cross-country detour the camera can end up inside a passing
      // mount. Cull its shell while the lens is under that section of hide.
      const under = m.id!==0 && along > -6 && along < 24 && Math.abs(across)<4.16 &&
        cam.position.y<dune(cam.position.x,cam.position.z)+3.86-sink*6.8
      body.group.visible = sink < 1 && !under
      for (let i=0;i<5;i++) {
        const a = match.actors[m.id*5+i], line = ropes[i]
        line.visible = a.id !== 0 && m.landedAt < 0
        if (!line.visible) continue
        line.position.set(a.x, dune(m.x,m.z)+crest(m,time)-.09,a.z)
        line.rotation.y = m.yaw
      }
      if (!body.group.visible) continue
      const ground = dune(m.x,m.z)
      const turn = !kit.active || dt < .0001 ? 0 : signedAngle(m.yaw-kit.yaw)/dt
      kit.turn += (turn-kit.turn)*(1-Math.exp(-dt*5))
      kit.yaw = m.yaw
      kit.active = true
      body.group.position.set(m.x,ground - sink*6.8,m.z)
      body.group.rotation.y = m.yaw
      body.draw(time+m.id*.203,3.85,crest(m,time),kit.turn*2.96+Math.sin(time*1.47+m.id)*.7,
        d => smooth((Math.abs(d)-3.6)/9)*(dune(m.x+s*d,m.z+co*d)-ground))
      for (let i=0;i<32;i++) {
        const u = (time*.8 + i*.38197 + m.id*.37)%1
        const d = -3.45+u*22, side = (i%2 ? 1 : -1)*(3.46+u*3+Math.cos(i*9.15))
        const x = m.x+d*s+side*co, z = m.z+d*co-side*s
        const r = (1-sink)*Math.sin(u*Math.PI)
        stamp.position.set(x,dune(x,z)+.19+r*(.8+Math.sin(i)*.71),z)
        stamp.quaternion.copy(cam.quaternion)
        stamp.scale.set(10*r,7*r,1)
        stamp.updateMatrix()
        dust.setMatrixAt(dust.count++,stamp.matrix)
      }
    }
    if (dust.count) dust.instanceMatrix.needsUpdate = true
    armory(match,p,cam,pov,reduced)
    tube.visible = !!c.launcher && p.hp>0 && p.action==='idle'
    if (tube.visible) {
      const yaw = cam.rotation.y, pitch = cam.rotation.x
      const duty = saddle(c.mounts[0],time)
      const y = dune(p.x,p.z) + crest(c.mounts[0],time)*duty
      const recoil = Math.max(0,1-(REARM-c.reload)/.32)**2
      const side = pov ? .374 : .243, forward = .21 - recoil*.14
      tube.position.set(p.x+Math.cos(yaw)*side-Math.sin(yaw)*forward,
        y + (pov ? 1.29 : 1.545 - duty*.061) + Math.sin(pitch)*forward,
        p.z-Math.sin(yaw)*side-Math.cos(yaw)*forward)
      tube.rotation.set(pitch+.135*recoil,yaw,0,'YXZ')
    }
    const carrier = c.burner?.state==='moving' && c.burner.ids.find(i => match.actors[i].hp>0)
    pack.visible = !!carrier
    if (carrier) {
      const a = match.actors[carrier], m = c.mounts[Math.floor(carrier/5)]
      const rise = saddle(m,time)
      const y = rise ? dune(m.x,m.z) + crest(m,time)*rise : dune(a.x,a.z)
      pack.position.set(a.x+.27*Math.sin(a.yaw),y+1.19,a.z+.27*Math.cos(a.yaw))
      pack.rotation.set(-.24,a.yaw,0,'YXZ')
    }
    emperor.draw(match.actors[100],dt,time+outro,c.resolution)
  }

  return {
    draw,
    reset() {
      root.visible = false
      for (const m of mounts) { m.active = false; m.turn = 0 }
      // Start the next encounter without a previous fall or captive pose.
      emperor.dispose()
      emperor = regalia(metal)
      root.add(emperor.root)
    },
    dispose() {
      emperor.dispose()
      retireBuffers([root],[])
      root.removeFromParent()
    },
  }
}
