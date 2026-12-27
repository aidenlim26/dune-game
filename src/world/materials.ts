import * as THREE from 'three'
import { occlusion } from './horizon.ts'
import { makeNoise, ramp, SUN_DIR } from './field.ts'

export type Palette = ReturnType<typeof palette>

export function palette(renderer: THREE.WebGLRenderer) {
  const loader = new THREE.TextureLoader()
  const maps: THREE.Texture[] = []
  let disposed = false
  const promises: Promise<void>[] = []
  function load(id: string, channel: 'Color' | 'NormalGL') {
    const name = id + '_1K-JPG_' + channel + '.jpg'
    let done!: () => void
    promises.push(new Promise<void>(resolve => { done = resolve }))
    const texture = loader.load(import.meta.env.BASE_URL + 'world/' + name, () => {
      if (disposed) texture.dispose()
      done()
    }, undefined, () => {
      console.warn('Falling back to analytic desert surface. Texture unavailable', name)
      done()
    })
    texture.name = name
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.colorSpace = channel === 'Color' ? THREE.SRGBColorSpace : THREE.NoColorSpace
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
    maps.push(texture)
    return { value: texture }
  }

  const noise = makeNoise()
  const uniforms = {
    sun: { value: SUN_DIR },
    noiseTex: { value: noise },
    lightingMap: { value: null as THREE.DataTexture | null },
    t: { value: 0 },
    mapsReady: { value: 0 },
    detail: { value: 1 },
    groundColor: load('Ground097', 'Color'),
    groundNormal: load('Ground097', 'NormalGL'),
    rockColor: load('Rock061', 'Color'),
    rockNormal: load('Rock061', 'NormalGL'),
  }
  const ready = Promise.all(promises).then(() => {
    if (!disposed && maps.every(map => map.image)) uniforms.mapsReady.value = 1
  })
  return {
    uniforms,
    ready,
    release(final: boolean) {
      disposed = final
      maps.forEach(map => map.dispose())
      noise.dispose()
      uniforms.lightingMap.value?.dispose()
    },
  }
}

// All landscape materials use scene-linear colours. Apply the display transform
// exactly once, here for a normal canvas or in the final pass for an HDR target.
export const output = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`

export const air = /* glsl */`
  ${occlusion}
  uniform vec3 sun;
  uniform sampler2D noiseTex;
  uniform float t;
  uniform float detail;
  vec3 horizon(float cosA) {
    float glow = pow(max(cosA, 0.0), 5.0);
    return vec3(0.705,0.395,0.205) + vec3(0.59,0.349,0.152) * glow;
  }
  vec3 dustHaze(vec3 radiance, vec3 pos) {
    vec3 v = pos - cameraPosition;
    float range = max(length(v),0.01);
    float y = max(pos.y,0.0);
    // Ground dust falls off quickly above the battle. The second, longer
    // column separates the high ridges without veiling the gate and cliffs.
    float rise = 0.29 + 0.71 * exp(-y * 0.168);
    float start = max(range-8.0,0.0);
    float farRange = max(start-63.,0.);
    float column = start * .0056 * rise + farRange * farRange * .000015;
    float forward = dot(v/range, sun);
    vec3 light = mix(horizon(forward),vec3(0.54,0.455,0.396),smoothstep(0.015,0.49,v.y/range));
    return mix(light,radiance,exp(-column));
  }
`

export const shadowVertex = /* glsl */`
  #include <common>
  #include <shadowmap_pars_vertex>
`

export const shadowFragment = /* glsl */`
  #include <common>
  #include <packing>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  #include <shadowmask_pars_fragment>
