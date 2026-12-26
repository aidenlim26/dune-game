import * as THREE from 'three'
import { elevation, sequence, standards } from './field.ts'
import { air, output, type Palette } from './materials.ts'

/** All the solid structures in one draw call per shadow group. The masonry is
 * built as tapered, offset courses, so the sun picks up the bevels and ledges. */
class Slabs {
  private vertices: number[] = []
  private surfaces: number[] = []
  private faces: number[] = []
  private color = new THREE.Color()

  add(x: number, y: number, z: number, w: number, h: number, d: number, tint: number,
      tw=w, td=d, dx=0, dz=0, yaw=0) {
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const corner = (a: number, b: number, top: boolean) => {
      const u = a * (top ? tw : w) / 2
      const v = b * (top ? td : d) / 2
      return [x + c*u - s*v + (top ? dx : 0), y + (top ? h : 0), z + s*u + c*v + (top ? dz : 0)]
    }
    // Clip the deep corners on heavy stonework to catch narrow slivers
    // of raking light. Keep the light fittings and masts square.
    const bevel = Math.min(tw,td,w,d) > 1.1 ? Math.min(.95,.19*Math.min(tw,td,w,d)) : 0
    const profile = (top: boolean) => {
      const u = 1 - 2*bevel/(top ? tw : w), v = 1 - 2*bevel/(top ? td : d)
      const ring = bevel
        ? [[-u,1],[u,1],[1,v],[1,-v],[u,-1],[-u,-1],[-1,-v],[-1,v]]
        : [[-1,1],[1,1],[1,-1],[-1,-1]]
      return ring.map(([a,b]) => corner(a,b,top))
    }
    const lower = profile(false), upper = profile(true)
    this.color.set(tint)
    const face = (points: number[][]) => {
      const k = this.vertices.length / 3
      for (const point of points) {
        this.vertices.push(...point)
        this.surfaces.push(this.color.r,this.color.g,this.color.b)
      }
      for (let i=2; i<points.length; i++) this.faces.push(k,k+i-1,k+i)
    }
    for (let i=0; i<lower.length; i++) {
      const j = (i+1) % lower.length
      face([lower[i],lower[j],upper[j],upper[i]])
    }
    face(upper)
    face(lower.reverse())
  }

