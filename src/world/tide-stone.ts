import * as THREE from 'three'
import { elevation, ramp, sequence } from './field.ts'
import { output } from './materials.ts'
import { air, type TideUniforms } from './tide-air.ts'

type Point = [x: number, y: number, z: number]

// The same profile seen above the strand also appears in the pools. Rasterise
// the highest projected edge and its range in each bearing once at creation.
// This avoids a second render of the fighters, their shadows and the army.
function skyline(g: THREE.BufferGeometry) {
  const width = 2048
  const profile = new Uint8Array(width * 4)
  const p = g.getAttribute('position'), ix = g.getIndex()!
  const bearing = new Float32Array(p.count), distance = new Float32Array(p.count)
  for (let i = 0; i < p.count; i++) {
    bearing[i] = (.5+Math.atan2(p.getX(i),-p.getZ(i))/(Math.PI*2))*width
    distance[i] = Math.hypot(p.getX(i),p.getZ(i))
  }
  function edge(a: number, b: number) {
    let u = bearing[a], v = bearing[b]
    if (Math.abs(v-u) > width*.5) {
      if (v > u) u += width
      else v += width
    }
    const start = Math.ceil(Math.min(u,v)), stop = Math.floor(Math.max(u,v))
    for (let j = start; j <= stop; j++) {
      const f = v === u ? 0 : (j-u)/(v-u)
      const d = distance[a]*(1-f) + distance[b]*f
      const h = (p.getY(a)*(1-f)+p.getY(b)*f)/d
      const i = (j & (width-1))*4
      if (h*150 <= profile[i]) continue
      profile[i] = Math.min(255,Math.round(h*150))
      profile[i+1] = Math.min(255,Math.round(d))
    }
  }
  for (let i=0; i<ix.count; i+=3) {
    const a = ix.getX(i), b = ix.getX(i+1), c = ix.getX(i+2)
    edge(a,b)
    edge(b,c)
    edge(c,a)
  }
  const profileMap = new THREE.DataTexture(profile,width,1)
  profileMap.name = 'Enfeil · reflected headlands'
  profileMap.wrapS = THREE.RepeatWrapping
  profileMap.magFilter = profileMap.minFilter = THREE.LinearFilter
  profileMap.needsUpdate = true
  return profileMap
}

