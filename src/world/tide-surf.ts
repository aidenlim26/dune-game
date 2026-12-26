import * as THREE from 'three'
import { sequence } from './field.ts'
import { output } from './materials.ts'
import { air, coastX, coastZ, type TideUniforms } from './tide-air.ts'

// The two swell systems are out of phase. Each primary wave steepens on its
// leading face and rolls shoreward, with blown spray detached at the lip.
const swell = /* glsl */`
  vec3 breaker(vec2 uv, out vec3 froth) {
    float u=uv.x, v=uv.y;
    float shore=smoothstep(55.,71.,v);
    float amplitude=shore*(1.-.73*smoothstep(114.,245.,v));
    vec4 sea=texture2D(weather,uv*vec2(.013,.019)+vec2(.018,.024)*t);
    float wave=.238*v+1.225*t+.39*sin(.094*u+.32*t)-.013*u+1.32*(sea.a-.5);
    float crossSea=sin(.148*u+.335*v+1.82*t);
    float chop=sin(.107*u-.79*v-2.08*t)+cos(.54*u+.58*v+2.79*t);
    float swell=.5+.5*cos(wave+.39*sin(wave+.68));
    float peak=swell*swell;
    float weight=clamp(.72+.16*sin(.065*u-.12*v-.49*t)+1.08*(sea.r-.43),.21,1.22);
    float curl=peak*weight;
    float lift=(.94*swell+4.92*curl+.47*crossSea+.13*chop+(sea.g-.5)*1.04);
    float y=1.16+amplitude*lift+shore*.44*crossSea;
    float run=v-(2.74*curl-.68*sin(wave))*amplitude;
    froth=vec3(curl*amplitude, sin(wave), amplitude);
    return vec3(along.x*u+offshore.x*run,y,along.y*u+offshore.y*run);
  }
`

