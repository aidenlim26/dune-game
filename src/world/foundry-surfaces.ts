import * as THREE from 'three'
import { sequence } from './field.ts'
import { type Palette, output, shadowFragment, shadowVertex } from './materials.ts'

/** Tileable crushed rock. Bake the planar fractures once.
 * RG is the slope, B is exposed stone, A is a chip's reflectance. */
export function aggregateMap() {
  const side = 512, mask = side - 1
  const random = sequence(9018)
  const pixels = new Uint8Array(side*side*4)
  const heights = new Float32Array(side*side)
  const address = (x: number, z: number) => (x&mask) + (z&mask)*side
  for (let i=0; i<heights.length; i++) {
    heights[i] = random()*.19
    pixels[i*4+3] = 74 + random()*90
  }
  for (let i=0; i<15300; i++) {
    const cx = random()*side, cz = random()*side
    const radius = .72 + 4.67*random()**4
    const aspect = 1 + 1.36*random()
    const a = random()*Math.PI, c = Math.cos(a)/radius, s = Math.sin(a)/radius
    const tilt = random()*.3 - .15
    const grain = 41 + 201*random()
    const h = .55 + .35 * random()
    for (let z=Math.floor(cz-radius); z<=cz+radius; z++) {
      for (let x=Math.floor(cx-radius); x<=cx+radius; x++) {
        const u = (x-cx)*c + (z-cz)*s
        const v = ((z-cz)*c - (x-cx)*s)*aspect
        const edge = Math.max(Math.abs(u)*.98,Math.abs(v),Math.abs(u-.71*v)*.84,Math.abs(u+v)*.66)
        const height = Math.min(h+u*tilt, 2.1*(1-edge)) * Math.sqrt(radius)
        const j = address(x,z)
        if (height <= heights[j]) continue
        heights[j] = height
        pixels[j*4+2] = Math.min(255, height*188)
        pixels[j*4+3] = grain
      }
    }
  }
  function slope(s: number) {
    return Math.round(127.5 + 121*s/Math.sqrt(.55+s*s))
  }
  for (let z=0; z<side; z++) {
    for (let x=0; x<side; x++) {
      const i = address(x,z)*4
      pixels[i] = slope(heights[address(x-1,z)] - heights[address(x+1,z)])
      pixels[i+1] = slope(heights[address(x,z-1)] - heights[address(x,z+1)])
    }
  }
  const tex = new THREE.DataTexture(pixels,side,side,THREE.RGBAFormat)
  tex.name = 'Clinker fractures'
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.anisotropy = 2
  tex.needsUpdate = true
  return tex
}

export function atmosphere(p: Palette, level: THREE.IUniform<number>) {
  const { sun, noiseTex, t } = p.uniforms
  return { sun, noiseTex, t, level }
}
export type FoundryAir = ReturnType<typeof atmosphere>

export const air = /* glsl */`
  uniform vec3 sun;
  uniform sampler2D noiseTex;
  uniform float level, t;

  // Fine ash settles low in the bowl. Above the inversion the edges of
  // the towers stay sharp, while stacks on the far bank fade into white.
  float aerosol(float shade, vec3 pos) {
    vec3 ray = pos - cameraPosition;
    float d = max(length(ray) - 6., 0.) * .01;
    float low = exp(-.278 * max(pos.y, 0.));
    float column = d*d * (.008*d*d + .39*low) + .18*pow(max(d-1.,0.),2.);
    float light = .94 + .36*max(dot(normalize(ray), sun),0.);
    return mix(light, shade, exp(-column));
  }

  float groove(float x, float width) {
    float aa = max(.0001, fwidth(x));
    return (1. - smoothstep(width-.54*aa, width+.54*aa, abs(x))) *
      (1. - smoothstep(1.6*width, 7.*width, aa));
  }
`