function relief() {
  const xyz: number[] = [], attrib: number[] = [], faces: number[] = []
  const random = sequence(912)
  const tau = Math.PI*2
  const signed = () => random()-.5
  const { sin, cos, abs, pow } = Math
  function vertex(x: number, y: number, z: number, tint: number, seam: number, ao: number) {
    xyz.push(x,y,z)
    attrib.push(tint,seam,ao)
  }
  function finish() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3))
    g.setAttribute('stone',new THREE.Float32BufferAttribute(attrib,3))
    g.setIndex(faces)
    xyz.length = attrib.length = faces.length = 0
    return g
  }

  // Loft chipped cross sections rather than scaling a cone. Each joint has
  // a recessed fracture, two offsets and a lightly chamfered broken crown.
  function pillar(x: number, z: number, base: number, h: number, r: number, dx: number, dz: number) {
    const n = random() < .84 ? 6 : 5
    const start = xyz.length/3
    const rotation = .26 + signed()*.35, tint = .64+random()*.58
    const slope = signed()*.56
    const crack = .26 + .48*random(), bevel = Math.min(.057,.095*r/h)
    for (let j=0; j<n; j++) {
      const a = j*tau/n+rotation+signed()*.093
      const radius = r*(1+signed()*.15)
      const px = cos(a)*radius, pz = sin(a)*radius
      const tilt = (slope*sin(a)+signed()*.18)*r
      const next = (j+1)%n
      const rings = [0,crack,crack+bevel*.67,1-bevel,1]
      for (let i=0; i<rings.length; i++) {
        const q = rings[i]
        const scale = [1.14,1,.957,.91,.82][i]+signed()*.041
        const bend = q*(.58+.42*q)
        vertex(x+px*scale+dx*bend,base+h*q+tilt*q,z+pz*scale+dz*bend,
          tint,j%2,[.23,.84,.71,1,1.24][i])
        if (i > 0) {
          const a = start+5*j+i-1, b = start+5*next+i-1
          faces.push(a,a+1,b, b,a+1,b+1)
        }
      }
      if (j>0 && j<n-1) faces.push(start+4,start+5*(j+1)+4,start+5*j+4)
    }
  }

  // A faulted tuff ridge behind the columns. Gullies on its top persist all
  // the way down the escarpment. The second rim only peeks out in the gaps.
  for (let layer=0; layer<2; layer++) {
    const steps = layer ? 192 : 228
    const start = xyz.length/3
    const band = layer ? 5 : 7
    for (let j=0; j<=steps; j++) {
      const q = j/steps, a = -q*4.03-.249
      const u = q*135+layer*72
      const ridge = .28+.53*abs(sin(u*.087+.58))+.23*sin(u*.45)+.15*cos(u*.97)+.083*signed()
      const fall = ramp(0,.06,q) * ramp(1,.86,q)
      const h = (layer ? 25+ridge*68 : 6+ridge*32)*fall
      const r = layer ? 192+27*sin(6*a) : 83+10*sin(a*8)+9*cos(a*3)
      const d = 4.6*sin(.7*u)+1.5*sin(.13*u)+1.7*signed()
      for (let k=0; k<band; k++) {
        const f = k/(band-1)
        const radius = r + (layer ? 69 : 24)*pow(f,1.5) + d + signed()*5
        const y = -5+(h+5)*f + signed()*(k ? 3.5 : 0)
        vertex(radius*sin(a),y,-radius*cos(a),.6+random()*.5,-1,.31+f*.68)
        if (k*j) {
          const i = start+j*band+k
          faces.push(i-band-1,i-1,i, i,i-band,i-band-1)
        }
      }
    }
  }

  const firstSolid = faces.length
  // Corrugated aprons beneath two converging column fans. The front foot
  // folds back from the troop lanes before projecting into the water.
  for (let side=0; side<2; side++) {
    for (let row=0; row<4; row++) {
      const total = side ? 75 : 95
      for (let i=0; i<total; i++) {
        const q = (i+row*.41)/total
        const w = i+.43*row
        const z = side ? 3+q*102 : 7-q*122
        const line = side ? -55+q*43+7*cos(q*7) : -43+q*21-4*sin(q*4.6)
        const x = line-1.4*row+.65*side*row + 1.6*sin(.28*w)+1.1*sin(.07*w)
        const p = 1.12+.34*sin(w*.18)+.18*sin(w*.41)+signed()*.2
        const up = side ? .86 : .33+1.1*ramp(.19,.38,q)*ramp(.9,.48,q)
        const end = side ? ramp(1,.74,q) : ramp(1,.87,q)
        const height = (side ? [5,13,21,28] : [4,10,16,23])[row]*p*up*end
        const h = Math.max(1.7,height+3+signed()*Math.min(5,height*.65))
        if (row === 0 && random() < .21) continue
        const tilt = side ? -.13+.24*sin(.095*w) : -.23+.112*sin(.17*w)
        pillar(x+signed()*.23,z,-1.65,h,.79+.32*random(),h*tilt,h*(.06+.11*sin(.11*w)))
      }
    }
  }

  // Jagged residual sea stacks. Sweep notched outlines up a bending spine,
  // leaving fluted splinters and a slanting, wave-cut pedestal.
  function stack(x: number,z: number,r: number,h: number,lean: number,steps=14) {
    const n = steps+2, start = xyz.length/3, phase = random()*tau
    const ribs = Array.from({length:n},() => .73+.48*random())
    const tilt = signed()*.55
    const taper = .66+signed()*.72
    for (let j=0; j<=steps; j++) {
      const f = j/steps
      const sx = x+lean*f+sin(f*10+phase)*r*.087
      const sz = z+r*.15*sin(f*7+phase)
      const waist = .89+.077*sin(f*16+phase)+.11*signed()+.37*pow(1-f,6)
      // Flat fragments survive along one side of each fractured crown.
      const step = .22*ramp(.71,.82,f)+.33*ramp(.39,.52,f)
      const width = r*(.09+.81*pow(1-f,taper)+.4-.67*step)*waist
      for (let k=0; k<n; k++) {
        const a = k*tau/n+.17*f+.054*signed()
        const notch = ramp(.67,1,f)*(.5+.48*cos(a+phase))
        const d = width*(ribs[k]+signed()*.24)*(1-.54*notch)
        const y = -3+(h+3)*f+tilt*d*cos(a)+Math.min(2.5,h*.13)*signed()-notch*h*.151
        vertex(sx+cos(a)*d,y,sz+sin(a)*d*.77,.66+.32*random(),-1,.53+.42*ramp(0,.32,f))
        const i = start+j*n+k, b = start+j*n+(k+1)%n
        if (j) faces.push(i-n,i,b, i-n,b,b-n)
        if (j===steps && k>0 && k<n-1) faces.push(start+j*n,b,i)
      }
    }
  }

  // Preserve an open sightline along the brightest shaft of sky.
  const reefs: Point[] = []
  for (const [x,z,r,h,lean] of [
    [-20,-115,16,33,-10],[-9,-123,5,14,-1.8],[1,-153,5,8,2],
    [32,-139,11,30,6],[22,-143,5.4,16,3.5],[47,-144,5,9,3],
    [103,-129,15,21,-7],[122,-137,7,28,-8],[101,-108,4,11,-2],
    [170,-72,32,46,9],[183,-50,12,21,-4],[106,-13,7,16,-3],
    [109,2,8,27,6],[128,11,4,9,1],[143,72,33,48,3],
    [76,88,28,23,10],[55,52,13,19,2],[-65,13,15,24,-3],
  ]) {
    stack(x,z,r,h,lean)
    reefs.push([x,r,z])
    for (let m=0; m<3; m++) {
      const f = .24+random()*.54
      const sign = m%2 ? 1 : -1
      stack(x+r*sign*(.47+random()*.49),z+r*signed(),r*(.27+.34*random()),h*f,lean*f,8)
    }
  }
  // Stepped fractures at the toe, low enough to see the armies beyond.
  // Negative space between the four groups keeps the approach lanes open.
  for (const [cx,cz,reach,high] of [
    [-27,-52,9,5],[-32,-19,8,3.9],[-19,-11,4,1.56],[21,17,5,2.8],
  ]) {
    for (let j=0; j<21; j++) {
      const x=cx+signed()*reach, z=cz+signed()*reach
      const r=.34+random()*.83
      const h=high*(.27+.82*random())*r
      pillar(x,z,elevation(x,z)-h*.29,h,r,-h*.32,h*signed()*.45)
    }
  }
  // Each closed stack has outward-facing triangles. Skip only the back
  // faces hidden from the entire camera volume (orbit plus director zoom).
  // The open, double-sided outer rim above does not take part in this pass.
  const origin = new THREE.Vector3(), edgeA = new THREE.Vector3(), edgeB = new THREE.Vector3()
  let count = firstSolid
  for (let i=firstSolid; i<faces.length; i+=3) {
    origin.fromArray(xyz,3*faces[i])
    edgeA.fromArray(xyz,3*faces[i+1]).sub(origin)
    edgeB.fromArray(xyz,3*faces[i+2]).sub(origin)
    const normal = edgeA.cross(edgeB)
    const eyeLimit = 32*Math.hypot(normal.x,normal.z)+24*Math.max(0,normal.y)
    if (normal.dot(origin) > eyeLimit) continue
    faces[count++] = faces[i]
    faces[count++] = faces[i+1]
    faces[count++] = faces[i+2]
  }
  faces.length = count
  const rock = finish()

  // Leaves the arena clear. Low, wave-polished shingle sits in interrupted
  // bands behind the fighting ring and breaks up the base of the talus.
  for (let i=0; i<440; i++) {
    const a = random()*tau
    const d = i<365 ? 16.15+3.29*random()+.42*sin(a*7) : 49+random()*4
    const x = d*sin(a), z = d*cos(a)
    const r = Math.min(i<365 ? .49 : .23,.041+pow(random(),4)*(.2+.33*abs(sin(5*a))))
    const base = elevation(x,z)
    const h = r*(.32+.38*random()), stretch = .64+random()*.69
    const start = xyz.length/3
    const sides = 5
    for (let j=0; j<2; j++) {
      for (let k=0; k<sides; k++) {
        const theta = k*tau/sides + .21*j + a*8
        const size = r*(1+signed()*.28)*(j ? .67 : 1)
        vertex(x+size*cos(theta)*stretch,base+h*(j ? .64+.48*signed() : -.31),z+size*sin(theta),
          .52+.29*random(),-1,j ? .88 : .24)
        const a0 = start+k, b0 = start+(k+1)%sides
        if (j) faces.push(a0,a0+sides,b0, b0,a0+sides,b0+sides)
        if (j && k>0 && k<sides-1) faces.push(start+sides,b0+sides,a0+sides)
      }
    }
  }
  return { rock, shingle: finish(), reefs }
}

