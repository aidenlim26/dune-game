// Fixed-step local capture fixture. E dives, Q rolls, W walks, Shift+W sprints.
// Step with Right (1 tick), Space (0.1 s) or Down (1 s). R restarts the match.
// 1–5 switch between chase, eyes, three-quarter, footprints and wide views.
// ?rush starts Breakthrough with two wing riders. E dives on the first tick.
import * as THREE from 'three'
import { createMatch } from '../../src/combat/index.ts'
import { createFighter } from '../../src/fighters/index.ts'
import { createFilm } from '../../src/film/index.ts'
import { CameraRig } from '../../src/play/camera.ts'
import { createGrounding } from '../../src/play/grounding.ts'
import { defaultSettings, type Preferences } from '../../src/play/preferences.ts'
import { createSand } from '../../src/sand/index.ts'
import { companion, STEP } from '../../src/shared.ts'
import type { Input } from '../../src/shared.ts'
import { createWorld } from '../../src/world/index.ts'

const query = new URLSearchParams(location.search)
const mode = query.has('rush') ? 'rush' : 'battle'
const quality = query.has('low') ? 'low' : query.has('medium') ? 'medium' : 'high'
const settings: Preferences = { ...defaultSettings, quality }
const rig = new CameraRig(settings)
const { camera } = rig
const scene = new THREE.Scene()
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.setSize(innerWidth, innerHeight)
camera.aspect = innerWidth / innerHeight
camera.updateProjectionMatrix()
scene.add(camera)
document.body.appendChild(renderer.domElement)

const world = createWorld(scene, renderer)
const film = createFilm(renderer)
const sand = createSand(scene)
const contact = createGrounding(scene)
const shadowOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
for (const system of [world, film, sand]) system.setQuality(quality)
const models = new Map<number, ReturnType<typeof createFighter>>()
let rider: { skin: THREE.SkinnedMesh, cloth: THREE.SkinnedMesh['material'] }
const input: Input = {
  forward: 0, right: 0, yaw: 0, sprint: false, evade: false, burrow: false,
  guard: false, cut: false, holdCut: false, thrust: false, kick: false, overhead: false,
}
let match = createMatch(mode, 'veteran')
let view = 1

function pose(dt: number) {
  contact.begin()
  for (const [id, model] of models) {
    if (!match.actors.some(a => a.id === id)) {
      model.dispose()
      models.delete(id)
    }
  }
  for (const a of match.actors) {
    let model = models.get(a.id)
    if (!model) {
      model = createFighter(a.kind, companion(a) ? { ally: a.id === 1 ? -1 : 1 } : {})
      scene.add(model.root)
      if (model.viewModel) {
        camera.add(model.viewModel)
        const skin = model.root.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh
        rider = { skin, cloth: skin.material }
      }
      models.set(a.id, model)
    }
    model.root.position.set(a.x, 0, a.z)
    model.root.rotation.y = a.yaw
    if (model.viewModel) {
      // Keep the world-space skeleton available for both shadows and contact.
      const pov = view === 2 && a.hp > 0
      rider.skin.material = pov ? shadowOnly : rider.cloth
      model.viewModel.visible = pov
    }
    model.update(a, dt, match.time)
    model.root.updateMatrixWorld()
    contact.add(model)
  }
  contact.flush()
  rig.update(dt, match)
  const { x, z } = match.player
  if (view > 2) {
    if (view === 3) camera.position.set(x + 3.6, 1.2, z + 3.6)
    if (view === 4) camera.position.set(x - 0.69, 1.73, z + 1.87)
    if (view === 5) camera.position.set(x, 2.31, z + 5.31)
    camera.lookAt(view === 4 ? x - 1.07 : x, view === 4 ? 0 : 1, z + (view === 4 ? 0.59 : -0.46))
    camera.updateMatrixWorld()
  }
  sand.update(dt, match, camera)
  world.update(dt, camera, rig.focus)
}

function advance(count: number, keys: Partial<Input> = {}) {
  const state = { ...input, ...keys }
  for (let i = 0; i < count; ++i) {
    match.step(STEP, state)
    state.burrow = state.evade = false
    for (const event of match.events) {
      rig.onEvent(event, match.player.id)
      sand.event(event, match)
    }
    pose(STEP)
  }
}

function draw() {
  film.render(scene, camera, 0, null)
  const layers = ['Sand impressions', 'Sand plumes', 'Ejected grains'].map(name => {
    const mesh = scene.getObjectByName(name) as THREE.Mesh<THREE.InstancedBufferGeometry>
    return mesh.geometry.instanceCount
  })
  const { player, wave, time, kills, waveTime } = match
  document.body.dataset.state = JSON.stringify({ mode, time, wave, waveTime, kills, view, layers,
    action: player.action, attack: player.attack, programs: renderer.info.programs?.length, calls: renderer.info.render.calls })
}

function handleKey(e: KeyboardEvent) {
  if (e.code === 'KeyR') {
    sand.reset()
    for (const model of models.values()) model.dispose()
    models.clear()
    match = createMatch(mode, 'veteran')
    rig.reset()
    pose(0)
  } else if (/^[1-5]$/.test(e.key)) {
    view = Number(e.key)
    settings.view = view === 2 ? 'eyes' : defaultSettings.view
    pose(0)
  } else if (e.code === 'KeyE') advance(36, { burrow: true })
  else if (e.code === 'KeyQ') advance(30, { evade: true, forward: 1 })
  else if (e.code === 'KeyW') advance(108, { forward: 1, yaw: -1.1, sprint: e.shiftKey })
  else if (e.code === 'Space') advance(12)
  else if (e.code === 'ArrowRight') advance(1)
  else if (e.code === 'ArrowDown') advance(120)
  else return
  draw()
}

await world.ready
rig.reset()
pose(0)
draw()
window.addEventListener('keydown', handleKey)
