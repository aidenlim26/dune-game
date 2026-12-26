// Local studio. Use the game clock step, weapons, contacts and cameras with
// synthetic fighters. Pause on a named tick so Chrome can inspect that frame.
import * as THREE from 'three'
import { resolve, separate } from '../../src/combat/contact.ts'
import { Fighter } from '../../src/combat/fighter.ts'
import { MOVES } from '../../src/combat/moves.ts'
import { createFighter } from '../../src/fighters/index.ts'
import { createFilm } from '../../src/film/index.ts'
import { createImpacts } from '../../src/impact/index.ts'
import { CameraRig } from '../../src/play/camera.ts'
import { Director } from '../../src/play/director.ts'
import { defaultSettings } from '../../src/play/preferences.ts'
import { STEP, type Attack, type CombatEvent, type Match } from '../../src/shared.ts'

const scene = new THREE.Scene()
const settings = { ...defaultSettings, shake: 0 }
const rig = new CameraRig(settings)
const camera = rig.camera
camera.aspect = innerWidth / innerHeight
camera.updateProjectionMatrix()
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
const views = [createFighter('rider'), createFighter('guard')]
scene.add(...views.map(v => v.root))
camera.add(views[0].viewModel!)
const fx = createImpacts(scene)
const base = new THREE.Vector3(), tip = new THREE.Vector3()

interface Shot {
  attack?: Attack
  type?: 'hit' | 'parry' | 'break' | 'block'
  view?: 'first' | 'chase' | 'replay'
  after?: number
  reduced?: boolean
  blood?: boolean
  incoming?: boolean
  previous?: boolean
}

function shot(options: Shot) {
  const { attack = 'cut', type = 'hit', view = 'chase', after = 0, reduced = false,
    blood = true, incoming, previous } = options
  const first = view === 'first'
  const events: CombatEvent[] = []
  const emit = (e: CombatEvent) => { events.push(e) }
  const gap = MOVES[attack].reach + MOVES[attack].lunge
  const player = new Fighter(0, 'rider', 0, gap, 0, 'veteran', emit)
  const target = new Fighter(1, 'guard', 0, 0, Math.PI, 'veteran', emit)
  const actors = [player, target]
  const match: Match = { player, actors, events, time: 0, wave: 1, waves: 1,
    waveTime: 0, kills: 0, status: 'playing', step() {} }
  const attacker = incoming ? target : player, defender = incoming ? player : target
  const director = view === 'replay' ? new Director(attacker.id, defender.id, 0) : null
  settings.view = first ? 'eyes' : 'chase'
  rig.reset()
  rig.toggleLock(match)
  fx.reset()
  fx.configure(blood, reduced)
  if (previous) {
    fx.event({ type: 'hit', attack: 'cut', source: 0, target: 1, yaw: 0, x: .8, z: .54 }, match)
    fx.update(1.6, camera)
  }
  views[0].root.visible = !first
  views[0].viewModel!.visible = first
  let contact: CombatEvent | undefined, tick = 0
  let focus: number | null = null
  let elapsed = 0
  for (let i = -36; i < 260; i++) {
    events.length = 0
    match.time += STEP
    elapsed += STEP
    for (const actor of actors) actor.begin(STEP, false, true)
    if (i === 0) {
      attacker.strike(attack)
      if (type === 'block' || type === 'break') defender.guard(true, false)
      if (type === 'break') defender.spend(97)
    }
    if (i >= 0 && type === 'parry' && attacker.releaseIn < .08) defender.guard(true)
    for (const actor of actors) actor.integrate(STEP)
    separate(actors)
    for (const actor of actors) actor.measure(STEP)
    resolve(actors, emit)
    for (const e of events) {
      if (e.target === defender.id && !contact) {
        contact = e
        tick = i
      }
      fx.event(e, match)
      rig.onEvent(e, player.id)
    }
    // Sample every tick on slow replay. In play, render at 60 Hz and include
    // the exact impact frame even if hit-stop interrupts a pair of ticks.
    const stop = after < 0 ? i === -1 : contact && i === tick + after
    if (!director && elapsed < STEP * 2 && !stop && !(contact && i === tick)) continue
    if (director) focus = director.compose(camera, rig.focus, match, elapsed)
    else rig.update(elapsed, match)
    actors.forEach((actor, k) => {
      const v = views[k]
      v.root.position.set(actor.x, 0, actor.z)
      v.root.rotation.y = actor.yaw
      v.update(actor, elapsed, match.time)
      const fp = k === 0 && first
      const start = fp ? v.viewBase! : v.bladeBase
      const end = fp ? v.viewTip! : v.bladeTip
      fx.blade(actor, start.getWorldPosition(base), end.getWorldPosition(tip), elapsed)
    })
    fx.update(elapsed, camera)
    elapsed = 0
    if (stop) break
  }
  if (after >= 0 && (!contact || contact.type !== type || contact.y === undefined)) {
    throw new Error(`Expected ${attack} ${type}, got ${JSON.stringify(contact)}`)
  }
  const batches = scene.children.filter(o => o.visible && o instanceof THREE.Mesh && o !== floor)
  function draw() {
    if (film) film.render(scene, camera, STEP, focus)
    else renderer.render(scene, camera)
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }
  }
  for (const batch of batches) batch.visible = false
  const baseline = draw()
  for (const batch of batches) batch.visible = true
  const full = draw()
  document.body.dataset.result = JSON.stringify({
    view, attack, contact, after, batch: batches.map(m => m.name).join(','),
    draws: full.calls - baseline.calls, triangles: full.triangles - baseline.triangles,
  })
}

document.addEventListener('impact-shot', event => shot((event as CustomEvent<Shot>).detail))
