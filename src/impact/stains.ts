import * as THREE from 'three'
import { batch, instances, quad } from './mesh.ts'

const CAPACITY = 384
const LIFE = 18

/** A wet stain changes the light returned by the existing sand, including its shadows. */
export function groundStains() {
  const deposit = instances(CAPACITY, 4)
  const footprint = instances(CAPACITY, 4)
  const geometry = quad()
  geometry.setAttribute('deposit', deposit)
  geometry.setAttribute('footprint', footprint)
  const time = { value: 0 }
  const mesh = batch('Ground stains', 2, geometry, {
    uniforms: { time },
    blending: THREE.MultiplyBlending,
    premultipliedAlpha: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: /* glsl */`
      uniform float time;
      attribute vec4 deposit;
      attribute vec4 footprint;
      varying vec2 p;
      varying float age, seed;
      void main() {
        age = time - deposit.z;
        seed = deposit.w;
        vec2 dir = footprint.xy;
        float spread = .45 + .48 * smoothstep(0., .055, age) + .07 * smoothstep(.055, 1., age);
        vec2 size = position.xy * footprint.zw * spread;
        vec2 xz = deposit.xy + dir * size.x + vec2(-dir.y, dir.x) * size.y;
        p = position.xy;
        gl_Position = projectionMatrix * viewMatrix * vec4(xz.x, .002, xz.y, 1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec2 p;
      varying float age, seed;
      void main() {
        // Broken leading lip, narrow trailing edge and secondary drops.
        vec2 q = p + vec2(.13, 0.);
        q.y *= 1. + (.30 + .25 * cos(seed)) * q.x;
        vec2 twist = vec2(sin(seed), cos(seed));
        vec2 r = mat2(twist.x, twist.y, -twist.y, twist.x) * p;
        float ripple = sin(12. * r.x + seed) * sin(11. * r.y - seed);
        float d = length(q) - .54 - .087 * ripple - .034 * sin(35. * r.y + seed + 19. * r.x);
        d = min(d, length(p - vec2(.51 + .18 * twist.x, .34 * twist.y)) - .09 - .044 * twist.y);
        d = min(d, length(r - vec2(.66, .38)) - .062);
        d = min(d, length(r - vec2(-.44, .67)) - .081 - .047 * twist.x);
        d = min(d, length(r - vec2(-.61, .6)) - .04);
        float feather = max(.056, fwidth(d) * .60);
        float alpha = 1. - smoothstep(-feather, feather, d);
        alpha *= 1. - smoothstep(${LIFE - 5}., ${LIFE}., age);
        float dry = smoothstep(.25, 6., age);
        vec3 stain = mix(vec3(.29, .023, .012), vec3(.21, .055, .03), dry);
        gl_FragColor = vec4(stain * (1. + ripple * .15), alpha * .92);
        #include <colorspace_fragment>
        #include <premultiplied_alpha_fragment>
      }
    `,
  })
  let cursor = 0
  let expiry = 0
  let dirty = false

  function land(x: number, z: number, vx: number, vz: number, radius: number, birth: number, seed: number) {
    const speed = Math.hypot(vx, vz)
    const r = radius * (3.2 + seed)
    deposit.setXYZW(cursor, x, z, birth, seed * 37)
    footprint.setXYZW(cursor, speed ? vx / speed : 1, speed ? vz / speed : 0,
      r * (1.12 + Math.min(1.32, speed * .48)), r)
    cursor = (cursor + 1) % CAPACITY
    geometry.instanceCount = Math.min(CAPACITY, geometry.instanceCount + 1)
    expiry = Math.max(expiry, birth + LIFE)
    dirty = true
  }

  function reset() {
    cursor = expiry = geometry.instanceCount = 0
    dirty = mesh.visible = false
  }

  function update(now: number) {
    if (now >= expiry) return reset()
    time.value = now
    mesh.visible = true
    if (dirty) {
      deposit.needsUpdate = footprint.needsUpdate = true
      dirty = false
    }
  }

  return { mesh, land, update, reset }
}
