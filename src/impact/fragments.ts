import * as THREE from 'three'
import { batch, display, instances, quad, sun } from './mesh.ts'
import { groundStains } from './stains.ts'

const CAPACITY = 384
const G = 9.81
const DROP = 0
const SPARK = 1
const GLINT = 2

function fragmentMesh() {
  const geometry = quad()
  const center = instances(CAPACITY, 3)
  const motion = instances(CAPACITY, 3)
  const style = instances(CAPACITY, 4)
  geometry.setAttribute('center', center)
  geometry.setAttribute('motion', motion)
  geometry.setAttribute('style', style)
  const mesh = batch('Strike fragments', 5, geometry, {
    // Premultiply drops normally. Hot metal has emission but zero coverage, so
    // drops, incandescent shards and the flash share one transparent draw.
    premultipliedAlpha: true,
    vertexShader: /* glsl */`
      ${sun}
      attribute vec3 center;
      attribute vec3 motion;
      attribute vec4 style;
      varying vec2 p;
      varying vec4 state;
      varying vec3 light;
      void main() {
        vec3 eye = (viewMatrix * vec4(center, 1.)).xyz;
        if (eye.z > -.11) {
          gl_Position = vec4(0., 0., -2., 1.);
          return;
        }
        vec3 travel = mat3(viewMatrix) * motion;
        // Project the velocity onto the local image plane, including foreshortening.
        vec2 v = travel.xy - eye.xy * (travel.z / min(-.025, eye.z));
        float span = length(v);
        vec2 axis = span > .00001 ? v / span : vec2(1.,0.);
        vec2 across = vec2(-axis.y,axis.x);
        float radius = max(style.y, min(.008, -eye.z * .00085));
        float fade = smoothstep(.15, .50, -eye.z);
        if (style.x == 0.) radius = min(radius, -eye.z * .009);
        if (style.x == 1.) {
          radius = min(radius, -eye.z * .005);
          // Draw the first millimetres of flight just over the bevel.
          eye *= 1. + .017 * (1. - smoothstep(.0, .14, style.z)) / eye.z;
        }
        float width = style.x == 1. ? radius * 3. : radius;
        span = min(span, -eye.z * .105);
        float extent = radius + .5 * span;
        if (style.x == 2.) {
          // Use the projected stroke as the glint axis but keep its centre fixed.
          span = 0.;
          width = min(radius, -eye.z * .19);
          extent = width * 1.45;
          fade *= smoothstep(.18, .66, -eye.z);
          // Clear the guard at oblique views. Scaling along the view ray
          // keeps the glint on the exact contact pixel and retains occlusion.
          eye *= 1. + .055 / eye.z;
        }
        eye.xy += axis * (extent * position.x - .5 * span) + across * width * position.y;
        vec3 key = mat3(viewMatrix) * sun;
        light = vec3(dot(key.xy, axis), dot(key.xy, across), key.z);
        state = vec4(style.x, style.z, style.w, fade);
        p = position.xy;
        gl_Position = projectionMatrix * vec4(eye, 1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec2 p;
      varying vec4 state;
      varying vec3 light;
      void main() {
        float kind = state.x, age = state.y, seed = state.z;
        float gain = state.w;
        vec3 color;
        if (kind == 0.) {
          float head = smoothstep(-.8, .68, p.x);
          float width = mix(.24 + .76 * head, .97, smoothstep(.015, .28, age));
          float bend = .045 * sin(8. * p.x + seed * 15.) * (1. - head);
          vec2 q = vec2(p.x, (p.y + bend) / width);
          float d = length(q);
          float aa = clamp(.55 * fwidth(d), .10, .52);
          gain *= (.32 + head * .65) * (1. - smoothstep(.94 - aa, .94 + aa, d));
          vec3 n = normalize(vec3(q, sqrt(max(0., .84 - d * d))));
          float lit = max(0., dot(n, light));
          float wet = pow(max(0., dot(n, normalize(light + vec3(0., 0., 1.001)))), 32.);
          color = vec3(.126, .004, .003) * (.59 + seed * .62)
            + vec3(.21, .013, .003) * lit + vec3(.56, .39, .24) * wet;
        } else if (kind == 1.) {
          float head = .5 + .5 * p.x;
          float y = abs(p.y) / (.35 + .65 * head);
          float core = exp(-y * y * 15.);
          float heat = 1. - smoothstep(.0, .94, age);
          float taper = smoothstep(.0, .42, head) * (1. - smoothstep(.77, 1., head));
          gain *= (core + .12 * exp(-y * y * 3.8)) * taper * (1. - age * age) * seed;
          color = mix(vec3(.85,.068,.003), vec3(5.1,2.1,.48), core * heat * head);
        } else {
          vec2 q = p * vec2(1.45, 1.);
          float d = length(q);
          float core = exp(-d * d * 178.);
          float scatter = exp(-d * 4.7) * (1. - smoothstep(.65, 1., d));
          float flare = exp(-abs(p.y) * 52.) * (1. - smoothstep(.0, .88, abs(p.x)));
          gain *= (core + .52 * scatter + .32 * flare) * (1. - age) * (1. - age);
          color = mix(vec3(2.4, 1.13, .41), vec3(8., 7., 5.), core);
        }
        gl_FragColor = vec4(color, gain);
        ${display}
        gl_FragColor.rgb *= gain;
        if (kind > .5) gl_FragColor.a = 0.;
      }
    `,
  })
  return { mesh, center, motion, style }
}

function particle() {
  return {
    kind: DROP, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
    age: 0, life: 0, ground: 0, drag: 0, radius: 0, seed: 0,
  }
}

