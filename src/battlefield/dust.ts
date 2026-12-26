import * as THREE from 'three'
import { SUN_DIR } from '../world/index.ts'
import { companies, display, uniforms } from './material.ts'
import type { Warrior } from './motion.ts'
import type { Height } from './pose.ts'

const maxPuffs = 4
const shadowSamples = [-0.57, 0.13, 1.62, 4.78]
const longSamples = [-0.97, 0.1, 2.1, 5.65]
const sun = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize()

function trailMaterial(company: THREE.IUniform<number>) {
  return new THREE.ShaderMaterial({
    name: 'Boot shadows and billows',
    transparent: true, depthWrite: false, fog: true,
    uniforms: { ...uniforms(), company },
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      uniform vec3 sun;
      uniform int company;
      attribute vec4 origin, shape, soles;
      varying vec2 st;
      varying vec3 dust;
      varying vec4 feet;
      void main() {
        st = position.xy;
        feet = soles;
        vec4 mvPosition;
        if (origin.w < 0.) {
          // The contact shadow follows four terrain samples down the sun line.
          vec2 key = normalize(sun.xz);
          vec2 right = vec2(key.y, -key.x);
          int row = int(1.51 + st.y * 1.5);
          bool extended = company >= ${companies.heavy};
          float along = extended ? vec4(${longSamples.join(',')})[row] : vec4(${shadowSamples.join(',')})[row];
          float across = st.x * (extended ? 0.91 : 0.62);
          vec2 at = origin.xz + right * across - key * along;
          float y = shape[row] + st.x * origin.y;
          if (extended) y += 0.039*smoothstep(0.64,4.3,along);
          mvPosition = viewMatrix * vec4(at.x, y + 0.022, at.y, 1.);
          dust = vec3(-1.,-origin.w,1.-0.42*smoothstep(26.,56.,-mvPosition.z));
          if (extended) st = vec2(across,along);
        } else if (shape.z != 0.) {
          // Front-line impacts throw up a low sheet of sand. At the rear,
          // reinforcements run out of the taller bow wave of their own rank.
          bool back = shape.z > 0.;
          vec2 size = back ? vec2(1.69,1.56) : vec2(1.83,0.61);
          if (company == ${companies.heavy}) size *= vec2(0.92,1.16);
          if (company == ${companies.captain}) size *= vec2(1.23,0.84);
          mvPosition = viewMatrix * vec4(origin.xyz,1.);
          mvPosition.xy += st*size;
          mvPosition.z += back ? 0.66 : 0.45;
          dust = vec3(2.+origin.w,shape.x,shape.z);
        } else {
          float age = origin.w;
          float phase = shape.x + 4.4 * age;
          vec3 pos = origin.xyz;
          vec2 size = vec2(0.52 + 1.49 * age, 0.27 + 0.63 * age) * (0.88 + 0.39 * shape.y);
          if (company == ${companies.heavy}) {
            // Loose ash rises in a thin curl even after the boot moves on.
            pos.x -= age * (1.05 + 0.38 * sin(phase));
            pos.z += age * 0.33 * cos(phase);
            pos.y += 0.08 + age*(0.56 + 0.59*shape.y);
            size *= vec2(0.79,1.28);
          } else if (company == ${companies.captain}) {
            // Droplets arc back down into the wet sand in less than a step.
            pos.x -= age * (0.74 + 0.17 * sin(phase));
            pos.z += age * 0.29 * cos(phase);
            pos.y += 0.03 + 4.*age*(1.-age)*(0.07 + 0.17*shape.y);
            size *= vec2(0.68,0.42);
          } else {
            pos.x -= age * (1.4 + 0.2 * sin(phase));
            pos.z += age * 0.46 * cos(phase);
            pos.y += 0.08 + age * (0.32 + 0.32 * shape.y);
          }
          mvPosition = viewMatrix * vec4(pos, 1.);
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
      uniform int company;
      varying vec2 st;
      varying vec3 dust;
      varying vec4 feet;
      // Work in metres along the projected sunlight. Two moving lobes meet
      // at the hips, all within the original terrain-following shadow strip.
      float leg(vec2 sole) {
        vec2 delta = st - sole;
        vec2 contact = delta * vec2(3.8,2.9);
        float t = clamp(delta.y/(2.5-sole.y),0.,1.);
        float x = abs(st.x - sole.x*(1.-t));
        float shade = (1.-smoothstep(0.043,0.17+0.096*t,x))
          * smoothstep(-0.09,0.19,delta.y)*(1.-smoothstep(2.1,2.68,st.y));
        return max(1.-dot(contact,contact), 0.74*shade);
      }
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
        bool ash = company == ${companies.heavy};
        bool sea = company == ${companies.captain};
        if (dust.x < 0. && (ash || sea)) {
          float torso = smoothstep(1.85,2.46,st.y)*(1.-smoothstep(4.23,5.65,st.y))
            * (1.-smoothstep(0.16,0.47,abs(st.x)));
          float shade = max(max(leg(feet.xy),leg(feet.zw)),(ash ? 0.71 : 0.46)*torso);
          vec3 tint = ash ? vec3(0.003) : vec3(0.002,0.004,0.007);
          gl_FragColor = vec4(tint,shade*dust.y*dust.z);
        } else if (dust.x < 0.) {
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
          vec3 tint = ash ? vec3(0.051+0.10*billow)
            : sea ? vec3(0.085,0.13,0.17) : vec3(0.92,0.547,0.273);
          gl_FragColor = vec4(tint*(0.7+0.57*billow), abs(dust.z)*centre*fringe*(sea ? 0.60 : 0.82));
        } else {
          float age = dust.x;
          vec2 warp = st * vec2(2.7,1.95) + dust.y + vec2(age,-age);
          if (ash) warp.x += 0.48 * sin(4.*st.y + 3.*age + dust.y);
          float eddy = noise(warp) * 0.66 + noise(warp * 2.33 + age * 0.82) * 0.34;
          float body = max(0., 1. - dot(st,st));
          float fade = smoothstep(0.,0.16,age) * (1. - smoothstep(0.28,1.,age));
          float alpha = dust.z * fade * smoothstep(0.13,0.85,eddy) * body * body;
          vec3 tint = vec3(1.26,0.687,0.326);
          if (ash) {
            tint = vec3(0.048 + 0.096*eddy);
          } else if (sea) {
            tint = vec3(0.17,0.24,0.30);
            float spray = smoothstep(0.56,0.86,noise(1.8*warp*vec2(4.,2.) + age*3.1));
            alpha *= 0.25 + spray * 0.95;
          }
          gl_FragColor = vec4(tint,alpha);
        }
        ${display}
      }
    `,
  })
}

export function createDust(capacity: number, height: Height, company: THREE.IUniform<number>) {
  const geometry = new THREE.InstancedBufferGeometry()
  const plane = new THREE.PlaneGeometry(2, 2, 1, 3)
  geometry.setIndex(plane.index)
  geometry.setAttribute('position', plane.attributes.position)
  const origin = new THREE.InstancedBufferAttribute(new Float32Array(capacity * (1 + maxPuffs) * 4), 4)
  const shape = new THREE.InstancedBufferAttribute(new Float32Array(origin.array.length), 4)
  const soles = new THREE.InstancedBufferAttribute(new Float32Array(origin.array.length), 4)
  geometry.setAttribute('origin', origin.setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('shape', shape.setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('soles', soles.setUsage(THREE.DynamicDrawUsage))
  geometry.instanceCount = 0
  const mesh = new THREE.Mesh(geometry, trailMaterial(company))
  mesh.name = 'Dust at the skirmish lines'
  mesh.frustumCulled = false
  const trails = new Map<Warrior, Float32Array>()
  let count = 0

  function add(w: Warrior, ground: number, time: number, level: number, feet?: readonly THREE.Vector3[]) {
    const { x, z } = w
    const puffs = w.troop ? Math.max(1, level - 1) : level + 1
    const lifetime = company.value === companies.heavy ? 1.78 : company.value === companies.captain ? 0.69 : 1.38
    if (w.plume) {
      origin.setXYZW(count, x, ground + (w.plume > 0 ? 0.77 : 0.15), z, time % 128)
      shape.setXYZW(count++, w.seed % 5, 0, w.plume, 0)
    }
    if (!feet) return
    const extended = company.value >= companies.heavy
    const width = extended ? 0.91 : 0.62
    const side = height(x + sun.y * width, z - sun.x * width) - ground
    origin.setXYZW(count, x, side, z, -w.presence * (1 - 0.76 * w.fall))
    const samples = extended ? longSamples : shadowSamples
    for (let row = 0; row < 4; row++) {
      const along = samples[row]
      shape.array[4 * count + row] = height(x - along * sun.x, z - along * sun.y)
    }
    if (extended) {
      for (let i = 0; i < 2; i++) {
        const foot = feet[i]
        const dx = (-w.fz * foot.x - w.fx * foot.z) * w.scale
        const dz = (w.fx * foot.x - w.fz * foot.z) * w.scale
        const offset = 4 * count + 2 * i
        soles.array[offset] = sun.y*dx - sun.x*dz
        soles.array[offset+1] = -sun.x*dx - sun.y*dz
      }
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
    soles.needsUpdate = count > 0 && company.value >= companies.heavy
    count = 0
  }

  function reset() {
    trails.clear()
    geometry.instanceCount = count = 0
  }
  return { mesh, add, flush, reset }
}