export function headlands(uniforms: TideUniforms) {
  const { rock, shingle, reefs } = relief()
  const material = new THREE.ShaderMaterial({
    name: 'Rain-polished basalt', uniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute vec3 stone;
      varying vec3 pos, vein;
      void main() {
        pos=position;
        vein=stone;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */`
      ${air}
      varying vec3 pos, vein;
      void main() {
        vec3 V=normalize(cameraPosition-pos);
        vec3 N=normalize(cross(dFdx(pos),dFdy(pos)));
        vec2 st=vec2(pos.x*.74+pos.z*.849,pos.y);
        vec4 wash=texture2D(weather,st*vec2(.113,.037));
        vec4 slab=texture2D(weather,vec2(pos.z*.79-pos.x*.48,pos.y)*vec2(.24,.065));
        float joint=sin(5.62*pos.y+.71*st.x+wash.r*8.1+slab.r*8.);
        float belt=step(0.,vein.y)*smoothstep(.72,1.,joint);
        vec4 fault=texture2D(weather,st*vec2(.018,.12)+wash.r*.08);
        vec4 grit=texture2D(noiseTex,st*vec2(.3,.25));
        float splits=smoothstep(.017,.096,min(vein.y,1.-vein.y)+.058*(grit.a-.5));
        float seam=vein.y<0. ? 1. : (.39+.61*splits);
        float wet=.17+.83*smoothstep(.24,.62,wash.a);
        vec3 normal=normalize(N+.66*(vec3(grit.r,wash.g,grit.a)-.5)
          +.63*(slab.rag-.5)+vec3(0.,belt*.14,0.));
        float diffuse=max(dot(normal,sun),0.);
        float light=.247+.58*diffuse+.152*normal.y;
        float faults=smoothstep(.0,.14,abs(fract(pos.y*.527+wash.r*.97+fault.r*.67+st.x*.059)-.5));
        light*=.66+.34*faults;
        float scar=sin(pos.y*1.94+pos.z*.23+pos.x*.12+2.6*fault.r);
        float grain=clamp(-.31+wash.r*.77+fault.r*.83+grit.r*.61+slab.r*.47
          -.24*smoothstep(.85,1.,scar)-.28*belt,.18,1.39);
        vec3 stone=mix(vec3(.074,.084,.094),vec3(.122,.107,.09),smoothstep(.53,.79,wash.r*.71+fault.r*.29));
        vec3 H=normalize(V+sun);
        float glint=pow(max(dot(normal,H),0.),26.);
        float edge=pow(1.-clamp(dot(normal,V),0.,1.),4.);
        vec3 shine=vec3(.68,.79,.89)*(.174*glint+.038*edge+.023*max(0.,normal.y));
        vec3 col=(stone*light+shine*wet)*grain*seam*vein.x*vein.z;
        gl_FragColor=vec4(veil(col,pos),1.);
        ${output}
      }
    `,
  })
  const cliff = new THREE.Mesh(rock,material), gravel = new THREE.Mesh(shingle,material)
  cliff.name = 'Prismatic escarpment and skerries'
  gravel.name = 'Black shingle'
  return { cliff, gravel, reefs, profile: skyline(rock) }
}
