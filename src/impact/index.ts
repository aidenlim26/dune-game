import * as THREE from 'three'
import type { Actor, Attack, CombatEvent, Match } from '../shared.ts'
import { STEP } from '../shared.ts'
import { MOVES } from '../combat/moves.ts'
import { BLADE, bladePose } from '../combat/path.ts'
import { fragments } from './fragments.ts'
import { bladeTrails } from './trails.ts'

type BladeAttack = Exclude<Attack, 'kick'>
// Local tangent (right, up, forward) and height for contacts without a release pose.
const strokes: Record<BladeAttack, [number, number, number, number]> = {
  cut:      [-1, -.21, .23, 1.24],
  backcut:  [ 1,  .32, .21, 1.19],
  sweep:    [-1,  .07, .16,  .98],
  reverse:  [ 1, -.21, .08, 1.15],
  collar:   [-1,    0, .13, 1.52],
  thrust:   [.1,  .08,   1, 1.23],
  overhead: [-.14, -1, .29, 1.49],
  heavy:    [-1, -.43, .32, 1.32],
  rise:     [-.86, .7, .26, 1.08],
}

const rightAxis = new THREE.Vector3(1, 0, 0)
const upAxis = new THREE.Vector3(0, 1, 0)
const rad = Math.PI / 180

// Track the material point that actually struck. Undo its grip transform, then
// apply the grip from one simulation tick earlier. Render cadence, first-person
// offsets and the defender's recoil cannot shift this world-space tangent.
function followEdge(source: Actor, attack: BladeAttack, point: THREE.Vector3,
  direction: THREE.Vector3, previous: THREE.Vector3) {
  const phase = source.bladeClash?.attack === attack ? source.bladeClash.phaseT :
    source.attack === attack && source.phase === 'active' ? source.phaseT : 0
  if (phase <= 0) return
  const length = BLADE[source.kind].length
  const active = MOVES[attack].active
  const dt = Math.min(STEP, phase * active)
  const current = bladePose(attack, phase, length, source.drawIn)
  const before = bladePose(attack, Math.max(0, phase - dt / active), length, source.drawIn)
  previous.set(point.x - source.x, point.y, point.z - source.z)
    .applyAxisAngle(upAxis, -source.yaw)
    .sub(current)
    .applyAxisAngle(upAxis, -current.yaw)
    .applyAxisAngle(rightAxis, (90 - current.elevation) * rad)
    .applyAxisAngle(upAxis, (before.roll - current.roll) * rad)
    .applyAxisAngle(rightAxis, (before.elevation - 90) * rad)
    .applyAxisAngle(upAxis, before.yaw)
    .add(before)
    .applyAxisAngle(upAxis, source.yaw)
  // Measured root velocity includes the committed stride and body collisions.
  previous.x += source.x - source.vx * dt
  previous.z += source.z - source.vz * dt
  previous.subVectors(point, previous)
  // At full extension a thrust can be stationary or already drawing back.
  if (previous.lengthSq() > 1e-5 && previous.dot(direction) > 0) direction.copy(previous).normalize()
}

export function createImpacts(scene: THREE.Scene) {
  const trails = bladeTrails()
  const particles = fragments()
  const batches = [particles.stains, trails.mesh, particles.mesh]
  scene.add(...batches)
  const point = new THREE.Vector3()
  const direction = new THREE.Vector3()
  const previous = new THREE.Vector3()
  let now = 0
  let disposed = false

  function event(e: CombatEvent, match: Match) {
    if (e.type === 'wave' && match.raid?.phase === 'reinforcements' && match.raid.choice === 'relay') {
      const { x, z } = match.raid.relay
      point.set(x, 1.24, z)
      direction.set(match.player.x - x, .7, match.player.z - z).normalize()
      particles.clash(point, direction, true)
      return
    }
    // The simulation already emits the damaging contact before a death.
    if (e.type !== 'hit' && e.type !== 'break' && e.type !== 'parry' && e.type !== 'block') return
    const source = match.actors.find(a => a.id === e.source)
    const attack = e.attack ?? source?.attack ?? 'cut'
    if (attack === 'kick') return
    const [right, up, forward, height] = strokes[attack]
    const s = Math.sin(e.yaw), c = Math.cos(e.yaw)
    direction.set(right * c - forward * s, up, -right * s - forward * c).normalize()
    point.set(e.x, e.y ?? 1.32, e.z)
    if (e.y !== undefined && source) followEdge(source, attack, point, direction, previous)
    if (e.type !== 'hit') {
      if (e.y === undefined && e.target !== undefined) trails.align(e.target, point)
      particles.clash(point, direction, e.type === 'parry')
    }
    if (e.type === 'hit' || e.type === 'break') {
      if (e.y === undefined) trails.align(e.source, point.set(e.x, height, e.z), direction)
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
