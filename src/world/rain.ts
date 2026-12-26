import * as THREE from 'three'
import { RADIUS } from '../shared.ts'
import { sequence } from './field.ts'
import type { WorldQuality } from './keylight.ts'
import { output, type Palette } from './materials.ts'

const budgets = {
  high:   { drops: 8192, hits: 2304 },
  medium: { drops: 5376, hits: 1408 },
  low:    { drops: 3072, hits: 672 },
}
const span = 32

// Both draws use the same landing sites and time base. A streak aims for
// the next impact. Its splash stays at the previous impact until it dies.
const flight = /* glsl */`
  attribute vec4 drop; // landing x,z, initial phase, mass
  uniform float t, pixel;
  uniform vec3 sun;
  const float span = ${span.toFixed(1)};
  vec2 wrap(vec2 p) { return mod(p + .5 * span, span) - .5 * span; }
  vec2 landing(float cycle) {
    return wrap(drop.xy + cycle * vec2(12.287, -9.573));
  }
  float speed() { return 5.4 + 3.3 * drop.w; }
  float rimLight(vec3 p, float range) {
    float facing = max(0., dot((p - cameraPosition) / max(range, .01), sun));
    return facing * facing * facing * facing;
  }
`

const streakVertex = /* glsl */`
  ${flight}
  uniform float aperture;
  varying vec2 st, glints;
  varying vec4 light;
  void main() {
    float period = 10. / speed();
    // The last exposure ends on the surface as the spray starts to rise.
    float shutter = .017 + .007 * drop.w;
    float cycle = (t - shutter) / period + drop.z;
    float untilHit = (1. - fract(cycle)) * period;
    float left = max(0., untilHit - shutter);
    vec2 site = landing(floor(cycle) + 1.);
    // Sample the gust at a fixed time for this fall. The streak and the
    // trajectory then have the same slope even as a gust crosses the field.
    float hit = t - shutter + untilHit;
    float swell = sin(.87 * hit) + .69 * sin(1.57 * hit + .19635 * site.y);
    vec3 velocity = vec3(-3.64 - swell + .6 * drop.w, -speed(),
                         .73 + .6 * sin(hit * 1.11 + .19635 * site.x));
    vec2 xz = wrap(site - velocity.xz * left - cameraPosition.xz) + cameraPosition.xz;
    vec3 p = vec3(xz.x, speed() * left, xz.y);
    vec3 eye = (viewMatrix * vec4(p, 1.)).xyz;
    float range = length(eye);
    gl_Position = vec4(2., 2., 2., 1.);
    if (eye.z > -.45 || range > 15.9) return;

    // Project the shutter interval in 3D, including motion along the lens.
    // Widen subpixel and out-of-focus drops, conserving their light.
    vec3 trail = mat3(viewMatrix) * -velocity * min(shutter, untilHit);
    vec2 along = trail.xy * -eye.z + eye.xy * trail.z;
    vec2 across = vec2(along.y, -along.x) / max(length(along), .00001);
    float dx = -eye.z * pixel / projectionMatrix[1][1];
    float blur = aperture * (1. - smoothstep(.8, 4.3, -eye.z));
    float radius = .0012 + .0021 * drop.w;
    float width = sqrt(radius * radius + blur * blur + dx * dx * 1.32);
    st = position.xy;
    eye += trail * (.5 + .5 * st.y);
    eye.xy += across * width * st.x;
    gl_Position = projectionMatrix * vec4(eye, 1.);

    float fade = smoothstep(.65, 1.7, range) * (1. - smoothstep(7., 15.9, range));
    fade *= 1. - smoothstep(7.8, 10., p.y);
    float rim = rimLight(p, range);
    float energy = (.11 + .138 * drop.w) * fade * radius / width;
    light = vec4(vec3(.38, .48, .55) + vec3(.63, .60, .53) * rim, energy);
    glints = vec2(drop.z * 9. + hit * 3.7, 3.9 + 4.1 * drop.w);
  }
`

const streakFragment = /* glsl */`
  varying vec2 st, glints;
  varying vec4 light;
  void main() {
    float core = max(0., 1. - st.x * st.x);
    float ends = 1. - smoothstep(.53, 1., abs(st.y));
    // A drop catches several broken highlights during one exposure.
    float wave = .5 + .5 * sin(glints.x + glints.y * st.y);
    float sheen = .48 + .9 * wave * wave;
    float alpha = core * core * ends * sheen * light.a;
    #ifdef TONE_MAPPING
      // Direct canvas blending flattens the glints on dark backgrounds.
      alpha = min(.48, alpha * 2.6);
    #endif
    gl_FragColor = vec4(light.rgb, alpha);
    ${output}
  }
`

