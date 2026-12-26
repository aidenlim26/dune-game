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
        float fade = smoothstep(.11, .44, -eye.z);
        if (style.x == 1.) radius = min(radius, -eye.z * .005);
        float width = style.x == 1. ? radius * 3. : radius;
        float extent = radius + .5 * span;
        if (style.x == 2.) {
          extent = radius * 1.7;
          fade *= smoothstep(.27, .85, -eye.z);
          // Put the glint just in front of the metal without disabling the depth test.
          eye *= 1. + .014 / eye.z;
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
          float width = mix(.43 + .57 * head, .94, smoothstep(.04, .55, age));
          float bend = .07 * sin(9. * p.x + seed * 15.) * (1. - head);
          vec2 q = vec2(p.x, (p.y + bend) / width);
          float d = length(q);
          float aa = clamp(.55 * fwidth(d), .10, .52);
          gain *= (.66 + head * .31) * (1. - smoothstep(.94 - aa, .94 + aa, d));
          vec3 n = normalize(vec3(q, sqrt(max(0., .84 - d * d))));
          float lit = max(0., dot(n, light));
          float wet = pow(max(0., dot(n, normalize(light + vec3(0., 0., 1.001)))), 32.);
          color = vec3(.126, .004, .003) * (.59 + seed * .62)
            + vec3(.21, .013, .003) * lit + vec3(.56, .39, .24) * wet;
        } else if (kind == 1.) {
          float head = .5 + .5 * p.x;
          float y = abs(p.y) / (.48 + .52 * head);
          float core = exp(-y * y * 15.);
          float heat = 1. - smoothstep(.0, .94, age);
          float taper = smoothstep(.0, .42, head) * (1. - smoothstep(.77, 1., head));
          gain *= (core + .17 * exp(-y * y * 3.8)) * taper * (1. - age * age) * seed;
          color = mix(vec3(.94,.09,.005), vec3(4.8,1.76,.37), core * heat * head);
        } else {
          vec2 q = p * vec2(1.7, 1.);
          float d = length(q);
          float core = exp(-d * d * 178.);
          float scatter = exp(-d * 4.7) * (1. - smoothstep(.65, 1., d));
          float flare = exp(-abs(p.y) * 70.) * (1. - smoothstep(.0, .98, abs(p.x)));
          gain *= (core + .6 * scatter + .43 * flare) * (1. - age) * (1. - age);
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
    radius: number, age: number, life: number) {
    const p = pool[count < CAPACITY ? count++ : overwrite++ % CAPACITY]
    p.kind = kind
    p.x = origin.x
    p.y = origin.y
    p.z = origin.z
    p.vx = vx
    p.vy = vy
    p.vz = vz
    p.radius = radius
    p.age = age
    p.life = life
    p.seed = random()
    p.drag = kind === DROP ? 1.25 + .012 / radius : 2 + p.seed * 2.5
    p.ground = (vy + Math.sqrt(vy * vy + 2 * G * p.y)) / G
  }

  function spray(point: THREE.Vector3, direction: THREE.Vector3, power: number) {
    if (!blood) return
    const total = Math.round(27 * power)
    for (let i = 0; i < total; i++) {
      const jet = i < 4
      // The leading filaments travel along the cut. Heavier beads fall close
      // to the body, with a few smaller ones cast back toward the hilt.
      const speed = (jet ? 4.7 + random() * 1.9 : .5 + random() * 4.5) * power
      const carry = !jet && random() < .2 ? -speed * .38 : speed
      const scatter = jet ? 1.46 : 2.9
      const vx = direction.x * carry + (random() - .5) * scatter
      const vy = direction.y * speed + (random() - .55) * scatter * 1.36
      const vz = direction.z * carry + (random() - .5) * scatter
      const radius = jet ? .010 + random() * .006 : .0032 + random() ** 2 * .010
      launch(DROP, point, vx, vy, vz, radius, random() * .026, Infinity)
    }
  }

  function clash(point: THREE.Vector3, direction: THREE.Vector3, parry: boolean) {
    const total = parry ? 34 : 17
    for (let i = 0; i < total; i++) {
      const scatter = i % 3 === 0 ? 1.35 : .67
      const speed = (1.7 + random() * 6.8) * (parry ? 1.16 : .88)
      const carry = i % 4 === 0 ? -.73 : 1
      const vx = speed * (direction.x * carry + (random() - .5) * scatter)
      const vy = speed * (direction.y * .67 + (random() - .5) * scatter * 1.6)
      const vz = speed * (direction.z * carry + (random() - .5) * scatter)
      launch(SPARK, point, vx, vy, vz, .002 + random() * .0045, random() * .024,
        .105 + random() ** 2 * (parry ? .40 : .24))
    }
    if (!reduced) launch(GLINT, point, 0, 0, 0, parry ? .32 : .19, 0, parry ? .084 : .052)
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

      const y = p.kind === GLINT ? p.y : p.y + t * (p.vy - .5 * G * t)
      const exposure = p.kind === SPARK ? .006 + .014 * p.seed :
        .006 + (.012 + p.seed * .038) * Math.exp(-t * 15)
      const shutter = p.kind === GLINT ? 0 : Math.min(t, exposure)
      const gain = p.kind === SPARK ? (.68 + p.seed * .32) * (reduced ? .34 : 1) : p.seed
      center.setXYZ(i, x, y, z)
      motion.setXYZ(i, vx * shutter, (p.vy - G * (t - .5 * shutter)) * shutter, vz * shutter)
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