  // Hang the power trunks between service gantries in the same masonry batch.
  cable(a: THREE.Vector3, b: THREE.Vector3, sag: number, radius: number) {
    const bend = a.clone().lerp(b,.5)
    bend.y -= 2*sag
    const tube = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a,bend,b),16,radius,5)
    const start = this.vertices.length/3
    const pos = tube.getAttribute('position')
    for (let i=0; i<pos.count; i++) {
      this.vertices.push(pos.getX(i),pos.getY(i),pos.getZ(i))
      this.surfaces.push(.034,.027,.021)
    }
    for (const i of tube.index!.array) this.faces.push(start+i)
    tube.dispose()
  }

  mesh(p: Palette) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.vertices,3))
    geometry.setAttribute('paint', new THREE.Float32BufferAttribute(this.surfaces,3))
    geometry.setIndex(this.faces)
    geometry.computeVertexNormals()
    const material = new THREE.ShaderMaterial({
      uniforms: p.uniforms,
      name: 'Oxidised steel and stained concrete',
      vertexShader: /* glsl */`
        attribute vec3 paint;
        varying vec3 base;
        varying vec3 pos;
        varying vec3 N;
        void main(){
          pos = position;
          base = paint;
          N = normal;
          gl_Position = projectionMatrix * viewMatrix * vec4(pos,1.);
        }
      `,
      fragmentShader: /* glsl */`
        ${air}
        varying vec3 base;
        varying vec3 pos;
        varying vec3 N;
        void main(){
          vec3 n = normalize(N);
          vec2 plane = abs(n.x) > abs(n.z) ? pos.zy : pos.xy;
          if (abs(n.y) > 0.84) plane = pos.xz;
          vec4 dirt = texture2D(noiseTex, plane * vec2(0.051,0.017));
          vec4 rust = texture2D(noiseTex, plane * vec2(0.43,0.049));
          vec2 panel = plane * vec2(.30,.40);
          vec2 gap = abs(fract(panel)-0.5) / max(fwidth(panel),vec2(0.0001));
          float seam = 1.-smoothstep(0.12,0.7,min(gap.x,gap.y));
          float wear = .54 + .39*dirt.r + .34*rust.r - .31*seam;
          float runoff = smoothstep(.37,.72,.53*dirt.g+.27*rust.a+.20*rust.g);
          float efflorescence = smoothstep(.43,.68,.69*dirt.a+.31*rust.g);
          wear *= .99 + .23*efflorescence - .27*runoff;
          float grime = smoothstep(0.46,0.70,0.32*dirt.g+0.28*rust.r+0.40*rust.a);
          wear *= 1.-0.56*grime;
          float soot = (1.-smoothstep(0.,4.0,abs(pos.x-16.2+4.*(dirt.r-0.5))))*(1.-smoothstep(9.,25.,pos.y));
          if (pos.z< -45.) wear *= 1.-0.8*soot;
          vec3 view = normalize(cameraPosition-pos);
          float lit = max(dot(sun,n),0.);
          float exposure = 1. - .8*shadeTerrain(pos+sun*.83+n*.35).x;
          vec3 light = vec3(.275,.308,.358) * (.77+n.y*.23) + vec3(2.1,1.66,1.12)*lit*exposure;
          float shine = pow(max(0.,dot(n,normalize(view+sun))),24.);
          vec3 patina = mix(vec3(1.03,1.04,1.07),vec3(.98,.66,.51),runoff);
          vec3 c = base * patina * wear * light + vec3(.19,.13,.085)*shine*exposure;
          if(base.r>0.88) c = base * 3.15;
          gl_FragColor = vec4(dustHaze(c,pos),1.);
          ${output}
        }
      `,
    })
    return new THREE.Mesh(geometry,material)
  }
}

const black = 0x292428
const iron = 0x51443c
const bronze = 0xa67a52
const beacon = 0xff9d42