function surfGrid(columns: number, rows: number) {
  const xyz: number[] = [], indices: number[] = []
  for (let j=0; j<=rows; j++) {
    const q=j/rows
    const v=55.45+65*q+232*q**8
    for (let i=0; i<=columns; i++) {
      // Concentrate the tessellation where the near crests cross the view.
      const s=i*2/columns-1
      const u=(76*s+233*s**5)*(1+q*q*.39)
      xyz.push(u,0,v)
      const a=j*(columns+1)+i
      if (i*j) indices.push(a-columns-2,a-columns-1,a,a-columns-2,a,a-1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3))
  geometry.setIndex(indices)
  return geometry
}

export function ocean(uniforms: TideUniforms) {
  const material = new THREE.ShaderMaterial({
    name: 'Storm swell · plunging breakers', uniforms, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      ${air}
      ${swell}
      varying vec3 pos, froth;
      varying vec2 waveUV;
      void main() {
        waveUV=position.xz;
        pos=breaker(waveUV,froth);
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }
    `,
    fragmentShader: /* glsl */`
      ${air}
      varying vec3 pos, froth;
      varying vec2 waveUV;
      void main() {
        vec3 V=normalize(cameraPosition-pos);
        vec3 face=normalize(cross(dFdx(pos),dFdy(pos)));
        vec2 st=waveUV;
        vec2 current=vec2(.056,.11)*t;
        vec4 sea=texture2D(weather,st*vec2(.096,.22)+current);
        vec4 foam=texture2D(weather,st*vec2(.181,.43)+.45*sea.r+current*.71);
        vec4 salt=texture2D(noiseTex,st*.29+current);
        vec3 grain=vec3(foam.r,foam.g,salt.a)-.5;
        vec3 N=normalize(face+1.03*grain);
        float sky=clamp(N.y,0.,1.);
        float crest=clamp(froth.x,0.,1.);
        float scatter=smoothstep(.07,.59,crest);
        vec3 forward=cloudLight(-V);
        float spec=pow(max(dot(normalize(V+sun),N),0.),49.);
        vec3 water=mix(vec3(.003,.018,.023),vec3(.031,.094,.103),scatter);
        water+=forward*(.015+.068*sky*sky)+vec3(1.3,1.18,.87)*spec;
        float lee=smoothstep(-.09,.51,-froth.y);
        float lace=sea.r*.62+foam.r*.72+.39*salt.a-.86;
        float white=smoothstep(.68,.956,crest+.103*lee*scatter+lace*1.44);
        float shore=1.-smoothstep(56.,68.,st.y);
        float wash=smoothstep(.157,.516,lace+.41*shore);
        float blow=smoothstep(.25,.395,lace+.09*sky)*smoothstep(.03,.55,crest);
        float milk=clamp(white+wash*.41+blow*.51,0.,1.);
        vec3 spray=vec3(.688,.773,.834)*(.41+.53*sky+.39*salt.r)
          +forward*(.27+crest*.92);
        vec3 color=mix(water,spray,milk);
        gl_FragColor=vec4(mix(color,veil(color,pos),.42+.58*smoothstep(98.,210.,waveUV.y)),1.);
        ${output}
      }
    `,
  })
  const full = surfGrid(152,86)
  const mesh = new THREE.Mesh(full,material)
  mesh.name = 'North Atlantic rollers'
  mesh.frustumCulled = false
  // Retain only one mesh on the GPU. The active geometry is owned by root.
  let reduced: THREE.BufferGeometry | undefined
  return {
    mesh,
    reduce(low: boolean) {
      const next = low ? reduced ??= surfGrid(78,46) : full
      if (mesh.geometry === next) return
      mesh.geometry.dispose()
      mesh.geometry = next
    },
  }
}

// Billboard origins live on wave vertices, or just offshore from exposed
// stacks. Their time base and gust direction match the actual water surface.
export function spindrift(uniforms: TideUniforms, reefs: [number,number,number][]) {
  const random = sequence(651239)
  const xyz: number[] = [], attributes: number[] = [], indices: number[] = []
  function billow(u: number, v: number, w: number, h: number, mode: number) {
    const a = xyz.length/3
    const phase = random()*37
    for (let j=0; j<4; j++) {
      xyz.push(u,mode,v)
      attributes.push(j%2 ? w : -w,j>1 ? h : -h,phase,mode)
    }
    indices.push(a,a+1,a+2,a+2,a+1,a+3)
  }
  for (const [x,r,z] of reefs) {
    if (coastX*x+coastZ*z < 60) continue
    for (let j=0; j<4; j++) {
      billow(x+r*(random()-.5)*2.4,z+r*.82,3+r*.65,3.5+4.5*random(),1)
    }
  }
  for (let i=0; i<46; i++) {
    const a=i*2.3999
    const r=35+random()*44
    billow(Math.cos(a)*r,Math.sin(a)*r,12+random()*16,2.1+random()*6,2)
  }
  const ambient=indices.length
  for (let i=0; i<775; i++) billow((random()-.5)*266,64+random()*48,3.1+random()*6.3,1.36+random()*2.84,0)

  const g = new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3))
  g.setAttribute('billow',new THREE.Float32BufferAttribute(attributes,4))
  g.setIndex(indices)
  const m = new THREE.ShaderMaterial({
    name: 'Salt mist and wave spray', uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      ${air}
      ${swell}
      attribute vec4 billow;
      varying vec2 uvSpray;
      varying vec3 pos, kind;
      void main() {
        vec2 origin=position.xz;
        vec3 right=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));
        float mode=billow.w;
        float seed=billow.z;
        vec2 st=sign(billow.xy);
        uvSpray=st;
        float life=fract(seed+t*.36);
        float activeSpray=1.;
        if (mode<.5) {
          vec3 foam;
          pos=breaker(origin,foam);
          activeSpray=smoothstep(.5,.93,foam.x);
          pos.x-=1.8;
          pos.y+=.37;
        } else {
          pos=vec3(origin.x,1.47,origin.y);
          if (mode<1.5) {
            activeSpray=sin(life*3.14159);
            pos.y+=3.2*activeSpray;
            pos.x-=6.*life;
          } else {
            pos.y+=1.6+sin(seed+t*.42)*1.7;
            pos.x-=6.*sin(seed+t*.23);
          }
        }
        pos+=right*billow.x;
        pos.y+=billow.y;
        pos.x-=st.y*2.21;
        kind=vec3(seed,mode,activeSpray);
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }
    `,
    fragmentShader: /* glsl */`
      ${air}
      varying vec2 uvSpray;
      varying vec3 pos, kind;
      void main() {
        if(kind.z<.006) discard;
        vec2 st=uvSpray;
        float fog=step(1.5,kind.y);
        vec2 uv=vec2(.45*st.x,.31*st.y)+kind.x+vec2(.139,-.108)*t*mix(1.,.23,fog);
        vec4 a=texture2D(weather,uv);
        vec4 b=texture2D(weather,uv*2.96+a.g*.134+vec2(.051*t,0.));
        float vapor=.62*a.r+.38*b.r+.33*(b.g-.5);
        float falloff=1.-smoothstep(.01,.98,dot(st,st));
        float alpha=kind.z*falloff*smoothstep(.305,.73,vapor);
        alpha*=smoothstep(.01,1.44,pos.y);
        vec3 horizon=cloudLight(normalize(pos-cameraPosition));
        vec3 spray=vec3(.88,.99,1.09)+horizon*.79;
        vec3 color=mix(spray,horizon*.65,fog);
        gl_FragColor=vec4(color,alpha*mix(.88,.32,fog));
        ${output}
      }
    `,
  })
  const mesh = new THREE.Mesh(g,m)
  mesh.name = 'Wind shearing the crests'
  mesh.frustumCulled = false
  return { mesh, ambient }
}