const hitVertex = /* glsl */`
  ${flight}
  varying vec3 stroke;
  varying vec4 light;
  void main() {
    float period = 10. / speed();
    float cycle = t / period + drop.z;
    float age = fract(cycle) * period;
    gl_Position = vec4(2., 2., 2., 1.);
    if (age >= .19) return;
    vec2 site = landing(floor(cycle));
    float r = length(site);
    if (r > ${(RADIUS - .12).toFixed(2)}) return;

    vec3 p = vec3(site.x, .0035, site.y);
    float range = distance(p, cameraPosition);
    if (range > 15.) return;
    float fade = smoothstep(.45, 1.4, range) * (1. - smoothstep(6., 15., range));
    fade *= 1. - smoothstep(.075, .19, age);
    float rim = rimLight(p, range);
    light = vec4(vec3(.43, .54, .60) + .48 * rim, fade * (.19 + .19 * drop.w));
    stroke = position;
    float angle = drop.z * 39. + position.z * 2.39 + floor(cycle);
    vec2 direction = vec2(cos(angle), sin(angle));
    if (position.z < .5) {
      // A broken wet lip, lying flat on the sand.
      float size = (.014 + .15 * sqrt(age)) * (.72 + .28 * drop.w);
      vec2 axis = vec2(-direction.y, direction.x);
      p.xz += (direction * position.x - axis * position.y) * size;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
    } else {
      // Two grains of spray leave the same point, then fall under gravity.
      float lift = .62 + .19 * sin(angle * 3.);
      float vy = lift - 9.81 * age;
      float y = age * (lift - 4.905 * age);
      if (y < 0.) return;
      p.y += y;
      p.xz += age * (direction * .35 - vec2(.12, 0.));
      vec4 eye = viewMatrix * vec4(p, 1.);
      float width = max(.0038, -eye.z * pixel / projectionMatrix[1][1]);
      light.a *= .0038 / width;
      eye.xy += position.xy * vec2(width, width + .009 * abs(vy));
      gl_Position = projectionMatrix * eye;
    }
  }
`

const hitFragment = /* glsl */`
  varying vec3 stroke;
  varying vec4 light;
  void main() {
    float r = length(stroke.xy);
    float shape = 1. - smoothstep(.04, 1., r);
    if (stroke.z < .5) {
      float aa = max(.085, fwidth(r));
      float lip = 1. - smoothstep(0., aa, abs(r - .59 - .09 * stroke.x));
      lip *= 1. - smoothstep(.8, 1., r);
      float arc = smoothstep(.1, .65, abs(stroke.x + .39 * stroke.y));
      shape = lip * arc * .035 / aa;
    }
    #ifdef TONE_MAPPING
      shape *= 1.55;
    #endif
    gl_FragColor = vec4(light.rgb, shape * light.a);
    ${output}
  }
`

export function rain(p: Palette) {
  const root = new THREE.Group()
  root.name = 'Crosswind rain'
  const random = sequence(7549)
  const data = new Float32Array(budgets.high.drops * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = (random() - .5) * span
    data[i + 1] = (random() - .5) * span
    data[i + 2] = random()
    data[i + 3] = random()
  }
  const seeds = new THREE.InstancedBufferAttribute(data, 4)
  const viewport = new THREE.Vector4()
  const aperture = { value: .006 }
  const pixel = { value: 2 / 1080 }
  const { t, sun } = p.uniforms

  function batch(name: string, parts: number, vertexShader: string, fragmentShader: string) {
    const geometry = new THREE.InstancedBufferGeometry()
    const points: number[] = [], faces: number[] = []
    for (let i = 0; i < parts; i++) {
      points.push(-1,-1,i, 1,-1,i, -1,1,i, 1,1,i)
      const j = 4 * i
      faces.push(j, j+1, j+2, j+2, j+1, j+3)
    }
    geometry.setIndex(faces)
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    geometry.setAttribute('drop', seeds)
    const material = new THREE.ShaderMaterial({
      name, uniforms: { t, sun, aperture, pixel },
      transparent: true, depthWrite: false, vertexShader, fragmentShader,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = name
    mesh.frustumCulled = false
    mesh.onBeforeRender = renderer => {
      pixel.value = 2 / Math.max(1, renderer.getCurrentViewport(viewport).w)
    }
    root.add(mesh)
    return geometry
  }

  const drops = batch('Rain in the skylight', 1, streakVertex, streakFragment)
  const hits = batch('Spray on black sand', 3, hitVertex, hitFragment)
  function setQuality(quality: WorldQuality) {
    drops.instanceCount = budgets[quality].drops
    hits.instanceCount = budgets[quality].hits
  }
  setQuality('high')
  return {
    root, setQuality,
    update(_dt: number, camera: THREE.Camera) {
      const lens = camera.projectionMatrix.elements[5]
      aperture.value = THREE.MathUtils.clamp(.0018 * lens * lens, .003, .018)
    },
  }
}