`

// Keep the distant rock foundations and the sand under the crescents on
// the same profile. All routes stop at 48 metres, inside this transition.
const startBed = 52, endBed = 91, drop = .76
export function sandBedScale(radius: number) {
  return 1 - drop * ramp(startBed, endBed, radius)
}

export function groundMaterial(p: Palette, plateau = false) {
  // The assault sim and its ground share a height function. Only the
  // smaller desert maps scale down their distant crests.
  const material = new THREE.ShaderMaterial({
    name: 'Wind-scoured sand',
    lights: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...p.uniforms },
    vertexShader: /* glsl */`
      ${shadowVertex}
      attribute float visibility;
      varying float sunVisibility;
      varying vec3 pos;
      varying vec3 surface;
      void main() {
        float bed = 1. - ${plateau ? '0.' : drop} * smoothstep(${startBed}.0,${endBed}.0,length(position.xz));
        vec4 worldPosition = modelMatrix * vec4(position.x,position.y*bed,position.z,1.);
        vec4 mvPosition = viewMatrix * worldPosition;
        vec3 transformedNormal = normalMatrix * normal;
        pos = worldPosition.xyz;
        surface = normalize(vec3(normal.x*bed,normal.y,normal.z*bed));
        sunVisibility = mix(1.,visibility,bed);
        gl_Position = projectionMatrix * mvPosition;
        #include <shadowmap_vertex>
      }
    `,
    fragmentShader: /* glsl */`
      ${shadowFragment}
      ${air}
      ${plateau ? '#define PLATEAU' : ''}
      uniform float mapsReady;
      uniform sampler2D groundColor, groundNormal;
      varying float sunVisibility;
      varying vec3 pos;
      varying vec3 surface;
      void main() {
        vec3 toEye = cameraPosition - pos;
        float dist = length(toEye);
        vec2 xz = pos.xz;
        vec4 wear = texture2D(noiseTex, xz/42.0);
        vec4 colour = texture2D(noiseTex, xz/12.0);
        // Long downwind streaks interrupt the ripples. Use only the
        // smooth channels to bend the normal map, keeping its grain intact.
        vec2 wind = vec2(.888*xz.x + .46*xz.y, .46*xz.x - .888*xz.y);
        vec4 stream = texture2D(noiseTex,wind * vec2(.022,.087)+.09*wear.g);
        vec2 uv = wind / 4.75 + vec2(.29*wear.g,.16*stream.g+.22*wear.g);
        float scoured = smoothstep(.435,.68,.56*wear.g+.44*stream.r);
        vec3 sand = vec3(0.535,0.346,0.176);
        vec2 n = vec2(0.);
        if (mapsReady > 0.5) {
          sand = texture2D(groundColor, uv).rgb;
          n = texture2D(groundNormal, uv).rg * 2. - 1.;
        }
        vec2 slope = vec2(0.888*n.x + 0.46*n.y, 0.46*n.x - 0.888*n.y);
        float ridge = mix(.095,.76,smoothstep(.29,.69,wear.g+colour.r*.52-.19)) * (1.-scoured*.91);
        slope *= ridge * (1.0-smoothstep(8.,49.,dist));
        float fleck = 0.;
        if (detail > 0. && dist < 22.) {
          vec4 fine = texture2D(noiseTex, xz * 0.85);
          float weight = 1.0-smoothstep(3.0,20.0,dist);
          fleck = (fine.b-0.5) * weight;
          slope += vec2(fleck,(fine.a-0.5)*weight) * 0.095;
        }
        vec3 N = normalize(surface + vec3(slope.x,0.,slope.y));
        float lit = max(dot(N,sun), 0.);
        vec2 mask = shadeTerrain(pos);
        float shade = getShadowMask() * sunVisibility * (1.0 - 0.95 * mask.x);
        float mineral = .81 + .31*wear.r + .19*(colour.a-.5) + .32*fleck;
        float wash = clamp(.51*colour.g + .42*stream.g + scoured*.31,0.,1.);
        sand *= mix(vec3(1.02,.66,.46),vec3(1.19,.95,.79),wash) * mineral;
        vec3 shadeSky = vec3(0.25,0.297,0.408) * (0.65 + 0.35*N.y);
        vec3 key = vec3(2.08,1.59,1.02) * lit * shade;
        float sheen = pow(max(1. - max(dot(N,normalize(toEye)),0.),0.),3.);
        float scatter = pow(max(0.,dot(-normalize(toEye),sun)),8.);
        vec3 bounce = vec3(.047,.028,.012) * sheen * (.4+.6*shade+1.53*scatter*lit);
        vec3 result = sand * (shadeSky + key) + bounce;
        result *= 1. - min(0.58, 0.74 * mask.y);
        #ifdef PLATEAU
          result = result * vec3(1.12,1.41,1.91) + vec3(.045,.036,.026);
          vec3 haze = mix(vec3(.8,.59,.399),vec3(1.3,1.,.62),scatter);
          float range = max(0.,dist-18.);
          float veil = 1.-exp(-range*.00176-range*range*.000018);
          gl_FragColor = vec4(mix(result,haze,veil),1.);
        #else
          gl_FragColor = vec4(dustHaze(result,pos),1.);
        #endif
        ${output}
      }
    `,
  })
  return material
}
