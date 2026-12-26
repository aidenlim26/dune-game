import * as THREE from 'three'
import type { Actor, Attack, CombatEvent, Match } from '../shared.ts'
import { fragments } from './fragments.ts'
import { bladeTrails } from './trails.ts'

// Local strike tangent (right, up, forward) and fallback contact height in metres.
const strokes: Record<Exclude<Attack, 'kick'>, [number, number, number, number]> = {
  cut:      [-1, -.21, .23, 1.24],
  backcut:  [ 1,  .32, .21, 1.19],
  thrust:   [.1,  .08,   1, 1.23],
  overhead: [-.14, -1, .29, 1.49],
  heavy:    [-1, -.43, .32, 1.32],
  rise:     [-.86, .7, .26, 1.08],
}

export function createImpacts(scene: THREE.Scene) {
  const trails = bladeTrails()
  const particles = fragments()
  const batches = [particles.stains, trails.mesh, particles.mesh]
  scene.add(...batches)
  const point = new THREE.Vector3()
  const direction = new THREE.Vector3()
  let now = 0
  let disposed = false

  function event(e: CombatEvent, match: Match) {
    // The simulation already emits the damaging contact before a death.
    if (e.type !== 'hit' && e.type !== 'break' && e.type !== 'parry' && e.type !== 'block') return
    const attack = e.attack ?? match.actors.find(a => a.id === e.source)?.attack ?? 'cut'
    if (attack === 'kick') return
    const [right, up, forward, height] = strokes[attack]
    const s = Math.sin(e.yaw), c = Math.cos(e.yaw)
    direction.set(right * c - forward * s, up, -right * s - forward * c).normalize()
    if (e.type !== 'hit') {
      point.set(e.x, e.y ?? 1.32, e.z)
      if (e.y === undefined && e.target !== undefined) trails.align(e.target, point)
      particles.clash(point, direction, e.type === 'parry')
    }
    if (e.type === 'hit' || e.type === 'break') {
      point.set(e.x, e.y ?? height, e.z)
      if (e.y === undefined) trails.align(e.source, point, direction)
      const power = THREE.MathUtils.clamp(1 + ((e.damage ?? 35) - 35) * .006, .8, 1.24)
      particles.spray(point, direction, power)
    }
  }

  function blade(actor: Actor, base: THREE.Vector3, tip: THREE.Vector3, dt: number) {
    trails.sample(actor, base, tip, Math.max(dt, 0), now)
  }

  // The shader uses the rendering camera's view matrix, including during hit-stop.
  function update(dt: number, _camera: THREE.Camera) {
    const step = Math.max(dt, 0)
    now += step
    trails.update(now)
    particles.update(step, now)
  }

  function configure(blood: boolean, reducedFlash: boolean) {
    particles.configure(blood, reducedFlash, now)
  }

  function reset() {
    now = 0
    trails.reset()
    particles.reset()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    reset()
    scene.remove(...batches)
    for (const mesh of batches) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }

  return { event, blade, update, configure, reset, dispose }
}