export function pitch(uniforms: FoundryAir, map: THREE.DataTexture) {
  return new THREE.ShaderMaterial({
    name: 'Compressed pitch, abraded steel and ash',
    lights: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...uniforms, clinker: { value: map } },
    vertexShader: /* glsl */`
      ${shadowVertex}
      attribute float visibility;
      varying float sunVisibility;
      varying vec3 pos, surface;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.);
        vec4 mvPosition = viewMatrix * worldPosition;
        vec3 transformedNormal = normalMatrix * normal;
        pos = worldPosition.xyz;
        surface = normal;
        sunVisibility = visibility;
        gl_Position = projectionMatrix * mvPosition;
        #include <shadowmap_vertex>
      }
    `,
    fragmentShader: /* glsl */`
      ${shadowFragment}
      ${air}
      uniform sampler2D clinker;
      varying float sunVisibility;
      varying vec3 pos, surface;
      void main() {
        vec3 eye = cameraPosition - pos;
        float d = max(length(eye), .001);
        eye /= d;
        vec2 xz = pos.xz;
        float radius = length(xz);
        vec2 wind = mat2(.906,-.423,.423,.906)*xz;
        vec4 mass = texture2D(noiseTex, xz * .028);
        vec4 deposit = texture2D(noiseTex, wind * vec2(.029,.136) + .21*mass.rg);
        vec4 wear = texture2D(noiseTex, wind * vec2(.078,.51) + .14*deposit.rg);
        vec4 grit = texture2D(noiseTex, xz*.75);
        vec4 stone = texture2D(clinker, xz*.308 + .021*mass.gr);
        float weight = 1.-smoothstep(5.,22.,d);
        float bank = smoothstep(14.,31.,radius);
        float coating = mass.g*.47 + deposit.r*.34 + wear.r*.12 + mass.a*.07;
        float ash = smoothstep(.498,.703,coating+.135*bank);
        float polished = (1.-smoothstep(.31,.51,coating)) * (1.-bank);
        float fractures = (1.-ash*.85) * (1.-polished*.77);
        float flakes = (stone.a-.46)*stone.b*fractures;
        vec2 slope = (.09*wear.ga + .145*deposit.ra - .1175);
        slope += (stone.rg-.5) * (.73*fractures+.07) * weight;
        float grains = 0.;
        float worn = 0.;
        if (level > .5) {
          vec4 fines = texture2D(noiseTex, wind*1.86 + .07*mass.rg);
          grains = (grit.b + fines.b - 1.) * weight;
          slope += .14 * weight * (vec2(grains,fines.a-.5));
          // Broken, wind-swept patches of tar between the loose chips.
          // Dark recesses meet an oblique highlight on the exposed edge.
          vec4 sweep = texture2D(noiseTex, wind*vec2(.123,.48)+.36*deposit.rg);
          float scuff = .51*sweep.r+.24*wear.r+.14*deposit.a+.11*stone.b;
          worn = smoothstep(.456,.546,scuff)*weight*(1.-ash);
          slope *= 1.-.56*worn;
          slope += vec2(.05,.13)*worn*(sweep.a-.5);
        }

        // Two worn seams and the segmented outer seating of the pour plate.
        // All relief here is optical. The combat floor stays perfectly level.
        float flange = groove(radius-13.79,.224);
        float collar = groove(radius-14.34,.095);
        float rim = groove(radius-13.973,.017)+groove(radius-14.375,.013);
        float cut = groove(radius-13.49,.026) + groove(radius-14.18,.037);
        float section = atan(xz.x, radius < .01 ? 1. : xz.y)*9.5492966;
        float joint = groove(fract(section+.5)-.5,.012)*flange;
        float metal = (flange+collar)*(1.-.64*ash);
        slope *= 1.-.78*metal;
        slope += .29*(xz / max(.01,radius))*rim;
        vec3 N = normalize(surface + vec3(slope.x,0.,slope.y));
        float shade = getShadowMask() * sunVisibility;
        float lit = max(dot(N,sun),0.);
        float fresnel = pow(1.-clamp(dot(N,eye),0.,1.),3.);
        float flash = max(dot(normalize(eye+sun),N),0.);
        float contrast = 1. + .82*(mass.r-.5) + .62*(deposit.a-.5) + .74*(wear.r-.5);
        float dust = .145*ash + .26*bank;
        float base = (.061 + dust + .13*flakes + .062*grains + .046*(grit.a-.5)) * contrast;
        base = mix(base*(1.-.43*worn),.054+.042*wear.a,metal);
        float falloff = .35*shade + .65*shade*lit;
        float spec = .148*pow(flash,27.) + (.41+.52*metal)*pow(flash,213.);
        spec *= .31 + polished + metal + .62*stone.b + .51*worn;
        float sky = .048 + .058*fractures + .15*polished + .17*metal;
        float light = max(.014,base)*(.31 + 2.53*lit*shade);
        light += (spec*falloff + sky*fresnel*(.13+.87*shade))*(1.-.75*ash);
        light *= 1.+.08*(wear.a-.5)+.14*grains;
        light *= (1. - .72*cut - .68*joint);
        light += rim * shade * .16;
        gl_FragColor = vec4(vec3(aerosol(light,pos)),1.);
        ${output}
      }
    `,
  })
}