export function citadel(p: Palette) {
  const slabs = new Slabs()
  const random = sequence(11)
  const x = -2, z = -78
  // The opening in the keep is only a narrow slit against the empty sky.
  slabs.add(x, 0, z-7.3, 14,22,6, black,11.7,5.5)
  slabs.add(x, 1, z-3.58, 5.3,17.4,1, 0x130f11)
  // A broken line of hot light recedes inside the gate.
  slabs.add(x, 2.6, z-3.0, .29,15.8,.25, bronze)
  slabs.add(x, 5.2, z-2.8, .105,9.2,.19, 0xff6813)
  for (let i=0; i<4; i++) {
    slabs.add(x, 14.8+i*.65, z-2.8, .15, .38, .19, 0xff6813)
  }
  slabs.add(x, 18.15, z-3.1, 6.31,.42,1.8,iron)
  slabs.add(x, 20.12, z-.82, 11.8,1.4,4.5,0x241d1a)
  for (let i=-4; i<=4; i++) {
    slabs.add(x+i*.82,20.1,z+1.53,.17,1.43,.73,bronze,.19,.85,0,.31)
  }
  slabs.add(x, 21.35, z-1.8, 15.5,1.84,7, 0x463d35)
  slabs.add(x, 21.73, z+1.8, 6.2,0.18,0.24, bronze)
  for (const s of [-1,1]) {
    // Recessed towers, flanking buttresses and tapering outer walls.
    slabs.add(x+7.52*s,-0.5,z,11.0,32.6,14.6,0x827162,7.6,10.2,-1.6*s,-1.1)
    slabs.add(x+8.75*s,-0.2,z+5.6,8.85,29.6,6.5,0x9d8975,5.85,4.8,-1.25*s,-2.26)
    slabs.add(x+4.16*s,0,z+5.6,0.74,29.0,6.0,black,0.68,4.65,0.225*s,-2.1)
    slabs.add(x+3.67*s,1,z+6.12,0.26,28.0,5.3,bronze,0.24,3.95,0.22*s,-2.05)
    slabs.add(x+7.42*s,28.4,z+3.6,6.05,0.34,5.05,black)
    slabs.add(x+7.42*s,28.74,z+3.6,6.06,0.49,5.14,0xb0987c)
    slabs.add(x+6.6*s,31.6,z-1.45,5.62,0.72,8.55,0x776556)
    slabs.add(x+11.28*s,1,z+7.85,1.55,23.75,2.9,0x725f51,1.24,2.41,-1.86*s,-2.45)
    for (let j=0;j<4;j++) {
      const h = 24.2 - j*3.12
      slabs.add(x+s*(13.03+j*3.38),-0.2,z-0.1-j*1.8,4.65,h,14.5,0x776658,2.77,8.8,-2.21*s,-1.93)
      slabs.add(x+s*(13.03+j*3.38),0,z+6.42-j*1.82,1.48,h*0.9,2.4,0x443932,1.12,1.12,-2.2*s,-3.21)
    }
    slabs.add(x+s*30.8,-2,z-8,25.6,13.4,14.5,0x8b755d,21.7,9.1,-0.8*s,-1.35)
    for (let j=0;j<7;j++) {
      const xx = x+s*(19.9+j*3.11)
      slabs.add(xx,0,z-1.2,2.78,10.4,4.2,j%2 ? iron : 0x736154,2.43,2.13,-0.85*s,-2.92)
    }
    // A turbine shaft between splayed, load-bearing piers. A narrow inset
    // lets the dark vertical channel carry all the way to the parapet.
    slabs.add(x+s*5.29,3.5,z+8.43,1.34,24.6,1.17,0x291e1b,.73,.82,-.24*s,-2.45)
    slabs.add(x+s*5.29,6.1,z+8.76,.21,21.92,.43,bronze,.15,.31,-.24*s,-2.24)
    slabs.add(x+s*6.26,1,z+9.65,.92,26.95,1.71,0xa68a70,.55,1.03,-.31*s,-3.45)
    slabs.add(x+s*6.16,9.14,z+9.01,1.41,.44,1.57,iron)
    slabs.add(x+s*6.07,10.56,z+8.79,1.34,.17,1.44,bronze)
    // Recessed galleries in the weathered face of each tower.
    for (const y of [11.8,15.4,23.8,26.6]) {
      const f=(y+0.2)/29.6
      const cx=x+s*(8.75-1.25*f), cz=z+8.85-3.11*f
      const w=y>20 ? 4.6 : 3.8
      slabs.add(cx-s*0.5,y,cz+0.07,w,0.42,0.33,0x160d0c)
      slabs.add(cx-s*0.5,y+0.41,cz+0.22,w+0.43,0.19,0.59,0x534238)
      for (let j=0; j<6; j++) {
        slabs.add(cx-s*0.5-w*0.5+w*(j+0.5)/6,y,cz+0.27,0.1,0.44,0.12,iron)
      }
    }
    // Vent slits with weather lips and a burned-out service bay.
    for (let j=0; j<5; j++) {
      const xx=x+s*(6.58+.49*j)
      slabs.add(xx,17.2,z+7.08,.33,5.56,.32,0x1a1615,.23,.34,-.175*s,-.58)
      slabs.add(xx+s*.18,17.14,z+7.28,.113,5.67,.51,0x967454,.071,.39,-.175*s,-.53)
    }
    slabs.add(x+s*18.4,9.8,z+5.36,2.7,1.55,0.66,black)
    // Lower retaining wall and launch ramp disappear into wind-blown sand.
    slabs.add(x+s*14.2,-1,z+12.2,19.4,9,12.1,0x66574a,17.7,9.5,0,-1.6)
    slabs.add(x+s*14.2,7.36,z+12.2,17.91,0.31,9.92,black)
    slabs.add(x+s*8.7,0,z+20.3,1.81,8.02,14.65,0x58493f,1.3,5.25,0,-4.15)
    for (let j=0;j<3;j++) {
      const xx=x+s*(10.3+j*4.11)
      slabs.add(xx,3.2,z+16.63,2.87,3.6,0.3,black,2.75,0.5,0,-0.81)
      slabs.add(xx,5.5,z+16.9,0.19,0.69,0.22,beacon)
    }
    // The lower outriggers feed each gatehouse. Sag, unequal tower heights
    // and a shorter service line on the scorched side break the symmetry.
    const ox = x+s*27.6, roof = s===1 ? 15.6 : 19.7
    slabs.add(ox,-2,z+1.1,5.43,roof+2,7.3,0x685440,2.74,4.3,.73*s,-2.24)
    slabs.add(ox+.73*s,roof-.4,z-1.1,3.16,.71,4.77,black)
    slabs.add(ox+.73*s,roof+.25,z-.71,2.6,.63,3.2,iron)
    slabs.add(ox+.73*s,roof+.71,z-.43,.42,2.78,.54,black,.18,.22)
    slabs.add(ox+.73*s,roof+3.47,z-.43,.19,.31,.22,beacon)
    for (let i=0; i<2; i++) {
      const socket = new THREE.Vector3(x+s*9.86,26.63-i*.68,z+5.41)
      const junction = new THREE.Vector3(ox+.61*s,roof-i*.47,z+.68)
      slabs.cable(socket,junction,3.58+i*.93,.069-i*.027)
      slabs.add(socket.x,socket.y-.16,socket.z,.72,.32,1.34,iron)
    }
    for (let i=0; i<5; i++) {
      slabs.add(ox+.75*s,roof-2.3+i*.37,z+1.34,1.75,.19,.58,black)
    }
    // Raised servicing gantry above the lower wall and its squat pylons.
    slabs.add(x+s*15.3,8.13,z+13.62,14.6,.37,1.72,iron)
    for (let j=0; j<6; j++) {
      const px=x+s*(8.7+j*2.57)
      slabs.add(px,7.44,z+13.58,.41,1.1,1.28,black)
      slabs.add(px,8.44,z+14.29,.097,.81,.11,iron)
    }
    slabs.add(x+s*15.12,9.18,z+14.29,13.08,.088,.09,bronze)
    // Aerials and service runs establish scale.
    for (let j=0;j<8;j++) {
      const xx=x+s*(4.2+random()*3.91)
      const zz=z+0.1-random()*3.33
      const h=random()**2*4.45+0.44
      slabs.add(xx,32.1,zz,0.1,h,0.12,iron,0.056,0.056)
      slabs.add(xx,32.1,zz,0.25,0.37,0.38,black)
    }
    for (let j=0; j<3; j++) {
      const xx=x+s*(10.82+j*3.38), zz=z-2.03-j*1.8
      const roof=24-j*3.12, h=2.38+random()*2.62
      slabs.add(xx,roof-0.45,zz,0.48,0.79,0.54,iron,0.29,0.33)
      slabs.add(xx,roof,zz,0.18,h,0.17,black,0.092,0.09)
      slabs.add(xx+0.21*s,roof+h*0.58,zz,0.32,0.93,0.19,iron)
      if (j===1) slabs.add(xx,roof+h,zz,0.13,0.144,0.13,beacon)
    }
    slabs.add(x+s*5.4,32.3,z,0.29,5.25,0.28,black,0.095,0.095)
    slabs.add(x+s*5.4,37.52,z,0.14,0.2,0.14,beacon)
  }
  const mesh = slabs.mesh(p)
  mesh.name = 'The split keep'
  return mesh
}

