import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three'
import type { SkinnedMesh } from 'three'

// One mask per fighter, in pixels. Keep gutters between the moving parts.
export const size = 512
export const belt = { base: 9, scale: 254, aspect: .78, bottom: 4, top: 48 }
export const chest = { base: 52, scale: 365, aspect: .78, bottom: 58, top: 248 }
export const blade = { start: 0.14, scale: 820, middle: 329, across: 700 }
export const helmet = { base: 443, scale: 336, aspect: 1.14, bottom: 390, top: 507, width: 256 }
export const shoulder = { left: 60, right: 452, middle: 461, across: 330, scale: 375 }

const varying = 'varying vec4 vWear; varying float vWearRim;\n'

// Tailor builds each part in joint-local metres. Read the unposed position,
// so even a released weapon and the independently posed arms keep the marks.
function coordinates(body: SkinnedMesh) {
  const index = (name: string) => body.skeleton.bones.findIndex(b => b.name === name).toFixed(1)
  // Interpolate XYZ first. Resolve the cylinder angle and limits per pixel
  // so large panels crossing an atlas boundary cannot stretch a cut.
  const cylinder = (part: typeof chest, id: number) => `
      vWear = vec4(p.x * ${part.aspect}, -p.z, ${part.base}. + p.y * ${part.scale}., -${id}.);`
  return /* glsl */ `
    vWear = vec4(0.);
    vWearRim = step(.14, finish.y) * smoothstep(.035, .26, finish.z);
    float partId = skinIndex.x;
    vec3 p = position;
    if (partId == ${index('chest')} || (partId >= ${index('cloth0')} && partId <= ${index('tail5')})) {
      // The two overlapping mantle panels share the back of the cuirass.
      if (partId != ${index('chest')}) p = vec3(p.x, p.y + .49, .17);
      ${cylinder(chest, 1)}
    } else if (partId == ${index('hips')}) {
      ${cylinder(belt, 2)}
    } else if (partId == ${index('head')} && finish.y >= .14) {
      // Only plates, fittings and visor glass take a dry nick.
      ${cylinder(helmet, 3)}
    } else if (partId == ${index('weapon')}) {
      vWear = vec4((position.y - ${blade.start}) * ${blade.scale}.,
        ${blade.middle}. + position.z * ${blade.across}., 0., step(${blade.start}, position.y));
    } else if (partId == ${index('upperL')} || partId == ${index('upperR')}) {
      bool rightArm = partId == ${index('upperR')};
      float outside = position.x * (rightArm ? 1. : -1.);
      vWear = vec4((rightArm ? ${shoulder.right}. : ${shoulder.left}.) + position.z * ${shoulder.across}.,
        ${shoulder.middle}. + position.y * ${shoulder.scale}., 0., smoothstep(-.015, .046, outside) * smoothstep(-.19, -.16, position.y));
    }
  `
}

// Blend before the physical lighting pass. The exposed lip and the dried
// recess catch different light. Only the small wet deposits mute metalness.
const shade = /* glsl */ `
  if (wearActive && vWear.w != 0.) {
    vec2 coord = vWear.xy;
    float coverage = vWear.w;
    float period = 1.;
    if (coverage < 0.) {
      bool helm = coverage == -3.;
      period = helm ? ${helmet.width / size} : 1.;
      float lo = helm ? ${helmet.bottom}. : (coverage == -2. ? ${belt.bottom}. : ${chest.bottom}.);
      float hi = helm ? ${helmet.top}. : (coverage == -2. ? ${belt.top}. : ${chest.top}.);
      coord = vec2((.5 + atan(vWear.x, vWear.y) * .159154943 * period) * ${size}., vWear.z);
      coverage = smoothstep(lo - 1., lo + 4., coord.y) * (1. - smoothstep(hi - 5., hi + 1., coord.y));
      if (helm) coverage *= smoothstep(.025, .075, length(vWear.xy));
    }
    coord /= ${size}.;
    vec2 du = dFdx(coord), dv = dFdy(coord);
    // Use the shorter distance across the wrap, including at the back seam.
    du.x -= round(du.x / period) * period;
    dv.x -= round(dv.x / period) * period;
    vec4 mark = textureGrad(wearMap, coord, du, dv) * coverage;
    // Exposed bevels on rivets and buckle frames chip through the coating.
    // Use their actual finish so the strap underneath keeps its own colour.
    float nick = vWearRim * smoothstep(.17, .56, mark.a);
    mark.g = max(mark.g, nick * (1. - mark.r));
    mark.r = mix(mark.r, smoothstep(.18, .54, mark.r), nick);
    mark.b *= 1. - .62 * nick;
    // The bright lip of a gouge catches the light as the plate turns.
    float relief = mark.g * .41 - mark.r * .65 + mark.b * .14;
    vec3 grad = vec3(dFdx(relief), dFdy(relief), 0.);
    normal = normalize(normal - grad + normal * dot(normal, grad));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.23,.166,.103), .61 * mark.a);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.74,.62,.45), .91 * mark.g);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.021,.014,.011), smoothstep(.07, .81, mark.r));
    roughnessFactor = mix(roughnessFactor, .82, max(mark.a, mark.r));
    roughnessFactor = mix(roughnessFactor, .27, mark.g);
    vec3 stain = mix(vec3(.24,.012,.006), vec3(.097,.0026,.0016), mark.b);
    float film = smoothstep(.11,.8, mark.b);
    diffuseColor.rgb = mix(diffuseColor.rgb, stain, film);
    roughnessFactor = mix(roughnessFactor, .38, film);
    metalnessFactor *= 1. - max(mark.r, film);
  }
`

export function surface(body: SkinnedMesh, view?: SkinnedMesh) {
  const source = body.material
  if (Array.isArray(source)) throw new Error('Wear needs the single costume material')
  const originalView = view?.material
  const material = source.clone()
  const pixels = new Uint8Array(size * size * 4)
  const map = new DataTexture(pixels, size, size)
  map.wrapS = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  const sampler = { value: null as DataTexture | null }
  const active = { value: false }

  // Material.clone() omits shader hooks. Compose with the original without
  // depending on its private varyings, texture channels or chunk substitutions.
  const vertex = coordinates(body)
  material.customProgramCacheKey = () => source.customProgramCacheKey() + vertex + shade
  material.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile.call(material, shader, renderer)
    shader.uniforms.wearMap = sampler
    shader.uniforms.wearActive = active
    shader.vertexShader = varying + shader.vertexShader.replace(
      '#include <project_vertex>', vertex + '\n#include <project_vertex>')
    shader.fragmentShader = varying + 'uniform sampler2D wearMap; uniform bool wearActive;\n' + shader.fragmentShader.replace(
      '#include <lights_physical_fragment>', shade + '\n#include <lights_physical_fragment>')
  }
  body.material = material
  if (view) view.material = material
  return {
    pixels,
    release() { map.dispose() },
    upload() {
      active.value = true
      sampler.value = map
      map.needsUpdate = true
    },
    dispose() {
      // During first-person rendering stage owns an unrelated shadow material.
      if (body.material === material) body.material = source
      if (view?.material === material && originalView) view.material = originalView
      map.dispose()
      material.dispose()
    },
  }
}
