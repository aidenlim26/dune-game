import * as THREE from 'three'
import type { Actor } from '../shared.ts'
import { batch, display, sun } from './mesh.ts'

const HISTORY = 20
const EXPOSURE = 0.084
const MAX_SLICES = 384

function pose() {
  return { base: new THREE.Vector3(), tip: new THREE.Vector3(), time: 0, strength: 0 }
}

class Track {
  readonly history = Array.from({ length: HISTORY }, pose)
  head = 0
  size = 0
  frame = -1
  bend = 0

  at(age: number) {
    return this.history[(this.head + HISTORY - age) % HISTORY]
  }
}

function ribbon() {
  const g = new THREE.BufferGeometry()
  const indices = new Uint16Array(MAX_SLICES * 6)
  for (let i = 0; i < MAX_SLICES; i++) {
    const n = i * 4
    indices.set([n, n + 1, n + 2, n + 1, n + 3, n + 2], i * 6)
  }
  g.setIndex(new THREE.BufferAttribute(indices, 1))
  g.setDrawRange(0, 0)
  return batch('Blade trails', 4, g, {
    premultipliedAlpha: true,
    vertexShader: /* glsl */`
      attribute vec3 stroke;
      varying vec3 blade;
      varying vec3 point;
      void main() {
        vec4 eye = viewMatrix * vec4(position, 1.);
        point = position;
        blade = vec3(stroke.xy, stroke.z * smoothstep(.10, .50, -eye.z));
        gl_Position = projectionMatrix * eye;
      }
    `,
    fragmentShader: /* glsl */`
      ${sun}
      varying vec3 blade;
      varying vec3 point;
      void main() {
        vec3 plane = cross(dFdx(point), dFdy(point));
        vec3 halfDir = normalize(sun + normalize(cameraPosition - point));
        float shine = abs(dot(plane, halfDir)) * inversesqrt(max(dot(plane,plane), 1.e-14));
        float glint = pow(clamp(shine, 0., 1.), 9.);
        float x = blade.x;
        float age = blade.y;
        float width = max(.006, fwidth(x));
        float thread = 1. - smoothstep(.0, width * 1.2, abs(x - .976));
        thread *= sqrt(.006 / width);
        float bevel = exp(-abs(x - .895) * 80.);
        float veil = smoothstep(.07, .87, x) * (1. - smoothstep(.95, 1., x));
        float tail = 1. - smoothstep(.0, 1., age);
        float gain = tail * blade.z * (.75 + .55 * glint);
        float alpha = gain * (.145 * veil + .087 * bevel + .32 * thread);
        float reflection = gain * (.027 * veil + .045 * bevel + .19 * thread);
        vec3 tint = mix(vec3(.77, .83, .92), vec3(1.85, 1.38, .85), glint);
        gl_FragColor = vec4(tint + thread * .45, alpha);
        ${display}
        gl_FragColor.rgb *= alpha + reflection;
      }
    `,
  })
}