export function fragments() {
  const { mesh, center, motion, style } = fragmentMesh()
  const stains = groundStains()
  const pool = Array.from({ length: CAPACITY }, particle)
  const across = new THREE.Vector3()
  const up = new THREE.Vector3()
  const velocity = new THREE.Vector3()
  let count = 0
  let overwrite = 0
  let blood = true
  let reduced = false
  let seed = 6247

  // Effects have a private sequence, so varying the visuals cannot change a match.
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  function launch(kind: number, origin: THREE.Vector3, vx: number, vy: number, vz: number,
    radius: number, life: number) {
    const p = pool[count < CAPACITY ? count++ : overwrite++ % CAPACITY]
    p.kind = kind
    p.x = origin.x
    p.y = origin.y
    p.z = origin.z
    p.vx = vx
    p.vy = vy
    p.vz = vz
    p.radius = radius
    p.age = 0
    p.life = life
    p.seed = random()
    p.drag = kind === DROP ? 1.25 + .012 / radius : 4.5 + p.seed * 4
    p.ground = kind === GLINT ? Infinity : (vy + Math.sqrt(vy * vy + 2 * G * p.y)) / G
  }

  function spray(point: THREE.Vector3, direction: THREE.Vector3, power: number) {
    if (!blood) return
    const total = Math.round(20 * power)
    across.set(-direction.z, 0, direction.x)
    if (across.lengthSq() < .0001) across.set(1, 0, 0)
    across.normalize()
    up.crossVectors(across, direction)
    for (let i = 0; i < total; i++) {
      // A few leading beads carry through. The slower group fans out around
      // that tangent. Only fine drops return toward the hilt.
      const lead = i < 3
      const back = !lead && i % 6 === 0
      const speed = (lead ? 4.75 + random() * 1.35 : .65 + random() * 3.85) * power
      const scatter = lead ? .78 : 2.55
      velocity.copy(direction).multiplyScalar(back ? -speed * .36 : speed)
        .addScaledVector(across, (random() - .5) * scatter)
        .addScaledVector(up, (random() - .54) * scatter * .78)
      const radius = lead ? .006 + random() * .003 : .0026 + random() ** 2 * (back ? .002 : .006)
      launch(DROP, point, velocity.x, velocity.y, velocity.z, radius, Infinity)
    }
  }

  function clash(point: THREE.Vector3, direction: THREE.Vector3, parry: boolean) {
    const total = parry ? 26 : 13
    for (let i = 0; i < total; i++) {
      const scatter = i % 3 === 0 ? 1.35 : .67
      const speed = (2.3 + random() * 10.1) * (parry ? 1.16 : .88)
      const carry = i % 4 === 0 ? -.73 : 1
      const vx = speed * (direction.x * carry + (random() - .5) * scatter)
      const vy = speed * (direction.y * .58 + (random() - .5) * scatter * 1.32)
      const vz = speed * (direction.z * carry + (random() - .5) * scatter)
      launch(SPARK, point, vx, vy, vz, .0018 + random() * .0036,
        .085 + random() ** 2 * (parry ? .30 : .18))
    }
    if (!reduced) launch(GLINT, point, direction.x, direction.y, direction.z,
      parry ? .235 : .145, parry ? .068 : .046)
  }

  function remove(i: number) {
    const p = pool[i]
    pool[i] = pool[--count]
    pool[count] = p
  }

  function update(dt: number, now: number) {
    for (let i = 0; i < count;) {
      const p = pool[i]
      p.age += dt
      if (p.age >= p.life || (p.kind === GLINT && reduced) || (p.kind === DROP && !blood)) {
        remove(i)
        continue
      }

      if (p.kind === GLINT) {
        center.setXYZ(i, p.x, p.y, p.z)
        motion.setXYZ(i, p.vx, p.vy, p.vz)
        style.setXYZW(i, GLINT, p.radius, p.age / p.life, 1)
        i++
        continue
      }

      // Integrate horizontal drag analytically. The vertical ballistic root also
      // gives the exact landing time when a long frame crosses the floor.
      const t = Math.min(p.age, p.ground)
      const damp = Math.exp(-p.drag * t)
      const distance = (1 - damp) / p.drag
      const x = p.x + p.vx * distance
      const z = p.z + p.vz * distance
      const vx = p.vx * damp, vz = p.vz * damp
      if (p.age >= p.ground) {
        if (p.kind === DROP) {
          stains.land(x, z, vx, vz, p.radius, now - (p.age - p.ground), p.seed)
        }
        remove(i)
        continue
      }

      const y = p.y + t * (p.vy - .5 * G * t)
      const exposure = p.kind === SPARK ? .004 + .008 * p.seed :
        .003 + (.004 + p.seed * .013) * Math.exp(-t * 21)
      const shutter = Math.min(t, exposure)
      const horizontal = Math.expm1(p.drag * shutter) / p.drag
      const gain = p.kind === SPARK ? (.68 + p.seed * .32) * (reduced ? .34 : 1) : p.seed
      center.setXYZ(i, x, y, z)
      motion.setXYZ(i, vx * horizontal, (p.vy - G * (t - .5 * shutter)) * shutter, vz * horizontal)
      style.setXYZW(i, p.kind, p.radius, t / (p.kind === DROP ? p.ground : p.life), gain)
      i++
    }
    mesh.geometry.instanceCount = count
    mesh.visible = count > 0
    if (count) center.needsUpdate = motion.needsUpdate = style.needsUpdate = true
    stains.update(now)
  }

  function configure(enabled: boolean, reducedFlash: boolean, now: number) {
    blood = enabled
    reduced = reducedFlash
    if (!blood) stains.reset()
    update(0, now)
  }

  function reset() {
    count = overwrite = mesh.geometry.instanceCount = 0
    seed = 6247
    mesh.visible = false
    stains.reset()
  }

  return { mesh, stains: stains.mesh, spray, clash, configure, update, reset }
}
