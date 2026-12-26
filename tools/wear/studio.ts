// Fixed poses and synthetic contacts for repeatable comparisons in Chrome.
import * as THREE from 'three'
import { Fighter } from '../../src/combat/fighter.ts'
import { createFighter } from '../../src/fighters/index.ts'
import type { Attack, CombatEvent, Kind } from '../../src/shared.ts'
import { createWear } from '../../src/wear/index.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
const eye = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, .025, 100)
const key = new THREE.DirectionalLight(0xffdeb1, 5.05)
key.position.set(.43, .265, -.863)
const sky = new THREE.HemisphereLight(0xd5e5ff, 0xe5ab79, 1.45)
const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ color: 0xba8762 }))
ground.rotation.x = -Math.PI / 2
scene.background = new THREE.Color(0xf5d5ac)
scene.add(eye, key, sky, ground)

function figure(kind: Kind, id: number, z = 0) {
  const actor = new Fighter(id, kind, 0, z, id ? Math.PI : 0, 'veteran', () => {})
  const view = createFighter(kind)
  const skin = view.root.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh
  const hands = view.viewModel?.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh | undefined
  view.root.rotation.y = actor.yaw
  view.root.position.z = z
  scene.add(view.root)
  if (view.viewModel) eye.add(view.viewModel)
  view.update(actor, 1 / 120, 0)
  return { actor, view, skin, hands, attach: () => createWear(skin, hands) }
}

const rider = figure('rider', 0, 1.32)
const guard = figure('guard', 1)
const neighbour = figure('guard', 2)
const shadow = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
neighbour.view.root.position.x = 1
neighbour.view.root.visible = false
rider.view.root.visible = false
let riderMarks: ReturnType<typeof createWear>, guardMarks: ReturnType<typeof createWear>
function frame(first = false) {
  eye.position.set(0, first ? 1.61 : 1.42, first ? 1.28 : 1.17)
  eye.lookAt(0, first ? 1.33 : 1.27, 0)
  eye.fov = first ? 70 : 38
  eye.updateProjectionMatrix()
  rider.view.viewModel!.visible = first
  rider.view.root.visible = first
  if (first) rider.skin.material = shadow
}
frame()

function hit(attack: Attack, y?: number, x = 0, z = .335) {
  const e: CombatEvent = { type: 'hit', source: 0, target: 1, x, y, z, attack, yaw: 0, damage: 35 }
  guardMarks.strike(e, guard.actor)
  riderMarks.strike(e, rider.actor)
}

function render() {
  renderer.render(scene, eye)
  const { calls, triangles } = renderer.info.render
  const { textures, geometries } = renderer.info.memory
  return { calls, triangles, textures, geometries, programs: renderer.info.programs?.length }
}

export function shot(name: string) {
  switch (name) {
    case 'untouched':
      guard.view.root.visible = false
      neighbour.view.root.visible = true
      neighbour.view.root.position.x = 0
      break
    case 'pristine':
      guard.view.root.visible = true
      neighbour.view.root.visible = false
      neighbour.view.root.position.x = 1
      break
    case 'fresh':
      riderMarks = rider.attach()
      guardMarks = guard.attach()
      break
    case 'clean-gear':
      eye.position.set(0, 1.53, 1.39)
      eye.lookAt(0, 1.36, 0)
      eye.fov = 43
      eye.updateProjectionMatrix()
      break
    case 'helmet':
      hit('overhead', 1.745)
      break
    case 'collar':
      hit('collar', 1.512, .16, .121)
      break
    case 'reverse':
      hit('reverse', 1.357, .032, .183)
      break
    case 'sweep':
      hit('sweep', .995, .088, .18)
      break
    case 'released':
      guardMarks.release()
      riderMarks.release()
      break
    case 'turned': {
      // The helmet must turn with its joint independently of the collar.
      const joint = guard.skin.skeleton.getBoneByName('head')!
      const original = joint.quaternion.clone()
      joint.rotateY(.59)
      const stats = render()
      joint.quaternion.copy(original)
      return stats
    }
    case 'dry-gear':
      guardMarks.setVisible(false)
      break
    case 'restore-gear':
      guardMarks.setVisible(true)
      break
    case 'clear-gear':
      guardMarks.dispose()
      riderMarks.dispose()
      guardMarks = guard.attach()
      riderMarks = rider.attach()
      frame()
      break
    case 'cut':
      hit('cut', 1.36)
      break
    case 'one-edge':
      frame(true)
      break
    case 'two':
      frame()
      hit('rise', .83)
      break
    case 'neighbour':
      neighbour.view.root.visible = true
      eye.position.set(.5, 1.46, 1.98)
      eye.lookAt(.5, 1.17, 0)
      break
    case 'edge':
      neighbour.view.root.visible = false
      frame(true)
      break
    case 'edge-only':
      guard.view.root.visible = false
      break
    case 'dry-edge':
      riderMarks.setVisible(false)
      guardMarks.setVisible(false)
      break
    case 'dry':
      guard.view.root.visible = true
      frame()
      break
    case 'restored':
      riderMarks.setVisible(true)
      guardMarks.setVisible(true)
      break
    case 'again':
      hit('collar', 1.51)
      break
    case 'fallen':
      guard.actor.hitPower = 1
      guard.actor.action = 'dead'
      for (let i = 0; i <= 180; i++) {
        guard.actor.elapsed = i / 120
        guard.view.update(guard.actor, 1 / 120, i / 120)
      }
      eye.position.set(.8, 1.48, .11).add(guard.skin.skeleton.getBoneByName('chest')!.getWorldPosition(new THREE.Vector3()))
      eye.lookAt(guard.skin.skeleton.getBoneByName('chest')!.getWorldPosition(new THREE.Vector3()))
      break
    case 'reset':
      riderMarks.dispose()
      guardMarks.dispose()
      frame()
      guard.view.root.visible = false
      neighbour.view.root.visible = true
      neighbour.view.root.position.x = 0
      break
  }
  return render()
}

export function benchmark() {
  const times = []
  const attacks = ['cut', 'heavy', 'sweep', 'reverse', 'collar'] as const
  for (let i = 0; i < 150; i++) {
    const start = performance.now()
    hit(attacks[i % attacks.length])
    times.push(performance.now() - start)
  }
  times.sort((a, b) => a - b)
  return { pairCPUms: { median: times[75], p95: times[142] }, ...render() }
}