export function bannerGeometry() {
  const pos: number[] = [], st: number[] = [], attributes: number[] = [], widths: number[] = [], index: number[] = []
  const uSteps = 16, vSteps = 24
  for (const [x,z,h,w] of standards) {
    const floor = elevation(x,z)
    const theta = Math.atan2(x,-z)
    const c = Math.cos(theta), s = Math.sin(theta)
    const offset = pos.length / 3
    for (let j=0; j<=vSteps; j++) {
      for (let i=0; i<=uSteps; i++) {
        const u=i/uSteps, v=j/vSteps
        const dx=(u-0.5)*w
        const edge = Math.abs(u-0.5)
        const tail = Math.max(0,1-2.15*edge) * 0.65
        const torn = 0.076*Math.sin(i*2.73+x)+0.041*Math.cos(i*1.6)
        // Use the actual distance below the crossbar for both the pattern and
        // the wind. The cut corners must follow the same curve as the panels.
        const length = v - v*v*(tail+torn)/(h*0.61)
        pos.push(x+c*dx-0.135*s,floor+h-0.122-length*h*0.61,z+s*dx+0.135*c)
        st.push(u,length)
        attributes.push(c,s,h,x*1.221+z)
        widths.push(w)
        if(i<uSteps && j<vSteps) {
          const k=offset+j*(uSteps+1)+i
          index.push(k,k+uSteps+1,k+1,k+1,k+uSteps+1,k+uSteps+2)
        }
      }
    }
  }
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  geom.setAttribute('uv',new THREE.Float32BufferAttribute(st,2))
  geom.setAttribute('mast',new THREE.Float32BufferAttribute(attributes,4))
  geom.setAttribute('clothWidth',new THREE.Float32BufferAttribute(widths,1))
  geom.setIndex(index)
  return geom
}

