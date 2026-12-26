import * as THREE from 'three'
import { sequence } from './field.ts'
import { output, type Palette } from './materials.ts'

// Rays head out to sea along +v. Wind carries the spindrift back to the left.
export const coastX = .5
export const coastZ = -Math.sqrt(.75)

// One periodic field for cloud optical depth, fault lines and capillary waves.
// Keep both the large cells and the finer, turbulent octaves so shaders can
// vary the amount of detail without recomputing a noise pyramid per pixel.
export function weatherMap() {
  const size = 512
  const random = sequence(71635)
  const data = new Uint8Array(size * size * 4)
  const noise = new Float32Array(size * size)
  const fine = new Float32Array(size * size)
  for (let octave = 0; octave < 8; octave++) {
    const cells = 4 << octave, mask = cells - 1
    const lattice = Float32Array.from({ length: cells ** 2 }, random)
    const index = new Uint16Array(size), blend = new Float32Array(size)
    for (let i = 0; i < size; i++) {
      const u = i * cells / size
      index[i] = Math.floor(u)
      const f = u - index[i]
      blend[i] = f*f*(3-2*f)
    }
    const weight = .353 * Math.pow(.66, octave)
    for (let y = 0; y < size; y++) {
      const row = index[y] * cells, next = ((index[y]+1) & mask) * cells
      const b = blend[y]
      for (let x = 0; x < size; x++) {
        const l = index[x], r = (l+1) & mask, a = blend[x]
        const v = (lattice[row+l]*(1-a)+lattice[row+r]*a)*(1-b)
                + (lattice[next+l]*(1-a)+lattice[next+r]*a)*b
        const i = x + y * size
        if (octave < 4) noise[i] += weight * v
        else fine[i] += weight * v
      }
    }
  }
  for (let i = 0; i < noise.length; i++) {
    data[i*4] = 255 * (noise[i] + fine[i])
    data[i*4+1] = 255 * (fine[i] / .16)
    data[i*4+2] = 255 * random()
    data[i*4+3] = 255 * (noise[i] / .84)
  }
  const map = new THREE.DataTexture(data, size, size)
  map.name = 'Enfeil · fracture and weather field'
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

export type TideUniforms = Pick<Palette['uniforms'], 'sun' | 'noiseTex' | 't'> & {
  weather: { value: THREE.DataTexture }
  fidelity: { value: number }
}

export const air = /* glsl */`
  uniform sampler2D weather, noiseTex;
  uniform vec3 sun;
  uniform float t, fidelity;
  const vec2 offshore = vec2(${coastX}, ${coastZ});
  const vec2 along = vec2(-offshore.y, offshore.x);

  vec3 cloudLight(vec3 v) {
    float f = max(dot(v,sun),0.);
    return vec3(.167,.217,.245) + vec3(.157,.189,.21)*pow(f,6.)
      + vec3(.48,.457,.382)*pow(f,27.);
  }
  vec3 veil(vec3 color, vec3 pos) {
    vec3 v = pos-cameraPosition;
    float d = max(length(v),.01);
    v /= d;
    float h = max(pos.y,0.);
    float fog = max(d-7.,0.)*.0026*(.31+.69*exp(-.109*h));
    fog += .000017*max(0.,d-61.)*max(0.,d-61.);
    float mist = exp(-h*.31)*smoothstep(20.,102.,d);
    return mix(color,cloudLight(v),1.-exp(-fog-.116*mist));
  }
`

// Both the pools and the sky look through the same moving hole in the cloud.
// A sample displaced sunward supplies the bright, undercut cloud edges.
export const cloud = /* glsl */`
  vec3 storm(vec3 v, bool mirror) {
    float h = max(0.,v.y);
    float f = max(0.,dot(v,sun));
    vec2 uv = vec2(dot(v.xz,along),dot(v.xz,offshore))/(.21+h);
    uv *= vec2(.177,.314);
    uv += vec2(.0035,-.001)*t;
    vec4 shear = texture2D(weather,uv*.47+.24);
    uv += vec2(.105,.068)*(shear.ar-.5);
    vec4 deck = texture2D(weather,uv);
    vec4 curls = texture2D(weather,uv*2.79+deck.r*.12+vec2(.043,t*.004));
    float thickness = deck.r*.69 + curls.r*.31 + .079*(shear.g-.5);
    thickness += .097*(curls.g-.5)+.044*(deck.g-.5);
    float angle = dot(v.xz,along);
    float gap = length(vec2(angle+.065,(v.y-.205)*1.64));
    float hole = 1.-smoothstep(.042,.419,gap);
    hole *= smoothstep(.56,.94,dot(v.xz,offshore));
    float mass = thickness+.15*smoothstep(.12,.46,h) - hole*.172;
    float cover = smoothstep(.266,.519,mass);
    vec3 sky = mix(vec3(.265,.368,.431), vec3(.06,.112,.153),smoothstep(.1,.8,h));
    sky += vec3(.73,.74,.722)*pow(f,19.)+vec3(2.09,1.874,1.49)*pow(f,97.);
    float edge = texture2D(weather,uv+vec2(-angle,.22-h)*.073).r;
    float relief = clamp(.44+3.45*(deck.r-edge)+.95*(.5-curls.r),.04,1.);
    vec3 stormBase = mix(vec3(.083,.124,.163),vec3(.018,.031,.045),smoothstep(.39,.81,mass));
    vec3 grey = stormBase + vec3(.36,.412,.435)*(1.-smoothstep(.25,.68,mass))*relief;
    grey += vec3(1.06,1.02,.87)*pow(f,9.)*pow(1.-smoothstep(.20,.59,mass),2.)*(.39+1.4*relief);
    vec3 col = mix(sky,grey,cover);
    vec3 horizon = cloudLight(v);
    col = mix(col,horizon,exp(-8.6*h));
    if(!mirror && fidelity>.5) {
      // Low scud and a fan of narrow rain shafts under the brighter opening.
      vec2 drape=vec2(2.26*angle+.78*h+t*.009,h*.9+shear.r*.068);
      vec4 w=texture2D(weather,drape);
      float rain=smoothstep(.47,.67,w.r+.27*(shear.r-.5))*(1.-smoothstep(.015,.226,h));
      col = mix(col,horizon*.54,rain*.51);
      vec4 shaft=texture2D(weather,vec2(.48*angle/(.42-h*.72+.6*smoothstep(.31,.6,h))+.003*t,.74+.077*w.a));
      float streak=.57*shaft.r+.199*shaft.g+.29*(w.r-.36);
      col += vec3(.302,.286,.267)*hole*(1.-smoothstep(.03,.206,h))*smoothstep(.25,.63,streak);
    }
    col += vec3(1.,.924,.76)*(.00126/(.000176+max(1.-f,0.)))*(1.-.89*cover);
    return col;
  }
`

export function stormSky(uniforms: TideUniforms) {
  const sky = new THREE.Mesh(new THREE.BoxGeometry(2,2,2), new THREE.ShaderMaterial({
    name: 'Storm front · high silver light', uniforms,
    side: THREE.BackSide, depthWrite: false,
    vertexShader: /* glsl */`
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = (projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }
    `,
    fragmentShader: /* glsl */`
      ${air}
      ${cloud}
      varying vec3 ray;
      void main() {
        gl_FragColor=vec4(storm(normalize(ray),false),1.);
        ${output}
      }
    `,
  }))
  sky.name = 'Rift in the storm'
  sky.frustumCulled = false
  sky.renderOrder = 5
  return sky
}
