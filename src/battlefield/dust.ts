import * as THREE from 'three'
import { SUN_DIR } from '../world/index.ts'
import { display, uniforms } from './material.ts'
import type { Warrior } from './motion.ts'
import type { Height } from './pose.ts'

const lifetime = 1.38
const maxPuffs = 4
const shadowSamples = [-0.57, 0.13, 1.62, 4.78]
const sun = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize()

function sandMaterial() {
  return new THREE.ShaderMaterial({
    name: 'Boot shadows and billows',
    transparent: true, depthWrite: false, fog: true,
    uniforms: uniforms(),
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      uniform vec3 sun;
      attribute vec4 origin, shape;
      varying vec2 st;
      varying vec3 dust;
      void main() {
        st = position.xy;
        vec4 mvPosition;
        if (origin.w < 0.) {
          // The contact shadow follows four terrain samples down the sun line.
          vec2 key = normalize(sun.xz);
          vec2 right = vec2(key.y, -key.x);
          int row = int(1.51 + st.y * 1.5);
          float along = vec4(${shadowSamples.join(',')})[row];
          vec2 at = origin.xz + right * (st.x * 0.62) - key * along;
          float y = shape[row] + st.x * origin.y;
          mvPosition = viewMatrix * vec4(at.x, y + 0.022, at.y, 1.);
          dust = vec3(-1.,-origin.w,0.);
        } else if (shape.z != 0.) {
          // Front-line impacts throw up a low sheet of sand. At the rear,
          // reinforcements run out of the taller bow wave of their own rank.
          bool back = shape.z > 0.;
          vec2 size = back ? vec2(1.69,1.56) : vec2(1.83,0.61);
          mvPosition = viewMatrix * vec4(origin.xyz,1.);
          mvPosition.xy += st*size;
          mvPosition.z += back ? 0.66 : 0.45;
          dust = vec3(2.+origin.w,shape.x,shape.z);
        } else {
          float age = origin.w;
          float phase = shape.x + 4.4 * age;
          vec3 pos = origin.xyz;
          pos.x -= age * (1.4 + 0.2 * sin(phase));
          pos.z += age * 0.46 * cos(phase);
          pos.y += 0.08 + age * (0.32 + 0.32 * shape.y);
          mvPosition = viewMatrix * vec4(pos, 1.);
          vec2 size = vec2(0.52 + 1.49 * age, 0.27 + 0.63 * age) * (0.88 + 0.39 * shape.y);
          mvPosition.xy += size * st;
          float hot = max(0., dot(normalize(pos - cameraPosition), sun));
          dust = vec3(age, shape.x, (0.16 + shape.y * 0.26) * (1. + 0.45 * pow(hot, 5.)));
        }
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */`
      #include <fog_pars_fragment>
      varying vec2 st;
      varying vec3 dust;
      float hash(vec2 p) {
        vec3 k = fract(p.xyx * vec3(0.123,0.117,0.127));
        k += dot(k, k.yzx + 33.33);
        return fract((k.x + k.y) * k.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3. - 2. * f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                   mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main() {
        if (dust.x < 0.) {
          float w = 0.57 - 0.13 * st.y;
          float longShade = (1. - smoothstep(0.14,w,abs(st.x))) *
            smoothstep(-0.56,0.04,st.y) * (1. - smoothstep(0.52,1.,st.y));
          vec2 feet = (st + vec2(0.,0.39)) * vec2(1.02,1.98);
          float contact = max(0., 1. - dot(feet, feet));
          gl_FragColor = vec4(0.048,0.026,0.024,(0.43*contact*contact + 0.29*longShade)*dust.y);
        } else if (dust.x > 1.5) {
          vec2 p = st * vec2(2.47,2.89) + vec2(dust.x + dust.y, -dust.x);
          float billow = 0.56*noise(p) + 0.31*noise(2.42*p) + 0.13*noise(6.3*p);
          float centre = 1.-smoothstep(0.03,1.1,dot(st,st) + (0.5-billow)*0.66);
          float ground = dust.z > 0. ? -0.50 : -0.27;
          float fringe = smoothstep(ground,ground+0.31,st.y);
          gl_FragColor = vec4(vec3(0.92,0.547,0.273)*(0.7+0.57*billow), abs(dust.z)*centre*fringe*0.82);
        } else {
          float age = dust.x;
          vec2 warp = st * vec2(2.7,1.95) + dust.y + vec2(age,-age);
          float eddy = noise(warp) * 0.66 + noise(warp * 2.33 + age * 0.82) * 0.34;
          float body = max(0., 1. - dot(st,st));
          float fade = smoothstep(0.,0.16,age) * (1. - smoothstep(0.28,1.,age));
          float alpha = dust.z * fade * smoothstep(0.13,0.85,eddy) * body * body;
          gl_FragColor = vec4(1.26,0.687,0.326,alpha);
        }
        ${display}
      }
    `,
  })
}

export function createDust(capacity: number, height: Height) {
  const geometry = new THREE.InstancedBufferGeometry()
  const plane = new THREE.PlaneGeometry(2, 2, 1, 3)
  geometry.setIndex(plane.index)
  geometry.setAttribute('position', plane.attributes.position)
  const origin = new THREE.InstancedBufferAttribute(new Float32Array(capacity * (1 + maxPuffs) * 4), 4)
  const shape = new THREE.InstancedBufferAttribute(new Float32Array(origin.array.length), 4)
  geometry.setAttribute('origin', origin.setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('shape', shape.setUsage(THREE.DynamicDrawUsage))
  geometry.instanceCount = 0
  const mesh = new THREE.Mesh(geometry, sandMaterial())
  mesh.name = 'Dust at the skirmish lines'
  mesh.frustumCulled = false
  const trails = new Map<Warrior, Float32Array>()
  let count = 0

  function add(w: Warrior, ground: number, time: number, level: number) {
    const { x, z } = w
    const puffs = w.troop ? Math.max(1, level - 1) : level + 1
    if (w.plume) {
      origin.setXYZW(count, x, ground + (w.plume > 0 ? 0.77 : 0.15), z, time % 128)
      shape.setXYZW(count++, w.seed % 5, 0, w.plume, 0)
    }
    if (w.presence <= 0) return
    const side = height(x + sun.y * 0.62, z - sun.x * 0.62) - ground
    origin.setXYZW(count, x, side, z, -w.presence * (1 - 0.76 * w.fall))
    for (let row = 0; row < 4; row++) {
      const along = shadowSamples[row]
      shape.array[4 * count + row] = height(x - along * sun.x, z - along * sun.y)
    }
    count++
    // Remember the ground under each footfall. The cloud continues to drift
    // independently when a runner plants a foot, turns or leaves the view.
    let trail = trails.get(w)
    if (!trail) {
      trail = new Float32Array(5 * maxPuffs).fill(-Infinity)
      trails.set(w, trail)
    }
    for (let j = 0; j < puffs; j++) {
      const i = j * 5
      const phase = time / lifetime + w.seed + j / puffs
      const cycle = Math.floor(phase)
      const age = phase - cycle
      if (trail[i] !== cycle) {
        trail[i] = cycle
        trail[i + 1] = x
        trail[i + 2] = ground
        trail[i + 3] = z
        trail[i + 4] = Math.max(w.run, w.cut * 0.79, w.flinch * 0.64)
      }
      origin.setXYZW(count, trail[i + 1], trail[i + 2], trail[i + 3], age)
      shape.setXYZW(count++, (w.seed % 8) + j * 3.9, trail[i + 4], 0, 0)
    }
  }

  function flush() {
    geometry.instanceCount = count
    origin.needsUpdate = shape.needsUpdate = count > 0
    count = 0
  }

  function reset() {
    trails.clear()
    geometry.instanceCount = count = 0
  }
  return { mesh, add, flush, reset }
}