export function flags(p: Palette) {
  const supports = new Slabs()
  for (const [x,z,h,w] of standards) {
    const floor = elevation(x,z)
    const theta = Math.atan2(x,-z)
    const c = Math.cos(theta), s = Math.sin(theta)
    supports.add(x,floor-0.3,z,0.96,1.37,0.7,iron,0.34,0.33,0,0,theta)
    supports.add(x,floor+0.69,z,0.44,0.13,0.41,bronze,0.4,0.4,0,0,theta)
    supports.add(x,floor+0.94,z,0.21,h-0.79,0.19,black,0.089,0.094,0,0,theta)
    supports.add(x,floor+h-0.33,z,0.145,0.62,0.15,bronze,0.033,0.03,0,0,theta)
    supports.add(x,floor+h-0.15,z,w+0.38,0.066,0.094,bronze,w+0.38,0.094,0,0,theta)
    for (const side of [-1,1]) {
      const d = side*(w/2+0.12)
      supports.add(x+c*d,floor+h-0.21,z+s*d,0.055,0.175,0.072,iron)
    }
  }
  const bases = supports.mesh(p)
  bases.name = 'Standards'
  bases.castShadow = true
  const geom = bannerGeometry()
  const wave = /* glsl */`
    uniform float t;
    attribute vec4 mast;
    vec3 ripple(vec3 rest, vec2 st) {
      float u=st.x, v=st.y;
      float phase=mast.w + 2.58*t - 4.32*v;
      float air=(0.75+0.34*sin(t*1.7+mast.w)+0.13*sin(3.2*t+u*1.4))*v;
      float fold=(0.083*sin(u*12.+phase)+0.045*sin(u*26.+phase*2.))*smoothstep(0.,0.32,v);
      float billow=0.14*sin(phase-4.3*v+1.88*u)*v + fold;
      vec3 front = vec3(-mast.y,0.,mast.x);
      // Divert the gust around the pole before adding the smaller ripples.
      vec3 gust=vec3(-0.23*mast.z*air*pow(v,0.57),0.,0.18*air);
      gust -= front*min(0.,dot(gust,front));
      rest += gust + front*(billow+0.10*smoothstep(0.,0.31,v)+0.085*v);
      rest.y += 0.48*air*air+0.07*v*sin(phase*2.+4.*u);
      return rest;
    }
  `
  const fabric = new THREE.ShaderMaterial({
    name: 'Crimson split-tail standard',
    uniforms: p.uniforms, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${wave}
      attribute float clothWidth;
      varying vec2 st;
      varying vec3 pos;
      varying vec3 surface;
      void main(){
        st=uv;
        pos=ripple(position,uv);
        // Evaluate the local tangents of the cloth so light travels smoothly
        // around a fold even as it moves through a coarsely tessellated panel.
        float stepUV=0.004;
        vec3 across=vec3(mast.x,0.,mast.y)*(stepUV*clothWidth);
        vec3 drop=vec3(0.,-0.61*stepUV*mast.z,0.);
        vec3 right=ripple(position+across,uv+vec2(stepUV,0.))-pos;
        vec3 down=ripple(position+drop,uv+vec2(0.,stepUV))-pos;
        surface=normalize(cross(down,right));
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }
    `,
    fragmentShader: /* glsl */`
      ${air}
      varying vec2 st;
      varying vec3 pos;
      varying vec3 surface;
      void main(){
        vec3 normal=normalize(gl_FrontFacing ? surface : -surface);
        // Project the title sigil into the weave. Work in the 80 x 96 units
        // of public/sigil.svg with a heavier stroke for viewing at a distance.
        vec2 mark=(st-vec2(0.5,0.31))*vec2(121.,391.)+vec2(0.,45.);
        float x=abs(mark.x), y=mark.y;
        float aa=max(0.5,0.40*length(fwidth(mark)));
        float seam=1.-smoothstep(-aa,aa,abs(x-52.4)-1.24);
        float ring=max(abs(length(mark-vec2(0.,45.))-32.)-2.05,min(7.5-x,25.-y));
        float u=mark.x/38.;
        float ridge=max(abs(y-59.-(18.-22.*abs(u))*u)-1.73,x-38.);
        float v=(mark.x-7.)/(mark.x<7. ? 30. : 22.);
        float lee=max(abs(y-66.-(14.-(v<0. ? 17. : 15.)*abs(v))*v)-1.56,abs(mark.x-3.)-26.);
        float gold=max(1.-smoothstep(-aa,aa,min(ring,min(ridge,lee))),0.72*seam);
        float tip=min(min(y,55.-y), min(y*0.111,(55.-y)*0.68)-x);
        float pommel=min(y-73.,(94.-y)*0.157-x);
        float blade=smoothstep(-aa,aa,max(tip,pommel));
        vec4 weave=texture2D(noiseTex,st*vec2(1.,3.23));
        float weather=smoothstep(0.51,1.,st.y+0.43*(weave.g-0.5));
        vec3 base=mix(vec3(0.321,0.016,0.006),vec3(0.83,0.44,0.157),gold);
        base = mix(base,vec3(1.,0.76,0.41),blade);
        base = mix(base,vec3(0.56,0.34,0.16),weather*0.37);
        float ndl=dot(normal,sun);
        vec3 lit=vec3(0.39,0.32,0.30)+max(0.,ndl)*vec3(1.29,1.00,0.78);
        lit+=max(0.,-ndl)*vec3(0.42,0.12,0.04);
        vec3 c=base*lit*(0.58+weave.r*0.61+weave.b*0.16)*(0.93+0.07*cos(33.*st.x));
        gl_FragColor=vec4(dustHaze(c,pos),1.);
        ${output}
      }
    `,
  })
  const cloth = new THREE.Mesh(geom,fabric)
  cloth.name = 'Banners'
  // The depth pass uses exactly the same folds as the visible cloth.
  const depth = new THREE.MeshDepthMaterial({depthPacking: THREE.RGBADepthPacking,side: THREE.DoubleSide})
  depth.onBeforeCompile = shader => {
    shader.uniforms.t = p.uniforms.t
    shader.vertexShader = wave + shader.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = ripple(position,uv);')
  }
  cloth.customDepthMaterial=depth
  cloth.castShadow=true
  return [bases,cloth]
}