export function bladeTrails() {
  const mesh = ribbon()
  const positions = new THREE.BufferAttribute(new Float32Array(MAX_SLICES * 12), 3)
    .setUsage(THREE.DynamicDrawUsage)
  const stroke = new THREE.BufferAttribute(new Float32Array(MAX_SLICES * 12), 3)
    .setUsage(THREE.DynamicDrawUsage)
  mesh.geometry.setAttribute('position', positions)
  mesh.geometry.setAttribute('stroke', stroke)

  const tracks = new Map<number, Track>()
  const edge = new THREE.Vector3()
  const next = new THREE.Vector3()
  const tangent = new THREE.Vector3()
  let frame = 0
  let slices = 0

  function sample(actor: Actor, base: THREE.Vector3, tip: THREE.Vector3, dt: number, now: number) {
    let track = tracks.get(actor.id)
    if (!track) {
      track = new Track()
      tracks.set(actor.id, track)
    }
    const prev = track.at(0)
    const continuous = track.frame === frame - 1 && track.size > 0
    track.frame = frame
    if (dt === 0 && continuous) return
    track.bend = actor.action !== 'guard' ? 0 :
      actor.kind === 'rider' ? .10 : actor.kind === 'captain' ? .08 : 0
    // A camera switch can move the view-model much farther than the arm
    // could travel in one step. Never bridge that gap with a bright triangle.
    if (!continuous || dt > 0.055 || base.distanceToSquared(prev.base) > Math.min(.75, 34 * dt) ** 2 ||
        tip.distanceToSquared(prev.tip) > Math.min(1.5, 57 * dt) ** 2) track.size = 0
    track.head = (track.head + 1) % HISTORY
    const p = track.at(0)
    p.time = now + dt
    p.base.copy(base)
    p.tip.copy(tip)
    const cutting = actor.action === 'attack' && actor.phase === 'active' && actor.attack !== 'kick'
    p.strength = cutting && track.size && dt > 0
      ? THREE.MathUtils.smoothstep(p.tip.distanceTo(prev.tip) / dt, 1.4, 11) : 0
    track.size = Math.min(track.size + 1, HISTORY)
  }

  // Contacts precede this frame's pose. Use the last visible edge only when it is near
  // the simulation contact. The victim's guard is a better anchor than a recoiling sword.
  function align(id: number, contact: THREE.Vector3, direction?: THREE.Vector3) {
    const track = tracks.get(id)
    if (!track || track.frame !== frame - 1) return
    const p = track.at(0)
    edge.subVectors(p.tip, p.base)
    const along = next.subVectors(contact, p.base).dot(edge) / Math.max(.001, edge.lengthSq())
    const t = THREE.MathUtils.clamp(along, direction ? .13 : .46, 1)
    next.copy(p.base).addScaledVector(edge, t)
    if (!direction) {
      // In guard the curved blades bow below the straight base-to-tip chord.
      // Project down across that chord so the glint also fits the scaled view model.
      if (track.bend) {
        const sag = track.bend * edge.length() * Math.sin(Math.PI * t)
        edge.normalize()
        tangent.copy(edge).multiplyScalar(edge.y)
        tangent.y -= 1
        next.addScaledVector(tangent.normalize(), sag)
      }
      contact.lerp(next, 1 - THREE.MathUtils.smoothstep(next.distanceTo(contact), .43, .66))
      return
    }
    // On a cut, advance the sampled edge by at most one frame towards the
    // contact. Follow its true tangent unless the weapon has already reversed.
    if (!p.strength) return
    const prev = track.at(1)
    edge.lerpVectors(prev.base, prev.tip, t)
    tangent.subVectors(next, edge)
    const reach = Math.min(.28, tangent.length())
    tangent.normalize()
    if (direction.dot(tangent) < .4) return
    const lead = edge.subVectors(contact, next).dot(tangent)
    next.addScaledVector(tangent, THREE.MathUtils.clamp(lead, 0, reach))
    const weight = 1 - THREE.MathUtils.smoothstep(next.distanceTo(contact), .16, .51)
    contact.lerp(next, weight)
    direction.lerp(tangent, weight * .45).normalize()
  }

  // Interpolate both moving endpoints with the same Catmull-Rom weights. This keeps
  // the outer thread smooth even when a fast swing has only a few rendered poses.
  function slice(track: Track, i: number, now: number) {
    const a = track.at(i + 1), b = track.at(i)
    const before = i + 2 < track.size && a.strength ? track.at(i + 2) : a
    const after = i > 0 && track.at(i - 1).strength ? track.at(i - 1) : b
    const count = Math.min(5, Math.ceil((b.time - a.time) * 135))
    for (let j = 0; j < count && slices < MAX_SLICES; j++, slices++) {
      for (let side = 0; side < 2; side++) {
        const t = (j + side) / count
        const u = 1 - t
        const k0 = -.5 * t * u * u
        const k3 = -.5 * u * t * t
        const k1 = u - 2 * k0 + k3
        const k2 = t - 2 * k3 + k0
        const age = (now - (a.time * u + b.time * t)) / EXPOSURE
        const gain = (a.strength || b.strength) * u + b.strength * t
        for (let h = 0; h < 2; h++) {
          const key = h ? 'tip' : 'base'
          edge.copy(before[key]).multiplyScalar(k0).addScaledVector(a[key], k1)
            .addScaledVector(b[key], k2).addScaledVector(after[key], k3)
          const n = slices * 4 + side * 2 + h
          positions.setXYZ(n, edge.x, edge.y, edge.z)
          stroke.setXYZ(n, h, age, gain)
        }
      }
    }
  }

  function update(now: number) {
    slices = 0
    for (const [id, track] of tracks) {
      if (now - track.at(0).time > EXPOSURE) {
        tracks.delete(id)
        continue
      }
      for (let i = 0; i + 1 < track.size; i++) {
        const p = track.at(i)
        if (now - p.time >= EXPOSURE) break
        if (p.strength) slice(track, i, now)
      }
    }
    frame++
    mesh.visible = slices > 0
    mesh.geometry.setDrawRange(0, slices * 6)
    if (mesh.visible) {
      positions.needsUpdate = true
      stroke.needsUpdate = true
    }
  }

  function reset() {
    tracks.clear()
    frame = 0
    mesh.visible = false
    mesh.geometry.setDrawRange(0, 0)
  }

  return { mesh, sample, align, update, reset }
}
