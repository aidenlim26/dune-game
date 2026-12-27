import {
  ACESFilmicToneMapping, MathUtils, MeshBasicMaterial, Scene, SkinnedMesh,
  SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three'
import { createWorld, groundHeight } from '../world/index.ts'
import { reflectBody } from '../world/pool.ts'
import { createWear } from '../wear/index.ts'
import { createImpacts } from '../impact/index.ts'
import { createSand } from '../sand/index.ts'
import { createFilm } from '../film/index.ts'
import { createBattlefield } from '../battlefield/index.ts'
import { createFighter } from '../fighters/index.ts'
import { wetSuit } from '../fighters/surface.ts'
import { destinations } from '../campaign.ts'
import type { FighterView } from '../fighters/index.ts'
import { createSiege } from './siege.ts'
import { rideHeight, RELOAD, wingPosition } from '../combat/basin.ts'
import { createConvoy } from './convoy.ts'
import { createStandard } from './standard.ts'
import { createGrounding } from './grounding.ts'
import type { Actor, Army, CombatEvent, Kind, Match } from '../shared.ts'
import { companion, hostile } from '../shared.ts'
import type { Director } from './director.ts'
import type { CameraRig } from './camera.ts'
import type { Inspection } from './inspection.ts'
import { PoseTrack } from './pose.ts'
import { FallSeeds } from './seed-pose.ts'
import { retireBuffers } from './retire.ts'
import { pixelRatio } from './resolution.ts'
import type { Preferences } from './preferences.ts'

interface Figure {
  wear: ReturnType<typeof createWear>
  view: FighterView
  skin: SkinnedMesh
  cloth: SkinnedMesh['material']
  motion: PoseTrack
  retired: number
  distant: boolean
}

const kinds: Kind[] = ['rider', 'guard', 'heavy', 'captain']
export function createStage(canvas: HTMLCanvasElement, rig: CameraRig, settings: Preferences) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false })
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1
  renderer.outputColorSpace = SRGBColorSpace
  const scene = new Scene()
  const world = createWorld(scene, renderer)
  // The landscape and postprocessing pass each manage their own context loss.
  const landscape = new Set(scene.children)
  scene.add(rig.camera)
  const film = createFilm(renderer)
  const impacts = createImpacts(scene)
  const sand = createSand(scene)
  const field = createBattlefield(scene, groundHeight)
  const contact = createGrounding(scene)
  const standard = createStandard(scene)
  const convoy = createConvoy(scene)
  const siege = createSiege(scene)
  const shadowOnly = new MeshBasicMaterial({ colorWrite: false, depthWrite: false })
  const actors = new Map<number, Figure>()
  const seeds = new FallSeeds()
  const portraits = new Map<Kind, FighterView>()
  const base = new Vector3(), tip = new Vector3(), head = new Vector3()
  let portraitTime = 0, battleTime = 0
  let width = 1, height = 1
  let visiblePortrait: Kind | null = null
  let destination: Army | undefined

  function setArmy(army: Army | undefined) {
    if (army === destination) return
    world.setArmy(army)
    film.setArmy(army)
    contact.setArmy(army)
    sand.setArmy(army)
    destination = army
    canvas.dataset.world = destinations[army ?? 'guard'].world
  }

  // Keep a single prebuilt wardrobe for each silhouette. Later waves reuse the
  // geometry and material, but every new soldier starts with a fresh skeleton.
  for (const kind of kinds) {
    const model = createFighter(kind, { portrait: true })
    model.root.visible = false
    scene.add(model.root)
    portraits.set(kind, model)
  }

  function resize(w: number, h: number) {
    width = Math.max(1, w)
    height = Math.max(1, h)
    const ratio = pixelRatio(settings.quality, width, height, window.devicePixelRatio, renderer.capabilities.maxTextureSize)
    renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    rig.camera.aspect = width / height
    rig.camera.updateProjectionMatrix()
    film.resize()
  }

  function configure() {
    const quality = settings.quality === 'ultra' ? 'high' : settings.quality
    world.setQuality(quality)
    film.setQuality(quality)
    film.setSharpness(settings.sharpness / 100)
    for (const a of actors.values()) a.wear.setVisible(settings.blood)
    sand.setQuality(quality)
    field.setQuality(quality)
    impacts.configure(settings.blood, settings.reducedFlash)
  }

  function reset() {
    for (const a of actors.values()) {
      a.wear.dispose()
      a.view.dispose()
    }
    actors.clear()
    if (visiblePortrait) portraits.get(visiblePortrait)!.root.visible = false
    visiblePortrait = null
    standard.hide()
    convoy.hide()
    siege.reset()
    world.setArmy(destination)
    field.setVisible(false)
    sand.reset()
    impacts.reset()
    contact.begin()
    contact.flush()
    battleTime = 0
  }

  function drawPortrait(dt: number, subject: Actor, kind: Kind, army = false, pose?: Inspection) {
    portraitTime += dt
    setArmy(kind === 'rider' ? undefined : kind)
    if (visiblePortrait && visiblePortrait !== kind) portraits.get(visiblePortrait)!.root.visible = false
    const hero = portraits.get(kind)!
    if (visiblePortrait !== kind) {
      const body = hero.root.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh
      wetSuit(body.material, destination === 'captain')
      if (kind === 'captain') reflectBody(body)
    }
    visiblePortrait = kind
    const yaw = Math.PI - (kind === 'rider' ? 0.47 : army && kind === 'heavy' ? .1 : 0.58) + (pose?.turn ?? 0)
    const actor: Actor = { ...subject, kind, yaw, moveYaw: yaw, x: 0, z: 5 }
    if (army) {
      actor.rank = 1
      actor.drill = 1
      actor.level = MathUtils.smoothstep(.5 + .5 * Math.cos(portraitTime * 1.7), .2, .8)
    }
    hero.root.visible = true
    const offset = 1 + Math.min(0, pose?.zoom ?? 0)
    hero.root.position.set(0, (kind === 'captain' ? -.15 : -.035) * offset, 5)
    hero.root.rotation.y = yaw
    hero.update(actor, dt, portraitTime, undefined, destination)
    const focus = rig.portrait(portraitTime, army, pose, hero.head.getWorldPosition(head))
    world.update(dt, rig.camera, rig.focus)
    film.render(scene, rig.camera, dt, focus)
  }

  function attach(a: Actor) {
    const view = createFighter(a.kind, {
      ally: companion(a) ? a.id % 2 ? -1 : 1 : undefined, rank: a.rank,
    })
    const skin = view.root.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh
    if (destination === 'captain') reflectBody(skin)
    scene.add(view.root)
    if (view.viewModel) rig.camera.add(view.viewModel)
    const hands = view.viewModel?.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh | undefined
    const wear = createWear(skin, hands)
    wetSuit(skin.material, destination === 'captain')
    wear.setVisible(settings.blood)
    const figure = { view, wear, skin, cloth: skin.material, motion: new PoseTrack(a), retired: 0, distant: false }
    actors.set(a.id, figure)
    return figure
  }

  function frameBegin(match: Match) {
    for (const a of match.actors) {
      actors.get(a.id)?.motion.capture(a)
    }
  }

  function drawBattle(match: Match, elapsed: number, real: number, alpha: number, outro: number, director?: Director) {
    seeds.beginFrame(match.wave, !!director, actors.size === 0)
    if (actors.size === 0) {
      const formation = match.player.rank === undefined ? undefined : match.actors.find(hostile)
      field.setArmy(formation && formation.kind !== 'rider' ? formation.kind : undefined)
    }
    battleTime += elapsed
    // The practice grounds stay empty so a duel always reads as one-on-one.
    if (match.harvest) world.setArmy('basin')
    field.setVisible(!match.harvest && !match.raid && (!destination || match.player.rank !== undefined))
    contact.begin()
    const cam = rig.camera
    const player = match.player
    const rider = (actors.get(player.id) ?? attach(player)).motion.sample(player, alpha)
    const focalDepth = director?.compose(cam, rig.focus, match, elapsed) ?? null
    if (!director) rig.update(real, match, outro, rider)

    for (const actor of match.actors) {
      const f = actors.get(actor.id) ?? attach(actor)
      const { view } = f
      const pose = actor === player ? rider : f.motion.sample(actor, alpha)
      const pov = !director && actor === player && rig.isFirst && player.hp > 0
      const origin = view.root
      origin.position.set(pose.x, 0, pose.z)
      origin.rotation.y = pose.yaw
      if (actor !== player && actor.rank !== undefined) {
        // Hysteresis prevents close fighters flipping between patterns as
        // the lens breathes. A tighter replay lens keeps more surface detail.
        const limit = (f.distant ? 6 : 7.25) * (56 / cam.fov)
        const far = origin.position.distanceToSquared(cam.position) > limit * limit
        if (far !== f.distant) {
          view.setDistant(far)
          f.distant = far
        }
      }
      f.skin.material = pov ? shadowOnly : f.cloth
      const h = match.harvest
      const mounted = h && actor.kind === 'rider' && (h.phase === 'ride' || match.time - h.landedAt < .59)
      if (view.viewModel) view.viewModel.visible = pov && !mounted
      if (mounted) {
        const lead = actor === player
        const u = h.phase === 'ride' ? 0 : (match.time - h.landedAt) / .59
        origin.position.y = lead ? rideHeight(match.time, h.landedAt) :
          wingPosition(rider, match.time, actor.id === 1 ? -1 : 1).height * (1 - MathUtils.smoothstep(u, 0, 1))
        const recoil = lead ? Math.max(0, 1 - (RELOAD - h.reload) / .32) ** 2 : 0
        view.ride(pose, elapsed, match.time, lead ? cam.rotation.x : 0, recoil, Math.sin(Math.PI * u))
        origin.updateMatrixWorld()
        continue
      }
      view.update(pose, elapsed, battleTime, seeds, destination)
      origin.updateMatrixWorld()
      if (pov) view.viewModel?.updateMatrixWorld()
      contact.add(view)
      const start = pov && view.viewBase ? view.viewBase : view.bladeBase
      const end = pov && view.viewTip ? view.viewTip : view.bladeTip
      impacts.blade(pose, base.setFromMatrixPosition(start.matrixWorld), tip.setFromMatrixPosition(end.matrixWorld), elapsed)
    }

    // Leave bodies where they landed while the next formation enters the pass.
    for (const [id, f] of actors) {
      if (match.actors.some(a => a.id === id)) continue
      f.retired += elapsed
      // A rider who withdrew under the sand has no fallen body to leave behind.
      if (f.retired > 8 || f.motion.from.action === 'burrow') {
        f.wear.dispose()
        f.view.dispose()
        actors.delete(id)
      } else {
        f.view.root.position.y = -0.86 * MathUtils.smoothstep(f.retired, 5.5, 8)
        f.view.root.updateMatrixWorld()
        contact.add(f.view)
      }
    }
    contact.flush()
    world.update(elapsed, cam, rig.focus)
    field.update(elapsed, cam, match.wave)
    standard.update(match, battleTime)
    convoy.update(match, elapsed, cam)
    siege.draw(match, cam, rig.isFirst && !director, outro, settings.reducedFlash)
    sand.update(elapsed, match, cam)
    impacts.update(elapsed, cam)
    film.render(scene, cam, real, focalDepth)
  }

  function event(e: CombatEvent, match: Match) {
    if (e.type === 'hit' || e.type === 'break') {
      for (const a of match.actors) {
        if (a.id === e.source || a.id === e.target) actors.get(a.id)?.wear.strike(e, a)
      }
    }
    impacts.event(e, match)
    sand.event(e, match)
    siege.event(e, match)
  }

  function release() {
    const hidden = [shadowOnly] as SkinnedMesh['material'][]
    for (const f of actors.values()) {
      f.wear.release()
      f.view.releasePatterns()
      hidden.push(f.cloth)
    }
    retireBuffers(scene.children.filter(child => !landscape.has(child)), hidden.flat())
  }
  canvas.addEventListener('webglcontextlost', release)

  function dispose() {
    canvas.removeEventListener('webglcontextlost', release)
    reset()
    for (const view of portraits.values()) view.dispose()
    shadowOnly.dispose()
    standard.dispose()
    convoy.dispose()
    siege.dispose()
    field.dispose()
    contact.dispose()
    sand.dispose()
    impacts.dispose()
    world.dispose()
    film.dispose()
    renderer.dispose()
  }

  canvas.dataset.world = destinations.guard.world
  configure()
  return {
    ready: world.ready, reset, dispose, drawPortrait, drawBattle, frameBegin, event, resize, configure, setArmy,
    heading: () => rig.camera.rotation.y,
    redraw() {
      // A resize or context restore invalidates the coastal mirror. Refresh
      // this image without advancing wind, water or any fighter's pose.
      world.update(0, rig.camera, rig.focus)
      film.render(scene, rig.camera, 0, null)
    },
    loop: (frame: (() => void) | null) => renderer.setAnimationLoop(frame),
    stats() {
      const { calls, triangles } = renderer.info.render
      const { geometries, textures } = renderer.info.memory
      return { calls, triangles, textures, geometries, figures: actors.size, w: canvas.width, h: canvas.height,
        location: destinations[destination ?? 'guard'].world }
    },
  }
}
