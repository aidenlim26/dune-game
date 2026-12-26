import * as THREE from 'three'
import { SUN_DIR, sequence } from './field.ts'
import { crestDrift } from './desert-dunes.ts'
import { type Palette, air, output } from './materials.ts'

/** A small, linear high-range probe for armour, from the same sun as the sky. */
export function skyProbe() {
  const w = 256, h = 128
  const texels = new Uint16Array(w * h * 4)
  const half = THREE.DataUtils.toHalfFloat
  const floor = new THREE.Color(0.48, 0.26, 0.102)
  const zenith = new THREE.Color(0.122, 0.218, 0.321)
  const horizon = new THREE.Color(0.97, 0.82, 0.63)
  const sky = new THREE.Color()
  const solar = new THREE.Color()
  for (let y = 0; y < h; y++) {
    const el = ((y + 0.5) / h - 0.5) * Math.PI
    for (let x = 0; x < w; x++) {
      const angle = ((x + 0.5) / w - 0.5) * Math.PI * 2
      const facing = Math.cos(el) * (SUN_DIR.x * Math.cos(angle) + SUN_DIR.z * Math.sin(angle)) + SUN_DIR.y * Math.sin(el)
      const i = (y * w + x) * 4
      if (el < 0) sky.copy(floor)
      else {
        sky.copy(zenith).lerp(horizon, Math.exp(-3.8 * el))
        if (el < 0.14 + Math.cos(angle * 7) * 0.04) sky.multiplyScalar(0.19)
        sky.add(solar.setRGB(1.0, 0.8, 0.56).multiplyScalar(16 * Math.pow(Math.max(0, facing), 900) + Math.pow(Math.max(0, facing), 15)))
      }
      texels[i] = half(sky.r)
      texels[i + 1] = half(sky.g)
      texels[i + 2] = half(sky.b)
      texels[i + 3] = half(1)
    }
  }
  const probe = new THREE.DataTexture(texels, w, h, THREE.RGBAFormat, THREE.HalfFloatType)
  probe.mapping = THREE.EquirectangularReflectionMapping
  probe.name = 'Desert irradiance'
  probe.needsUpdate = true
  return probe
}

export function skyDome(p: Palette) {
  const material = new THREE.ShaderMaterial({
    uniforms: p.uniforms,
    name: 'Amber horizon',
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */`
      varying vec3 dir;
      void main() {
        dir = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position,1.)).xyww;
      }
    `,
    fragmentShader: /* glsl */`
      ${air}
      varying vec3 dir;
      void main() {
        vec3 v = normalize(dir);
        float h = max(v.y,0.);
        float cosine = dot(v,sun);
        float spread = max(1.-cosine,0.);
        // A shallow, warm layer of airborne dust against cooler upper air.
        vec3 zenith = vec3(.021,.078,.151);
        vec3 mid = vec3(.257,.358,.423);
        vec3 sky = mix(zenith,mid,exp(-3.11*h));
        sky = mix(sky,horizon(cosine),exp(-6.35*h));
        // Crossed currents of cirrus. Both layers are projected in world
        // space so their vanishing point stays fixed through a camera orbit.
        vec2 sheet = v.xz / (.16+h);
        vec2 flow = mat2(.952,.305,-.305,.952)*sheet;
        vec4 band = texture2D(noiseTex,flow*.123+vec2(.00029*t,0.));
        vec2 cloud = flow*vec2(.097,.357) + vec2(.00054*t,.001*t);
        cloud.y += .18*band.g + flow.x*.017;
        vec4 a = texture2D(noiseTex,cloud);
        float wisps = texture2D(noiseTex,cloud*vec2(1.97,2.81)+.31*a.g).r;
        float vapor = smoothstep(.441,.718,.29*a.r+.32*a.g+.24*wisps+.15*band.g);
        float heightMask = smoothstep(.045,.245,h)*(1.-.63*smoothstep(.43,.97,h));
        float glare = exp(-spread*5.);
        vec3 silver = vec3(.254,.206,.149) + glare*vec3(.36,.266,.17);
        sky += heightMask * vapor * silver;
        // Keep the aureole compact. Dust close to the sun is much brighter
        // than the same layer viewed away from the light.
        float dust = .79 + .39*band.r + .18*vapor;
        sky += vec3(1.,.611,.286) * (.177*glare+.49*exp(-spread*36.))*dust;
        sky += vec3(1.,.706,.399) * .00153 / (spread + .000186);
        float r = length(v-sun);
        float bright = 1.0-smoothstep(0.0165,0.0195,r);
        sky += vec3(20.,15.,8.) * bright;
        gl_FragColor = vec4(sky,1.);
        ${output}
      }
    `,
  })
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material)
  mesh.name = 'High desert sky'
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  return mesh
}

