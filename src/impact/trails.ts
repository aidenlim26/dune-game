import * as THREE from 'three'
import type { Actor } from '../shared.ts'
import { MOVES } from '../combat/moves.ts'
import { batch, display, sun } from './mesh.ts'

const HISTORY = 20
const MAX_EXPOSURE = .046
const MAX_TRAVEL = .70
const MAX_SLICES = 384

function pose() {
  return {
    base: new THREE.Vector3(), tip: new THREE.Vector3(), time: 0, strength: 0,
    exposure: MAX_EXPOSURE, distance: 0, length: 0,
  }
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
        // A few centimetres fill the frame beside the player's eyes.
        float room = smoothstep(.42, 1.95, -eye.z);
        float gain = mix(.55, 1., room) * smoothstep(.14, .47, -eye.z);
        blade = vec3(stroke.x, stroke.y * mix(1.6, 1., room), stroke.z * gain);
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
        float glint = pow(clamp(shine, 0., 1.), 8.);
        float x = blade.x;
        float age = blade.y;
        float width = max(.009, fwidth(x));
        float thread = 1. - smoothstep(.0, width * 1.55, abs(x - .973));
        thread *= sqrt(.009 / width);
        float bevel = exp(-abs(x - .83) * 31.);
        float body = smoothstep(.18, .72, x) * (1. - smoothstep(.78, 1., x));
        float tail = 1. - smoothstep(.0, 1., age);
        // Let the sand and armour read through the darker flat. A thin
        // reflection on the bevel catches more light at grazing angles.
        float gain = tail * blade.z;
        float edge = .11 * thread + .04 * bevel;
        float alpha = gain * (.064 * body * tail + edge * (.75 + .72 * glint));
        float reflection = gain * edge * (.22 + .68 * glint);
        vec3 tint = mix(vec3(.19, .205, .235), vec3(.80, .62, .38), glint);
        gl_FragColor = vec4(tint + vec3(.51, .42, .30) * (thread + bevel), alpha);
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
    const length = base.distanceTo(tip)
    const distance = tip.distanceTo(prev.tip)
    if (!continuous || dt > .055 || Math.abs(prev.length - length) > .035 ||
        base.distanceToSquared(prev.base) > Math.min(.75, 34 * dt) ** 2 ||
        distance > Math.min(1.5, 57 * dt)) track.size = 0
    track.head = (track.head + 1) % HISTORY
    const p = track.at(0)
    p.time = now + dt
    p.base.copy(base)
    p.tip.copy(tip)
    p.distance = distance
    p.length = length
    const attack = actor.attack
    const cutting = actor.action === 'attack' && actor.phase === 'active' && !actor.bladeClash &&
      attack && attack !== 'kick' && !(attack === 'thrust' && actor.phaseT > .45)
    p.strength = cutting && track.size && dt > 0
      ? THREE.MathUtils.smoothstep(distance / dt, 2.2, 13) : 0
    p.exposure = cutting ? Math.min(MAX_EXPOSURE, MOVES[attack].active * .29) : MAX_EXPOSURE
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

  // Fit a quadratic to the previous two intervals. Never change an old arc
  // when the next sample arrives. Limit the slope so neither end doubles back.
  function slice(track: Track, i: number, now: number, travelled: number) {
    const a = track.at(i + 1), b = track.at(i)
    const before = i + 2 < track.size && a.strength ? track.at(i + 2) : a
    const dt = b.time - a.time
    const count = Math.min(5, Math.ceil(dt * 135))
    const ratio = before === a ? 0 : dt / (a.time - before.time)
    const curvature = dt / (b.time - before.time)
    for (let j = 0; j < count && slices < MAX_SLICES; j++, slices++) {
      for (let side = 0; side < 2; side++) {
        const t = (j + side) / count
        const u = 1 - t
        const age = Math.max((now - b.time + dt * u) / b.exposure,
          (travelled + b.distance * u) / MAX_TRAVEL)
        const gain = (a.strength || b.strength) * u + b.strength * t
        for (let h = 0; h < 2; h++) {
          const key = h ? 'tip' : 'base'
          edge.lerpVectors(a[key], b[key], t)
          if (ratio && t && u) {
            next.subVectors(b[key], a[key])
            tangent.subVectors(a[key], before[key]).multiplyScalar(ratio)
            if (tangent.dot(next) > 0 && tangent.lengthSq() < 4 * next.lengthSq()) {
              edge.addScaledVector(tangent.sub(next), t * u * curvature)
            }
          }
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
      if (now - track.at(0).time > MAX_EXPOSURE) {
        tracks.delete(id)
        continue
      }
      let travelled = 0
      for (let i = 0; i + 1 < track.size; i++) {
        const p = track.at(i)
        if (now - p.time >= p.exposure || travelled >= MAX_TRAVEL) break
        if (p.strength) {
          slice(track, i, now, travelled)
          travelled += p.distance
        }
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
