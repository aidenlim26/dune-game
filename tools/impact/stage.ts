// Isolated visual fixture. Poses and contacts are synthetic, with no running game or inputs.
import * as THREE from 'three'
import { createFighter } from '../../src/fighters/index.ts'
import { createFilm } from '../../src/film/index.ts'
import { createImpacts } from '../../src/impact/index.ts'
import type { Actor, CombatEvent, Match } from '../../src/shared.ts'

function actor(id: number, z: number): Actor {
  return {
    id, kind: id ? 'guard' : 'rider', x: 0, z, yaw: id ? Math.PI : 0, vx: 0, vz: 0,
    hp: 100, maxHp: 100, stamina: 100, maxStamina: 100, action: 'idle', elapsed: .3,
    progress: 0, attack: null, phase: 'none', phaseT: 0, moveYaw: 0, hitYaw: 0,
    hitAge: 10, hitPower: 0, sprinting: false, sandCooldown: 0, riposte: 0,
  }
}

const player = actor(0, 1.41), target = actor(1, 0)
const match: Match = {
  player, actors: [player, target], events: [], time: 0, wave: 1, waves: 1, waveTime: 0,
  kills: 0, status: 'playing', step() {},
}
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, .025, 150)
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
document.body.appendChild(renderer.domElement)
const film = document.body.hasAttribute('data-film') ? createFilm(renderer) : null
const key = new THREE.DirectionalLight(0xffdeb1, 5.05)
key.position.set(.43, .265, -.863).multiplyScalar(8)
key.castShadow = true
key.shadow.normalBias = .009
key.shadow.mapSize.set(1024, 1024)
const fill = new THREE.HemisphereLight(0xd5e5ff, 0xe5ab79, 1.45)
const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({
  color: 0xc79062, roughness: .93,
}))
floor.rotation.x = -Math.PI / 2
floor.receiveShadow = true
scene.background = new THREE.Color(0xf9d6ae)
scene.add(camera, key, fill, floor)
const views = match.actors.map(a => {
  const view = createFighter(a.kind)
  view.root.position.set(a.x, 0, a.z)
  view.root.rotation.y = a.yaw
  scene.add(view.root)
  if (view.viewModel) camera.add(view.viewModel)
  return view
})
const fx = createImpacts(scene)
const base = new THREE.Vector3(), tip = new THREE.Vector3()

interface Shot {
  first?: boolean
  reduced?: boolean
  blood?: boolean
  incoming?: boolean
  previous?: boolean
}

function shot(frame: number, type: CombatEvent['type'], options: Shot = {}) {
  const { first = false, reduced = false, blood = true, incoming, previous } = options
  fx.reset()
  fx.configure(blood, reduced)
  if (previous) {
    fx.event({ type: 'hit', attack: 'cut', source: 0, target: 1, yaw: 0, x: .8, z: .54 }, match)
    fx.update(1.6, camera)
  }
  const attacker = incoming ? target : player, defender = incoming ? player : target
  const guarding = type !== 'hit'
  attacker.hitAge = 10
  attacker.action = 'attack'
  attacker.attack = 'cut'
  defender.action = guarding ? 'guard' : 'idle'
  defender.attack = null
  defender.phase = 'none'
  defender.hitYaw = attacker.yaw
  camera.fov = first ? 70 : 54
  camera.position.set(1.05, 1.69, player.z + 2.09)
  camera.rotation.set(-.17, Math.atan2(1.05, 4.94), 0, 'YXZ')
  if (first) {
    camera.position.set(0, 1.61, player.z - .045)
    camera.lookAt(0, 1.33, 0)
  } else if (frame > 60) {
    camera.position.set(-.73, 1.33, 1.22)
    camera.lookAt(-.62, 0, .3)
  }
  camera.updateProjectionMatrix()
  views[0].root.visible = !first
  views[0].viewModel!.visible = first
  const dt = 1 / 120
  for (let i = -28; i <= frame; i++) {
    if (i === 0) {
      fx.event({
        type, attack: 'cut', source: attacker.id, target: defender.id,
        yaw: attacker.yaw, x: 0, z: defender.z + (incoming ? -.335 : .335), damage: 35,
      }, match)
    }
    attacker.phase = i < -7 ? 'windup' : i <= 12 ? 'active' : 'recover'
    attacker.phaseT = i < -7 ? (i + 28) / 21 : i <= 12 ? (i + 7) / 20 : Math.min(1, (i - 12) / 38)
    defender.hitAge = i < 0 ? 10 : i * dt
    defender.hitPower = guarding ? .2 : .72
    match.actors.forEach((actor, k) => {
      const v = views[k]
      v.update(actor, dt, (i + 28) * dt)
      const fp = k === 0 && first
      const start = fp ? v.viewBase! : v.bladeBase
      const end = fp ? v.viewTip! : v.bladeTip
      fx.blade(actor, start.getWorldPosition(base), end.getWorldPosition(tip), dt)
    })
    fx.update(dt, camera)
  }
  if (film) film.render(scene, camera, dt, null)
  else renderer.render(scene, camera)
  const batches = scene.children.filter(o => o.visible && o instanceof THREE.Mesh && o !== floor)
  document.body.dataset.batch = batches.map(m => m.name).join(',')
  document.body.dataset.draws = String(renderer.info.render.calls)
}

const frames: Record<string, () => void> = {
  '1': () => shot(-9, 'hit'),
  '2': () => shot(0, 'hit'),
  '3': () => shot(6, 'hit'),
  '4': () => shot(16, 'hit'),
  '5': () => shot(105, 'hit'),
  '6': () => shot(1, 'parry'),
  '7': () => shot(1, 'parry', { reduced: true }),
  '8': () => shot(5, 'block', { first: true }),
  '9': () => shot(6, 'hit', { first: true }),
  b: () => shot(16, 'hit', { blood: false }),
  f: () => shot(1, 'parry', { first: true }),
  g: () => shot(5, 'break', { previous: true }),
  h: () => shot(1, 'parry', { incoming: true, first: true }),
  j: () => shot(2, 'parry', { incoming: true }),
  k: () => shot(6, 'hit', { incoming: true, first: true }),
  '0': () => shot(-9, 'hit'),
}
document.addEventListener('keydown', event => frames[event.key]?.())
frames['1']()