/** Sparse wind whisking grains just above the ground. The shader moves them,
 * so camera rotation and changing frame rates never repopulate the field. */
export function blowingSand(p: Palette) {
  const seed = sequence(239)
  const count = 1280
  const positions = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    positions[3 * i] = seed() * 42 - 21
    positions[3 * i + 1] = seed() ** 3 * 3.8
    positions[3 * i + 2] = seed() * 38 - 19
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const mat = new THREE.ShaderMaterial({
    name: 'Airborne sand grains',
    uniforms: p.uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      uniform float t;
      uniform vec3 sun;
      varying float exposure;
      void main() {
        vec3 point = position;
        float phase = point.x*2.0 + point.z;
        point.x = mod(point.x - t * (2.2 + 0.65*sin(phase)),42.) - 21.;
        point.y += 0.15 + (0.13+point.y*0.12)*sin(t*3.3 + phase);
        point.z += 0.58*sin(t*1.5 + phase);
        vec4 view = viewMatrix * vec4(point,1.);
        float range = length(view.xyz);
        float rim = pow(max(dot(normalize(point-cameraPosition),sun),0.),6.);
        exposure = (0.12+rim*0.32)*smoothstep(0.38,1.6,range)*(1.-smoothstep(7.,16.,range));
        exposure *= 1.-smoothstep(16.,21.,abs(point.x));
        gl_PointSize = clamp(4.4/max(range,0.1),1.,3.5);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */`
      varying float exposure;
      void main() {
        float a = 1. - smoothstep(0.10,0.51,length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(2.2,1.4,0.5,exposure*a);
        ${output}
      }
    `,
  })
  const points = new THREE.Points(geometry, mat)
  points.name = 'Fine sand'
  points.frustumCulled = false
  return points
}

/** Wind curtains. Each strip is translated and warped independently. */
export function drift(p: Palette) {
  const random = sequence(550)
  const points: number[] = [], attributes: number[] = [], indices: number[] = []
  for (let i = 0; i < 52; i++) {
    const far = i < 26
    const angle = i * 2.39996
    const r = far ? 30 + random() * 37 : 9 + random() * 12
    const x = Math.cos(angle) * r
    const z = Math.sin(angle) * r
    const y = far ? 1.2 + random() * 4 : 0.13 + random() * 0.32
    const w = far ? 16 + random() * 19 : 3 + random() * 3.9
    const h = far ? 2.4 + random() * 5.8 : 0.17 + random() * 0.55
    for (let j = 0; j < 4; j++) {
      points.push(x, y, z)
      attributes.push(j % 2 ? w : -w, j > 1 ? h : -h, i * 9.91, far ? 1 : 0)
    }
    const k = 4 * i
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
  }
  crestDrift(points, attributes, indices)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setAttribute('attr', new THREE.Float32BufferAttribute(attributes, 4))
  geometry.setIndex(indices)
  const material = new THREE.ShaderMaterial({
    uniforms: p.uniforms, depthWrite: false, transparent: true,
    name: 'Drifting sand', side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */`
      uniform float t;
      attribute vec4 attr;
      varying vec2 st;
      varying vec3 pos;
      varying vec2 kind;
      void main() {
        kind = attr.zw;
        if (attr.w > 1.5) {
          st = attr.xy;
          pos = position;
          pos.x -= st.y * .68 * sin(t*.81+kind.x);
          gl_Position = projectionMatrix * viewMatrix * vec4(pos,1.);
          return;
        }
        st = sign(attr.xy);
        vec3 right = normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));
        pos = position + right * attr.x + vec3(0.,attr.y,0.);
        float a = sin(attr.z+t*mix(0.86,0.23,attr.w));
        pos.x -= (1.4 + 5.*attr.w)*a;
        pos.y += 0.09*sin(attr.z*2. + t*1.2);
        gl_Position = projectionMatrix * viewMatrix * vec4(pos,1.);
      }
    `,
    fragmentShader: /* glsl */`
      ${air}
      varying vec2 st;
      varying vec2 kind;
      varying vec3 pos;
      void main() {
        vec3 v = pos-cameraPosition;
        if (kind.y > 1.5) {
          vec2 wind = pos.xz*vec2(.016,.045)+vec2(.032*t,.1*st.y);
          vec4 dust = texture2D(noiseTex,wind);
          float mass = smoothstep(.24,.75,.55*dust.r+.45*dust.g);
          float fade = 1.-smoothstep(.04,.94,st.y+.61*(dust.g-.5));
          float edge = (1.-smoothstep(.43,.9,abs(st.x))) * smoothstep(11.,18.,pos.y);
          float glow = pow(max(dot(normalize(v),sun),0.),6.);
          gl_FragColor = vec4(vec3(.89,.54,.26)*(1.+glow),mass*fade*edge*(.17+.23*glow));
          ${output}
          return;
        }
        float falloff = max(0.,1.-dot(st,st));
        vec2 uv = pos.xz * vec2(0.028,0.044) + vec2(t*0.065,0.032*pos.y) + kind.x;
        uv.y += 0.11*st.y;
        vec4 gust = texture2D(noiseTex,uv);
        float veil = pow(falloff,2.) * smoothstep(0.21,0.78,gust.r*0.72 + gust.g*0.28);
        float nearFade = smoothstep(1.,7.,length(v))*smoothstep(0.,0.2,pos.y);
        float edge = max(dot(normalize(v),sun),0.);
        vec3 col = vec3(1.28,0.66,0.27) + vec3(1.4,0.92,0.47)*pow(edge,6.);
        float openSky = 1. - .58*shadeTerrain(pos).x;
        gl_FragColor = vec4(col*openSky,veil * nearFade * mix(.097,.229,kind.y));
        ${output}
      }
    `,
  })
  const mesh = new THREE.Mesh(geometry,material)
  mesh.name = 'Veils of dust'
  mesh.frustumCulled = false
  return mesh
}

/** Three wind-bent smoke trails share one mesh and advect in world time. */
export function smoke(p: Palette) {
  const positions: number[] = [], st: number[] = [], plume: number[] = [], faces: number[] = []
  for (const [x,y,z,w,h,phase] of [[18,7.9,-66,7.8,25,2],[20.7,7.95,-67,3.7,15,7],[-21.3,7.55,-68.5,5.8,17,23]]) {
    const start = positions.length / 3
    for (let j=0; j<=16; j++) {
      const v=j/16
      for (const u of [-1,1]) {
        positions.push(x-w*1.73*v*v, y+h*v, z+v*h*0.124)
        st.push(u,v)
        plume.push(w,h,phase)
      }
      if (j < 16) {
        const k=start+j*2
        faces.push(k,k+1,k+2,k+2,k+1,k+3)
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(st,2))
  geo.setAttribute('plume',new THREE.Float32BufferAttribute(plume,3))
  geo.setIndex(faces)
  const mat = new THREE.ShaderMaterial({
    uniforms:p.uniforms, name:'Smoke over the eastern ramparts',
    transparent:true, depthWrite:false,
    vertexShader: /* glsl */`
      attribute vec3 plume;
      uniform float t;
      varying vec2 st;
      varying vec3 pos;
      varying float phase;
      void main(){
        phase=plume.z;
        st=uv;
        vec3 right=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));
        pos=position+right*st.x*plume.x*(0.36+0.85*st.y);
        pos.x+=0.8*sin(0.7*t+phase-8.*st.y)*st.y;
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }
    `,
    fragmentShader: /* glsl */`
      ${air}
      varying vec2 st;
      varying vec3 pos;
      varying float phase;
      void main(){
        vec2 p=vec2(st.x*0.143,st.y*0.69 - t*0.048) + phase;
        vec4 n=texture2D(noiseTex,p);
        vec4 f=texture2D(noiseTex,p*2.1+0.41*n.gr+0.011*t);
        float density = n.r*0.56+f.r*0.39+0.05*f.a;
        float centre=st.x+0.65*(n.g-0.5)+0.42*(f.r-0.5);
        float edge=smoothstep(0.15,0.64,density-abs(centre)*0.58+0.1);
        float veil=edge*(1.-smoothstep(0.48,1.,st.y))*(1.-smoothstep(0.65,1.,abs(st.x)));
        float fire=1.-smoothstep(0.,0.075,st.y+0.13*abs(st.x)+0.15*(f.a-0.5));
        vec3 colour=mix(vec3(0.037,0.028,0.022),vec3(0.146,0.116,0.086),density);
        colour+=vec3(1.,0.27,0.032)*fire*2.15;
        vec3 c=mix(colour,dustHaze(colour,pos),0.71);
        gl_FragColor=vec4(c,veil*0.84);
        ${output}
      }
    `,
  })
  const mesh=new THREE.Mesh(geo,mat)
  mesh.name='Smoke trails'
  return mesh
}