export function iron(uniforms: FoundryAir) {
  return new THREE.ShaderMaterial({
    name:'Ash-polished cast iron',
    side:THREE.DoubleSide, uniforms,
    vertexShader: /* glsl */`
      attribute vec4 casting;
      varying vec3 pos, surface;
      varying vec4 vCasting;
      void main() {
        pos = position;
        surface = normal;
        vCasting = casting;
        gl_Position = projectionMatrix * viewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */`
      ${air}
      varying vec3 pos, surface;
      varying vec4 vCasting;
      void main() {
        vec3 V = normalize(cameraPosition-pos);
        vec3 N = normalize(surface) * (gl_FrontFacing ? 1. : -1.);
        vec3 R = reflect(-V,N);
        float fresnel = pow(1.-clamp(dot(N,V),0.,1.),3.);
        float key = max(dot(N,sun),0.);
        float sideLight = max(dot(R,vec3(-.811,.48,-.32)),0.);
        float direct = max(dot(R,sun),0.);
        vec2 uv = vCasting.xy;
        vec4 stains = texture2D(noiseTex, uv * vec2(.064,.009));
        float scale = .58 + .42*stains.g + .31*stains.a;
        float occlusion = vCasting.z;
        float sky = smoothstep(-.12,.35,R.y);
        float light = .004 + .004*N.y + .014*key;
        light += fresnel * (.018+.079*sky) + .017*sky;
        light += .126*pow(sideLight,12.) + .226*pow(direct,24.);
        light *= max(.09,occlusion) * scale * vCasting.w;
        if (level > .5) {
          // Recessed inspection joints, streaking and occasional slits
          // under the rails give the works a metric scale at a distance.
          vec2 pitch = uv / vec2(3.18,4.25);
          vec2 cell = fract(pitch)-.5;
          float seam = max(groove(cell.x,.017),groove(cell.y,.013));
          float fins = groove(fract(uv.x*2.18)-.5,.093);
          float ribbing = fins * (.24 + .43*smoothstep(.21,.49,stains.a));
          light *= (1.-.64*seam) * (1.-ribbing);
          float id = textureLod(noiseTex,(floor(pitch)+.5)/256.,0.).b;
          float port = groove(cell.y+.09,.021) * groove(cell.x,.14);
          float rail = groove(uv.y-12.695,.054) * step(1.5,vCasting.w);
          float lamp = step(.71,id) * step(.52,occlusion) * port * step(.9,vCasting.w);
          light += .43*lamp + .18*rail*(.42+.58*step(.1,cell.x));
          // Air intakes cut into the shoulder of each cast span.
          float fascia = 1.-step(.001,abs(vCasting.w-.84));
          float intake = groove(uv.y-11.44,.39) * groove(uv.x,6.78);
          float slot = groove(fract(.946*uv.x)-.5,.295);
          light *= 1.-fascia*intake*(.22+.66*slot);
          light += .072*fascia*groove(uv.y-11.92,.043)*groove(uv.x,6.83);
        }
        gl_FragColor = vec4(vec3(aerosol(max(light,.0015),pos)),1.);
        ${output}
      }
    `,
  })
}
