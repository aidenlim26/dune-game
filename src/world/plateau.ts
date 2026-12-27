import * as T from 'three'
import { RADIUS, dune } from '../command.ts'
import { SUN_DIR, elevation, ramp, sequence } from './field.ts'
import type { Biome } from './biome.ts'
import { type Palette, groundMaterial } from './materials.ts'
import { plateauRim } from './stone.ts'
import { skyDome } from './sky.ts'

// A metre and a half between samples in play, then space rows out toward
// the dune sea. Shared grid edges prevent cracks on the boundary.
export function plateauGeometry() {
  const span = 150
  const size = 2 * span + 1
  const coordinate = (i: number) => {
    const outside = Math.max(0, Math.abs(i) - 128)
    return i * 1.5 + Math.sign(i) * outside * outside * .46
  }
  const points = new Float32Array(size * size * 3)
  const light = new Float32Array(size * size)
  const indices: number[] = []
  const heights = (x: number, z: number) => {
    const r = Math.hypot(x, z)
    return dune(x,z) + (r < RADIUS ? 0 : elevation(x,z) * ramp(RADIUS,335,r))
  }
  for (let j = -span; j <= span; j++) {
    const z = coordinate(j)
    for (let k = -span; k <= span; k++) {
      const x = coordinate(k)
      const i = (j + span) * size + k + span
      const y = heights(x,z)
      points.set([x, y, z], i * 3)
      let angle = 0
      for (const d of [5, 14, 24, 37]) {
        angle = Math.max(angle, (heights(x+SUN_DIR.x*d, z+SUN_DIR.z*d) - y) / d - SUN_DIR.y)
      }
      light[i] = 1 - .78 * ramp(-.001,.095,angle)
      if (j < span && k < span) indices.push(i,i+size,i+1,i+1,i+size,i+size+1)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(points,3))
  geo.setAttribute('visibility', new T.BufferAttribute(light,1))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// A distant, irregular haboob with two wind speeds. The horizon has a
// fixed position, so the wall of dust has parallax when circling the base.
function storm(p: Palette) {
  const mat = new T.ShaderMaterial({
    uniforms: p.uniforms, transparent: true, side: T.BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 pos;
      void main(){
        pos=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D noiseTex;
      uniform float t;
      varying vec3 pos;
      void main(){
        vec3 v=normalize(pos-cameraPosition);
        vec2 flow=vec2((pos.x*.91+pos.z*.42)*.003 + t*.00086,pos.y*.0062);
        vec4 a=texture2D(noiseTex,flow*vec2(.41,.52));
        vec4 b=texture2D(noiseTex,flow+vec2(a.g*.14,t*.0018));
        vec4 c=texture2D(noiseTex,flow*3.1+vec2(.25*a.r,t*.004));
        float body=a.g*.51+b.r*.33+c.a*.16;
        float top=pos.y+22.-body*238.;
        float mask=(1.-smoothstep(-19.,4.,top))*smoothstep(-80.,-20.,pos.y)*(1.-smoothstep(79.,101.,pos.y));
        float weight=1.-smoothstep(-.04,.45,v.y);
        vec3 col=mix(vec3(.54,.39,.26),vec3(1.7,1.3,.82),clamp(.6*body+.49*smoothstep(-45.,-1.,top),0.,1.));
        gl_FragColor=vec4(col,mask*weight);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const curtain = new T.Mesh(new T.CylinderGeometry(337,321,205,96,1,true),mat)
  curtain.position.y = 42
  curtain.renderOrder = -12
  return curtain
}

function flotilla() {
  const root = new T.Group()
  // The huge polished vessel hovers away from the tower's aim line.
  const hull = new T.MeshStandardMaterial({color:0xafa99a,metalness:.89,roughness:.17})
  const orb = new T.Mesh(new T.SphereGeometry(22,64,48), hull)
  const belt = new T.MeshStandardMaterial({color:0x443d31,metalness:.8,roughness:.43})
  const ring = new T.TorusGeometry(1, .011,6,96)
  for (const height of [-18,-17.4,-14,-13.2,-12,-8,-3.7,-3,-2.4,2,3,12,13,16]) {
    const seam = new T.Mesh(ring,belt)
    seam.scale.setScalar(Math.sqrt(22**2-height**2))
    seam.rotation.x = Math.PI/2
    seam.position.y = height
    orb.add(seam)
  }
  const seed = sequence(183)
  const blocks = new T.InstancedMesh(new T.BoxGeometry(),belt,230)
  const point = new T.Object3D()
  for (let i = 0; i < blocks.count; i++) {
    const a = seed()*Math.PI*2, y = -22 + 41*seed()
    const r = Math.sqrt(22**2-y**2)
    point.position.set(Math.sin(a)*r,y,Math.cos(a)*r)
    point.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),point.position.clone().normalize())
    point.scale.set(1.4+seed()*2, .15+seed()*.8, .26+seed()*.53)
    point.updateMatrix()
    blocks.setMatrixAt(i,point.matrix)
  }
  orb.add(blocks)
  orb.rotation.z = -.39
  orb.position.set(-4,104,-81)
  root.add(orb)
  return root
}

export function plateau(p: Palette): Biome {
  const root = new T.Group()
  root.name = 'The wind plateau'
  const blank = new T.DataTexture(new Uint8Array(4),1,1)
  blank.needsUpdate = true
  const local = { ...p, uniforms: { ...p.uniforms, lightingMap: { value: blank } } }
  const floor = new T.Mesh(plateauGeometry(), groundMaterial(local, true))
  floor.receiveShadow = true
  const flotillaRoot = flotilla()
  const sky = skyDome(p)
  root.add(floor,sky,plateauRim(local),storm(p),flotillaRoot)
  return {
    root, sun: 0xffe7c7, sunPower: 5.46, sky: 0xffefdd, bounce: 0xe4be94, skyPower: 1.14,
    fog: 0xeed6b7, density: .00304, env: .67, exposure: 1.04,
    update(dt) { flotillaRoot.rotation.y += dt * .0015 },
    setQuality() { /* The backdrop and terrain share the world detail setting. */ },
    dispose() { blank.dispose() },
  }
}
