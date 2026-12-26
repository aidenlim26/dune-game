import * as THREE from 'three'
import { occlusion } from './horizon.ts'
import { makeNoise, SUN_DIR } from './field.ts'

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
    return vec3(0.77,0.445,0.243) + vec3(0.60,0.365,0.178) * glow;
  }
  vec3 dustHaze(vec3 radiance, vec3 pos) {
    vec3 v = pos - cameraPosition;
    float range = max(length(v),0.01);
    float y = max(pos.y,0.0);
    float rise = 0.42 + 0.58 * exp(-y * 0.11);
    float start = max(range-8.0,0.0);
    float column = (start*0.0053 + start*start*0.000013) * rise;
    float forward = dot(v/range, sun);
    vec3 light = mix(horizon(forward),vec3(0.57,0.50,0.43),smoothstep(0.02,0.65,v.y/range));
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

export function groundMaterial(p: Palette) {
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
        // Warp the ripple field on a larger scale than its ridges.
        vec2 uv = vec2(0.888*xz.x + 0.46*xz.y, 0.46*xz.x - 0.888*xz.y) / 4.85;
        uv += 0.34 * (wear.gr - 0.5);
        vec3 sand = vec3(0.535,0.346,0.176);
        vec2 n = vec2(0.);
        if (mapsReady > 0.5) {
          sand = texture2D(groundColor, uv).rgb;
          n = texture2D(groundNormal, uv).rg * 2. - 1.;
        }
        vec2 slope = vec2(0.888*n.x + 0.46*n.y, 0.46*n.x - 0.888*n.y);
        float ridge = mix(0.09,0.82,smoothstep(0.34,0.73,wear.g+colour.r*0.57-0.28));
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
        float mineral = 0.88 + 0.24*wear.r + 0.18*(colour.a-0.5) + 0.18*fleck;
        sand *= vec3(1.09,0.805,0.63) * mineral;
        vec3 shadeSky = vec3(0.278,0.316,0.407) * (0.65 + 0.35*N.y);
        vec3 key = vec3(2.08,1.59,1.02) * lit * shade;
        float sheen = pow(max(1. - max(dot(N,normalize(toEye)),0.),0.),3.);
        vec3 bounce = vec3(0.047,0.028,0.012) * sheen * (0.4+0.6*shade);
        vec3 result = sand * (shadeSky + key) + bounce;
        result *= 1. - min(0.58, 0.74 * mask.y);
        gl_FragColor = vec4(dustHaze(result,pos),1.);
        ${output}
      }
    `,
  })
  return material
}
