import { BufferGeometry, Group, Object3D } from 'three'
import type { Actor, Army, Kind, Rank } from '../shared'
import type { FallSeeds } from '../play/seed-pose'
import { arms } from './arms'
import { bladeEnd, bladeStart } from './weapon'
import { kneel } from './captive.ts'
import { Choreography, Pose } from './choreography'
import { drape, DrapeMotion } from './drape'
import { articulate } from './digits'
import { headgear } from './headgear'
import { Fall } from './fall'
import { animateBody, Locomotion } from './kinematics'
import { ViewMotion } from './view'
import { dress, Tailor } from './tailor'
import { costumeMaterial } from './surface'
import type { Rig } from './tailor'
import { dressBody } from './wardrobe'
import { dyeWing, type Wing } from './wing-kit'
import { markRank } from './insignia'
import { distantPattern } from './crowd'

function cut(kind: Kind) {
  const design = new Tailor()
  dressBody(design, kind)
  headgear(design, kind)
  arms(design, kind)
  drape(design, kind)
  return design.build()
}

function wardrobe(key: Kind | Wing, source?: BufferGeometry) {
  // Stage keeps a portrait warm. Copy its baked pattern instead of repeating
  // the seam bake, with independent GPU buffers for each disposal lifetime.
  const wing = typeof key === 'number'
  const { geometry, armIndices } = source
    ? { geometry: source.clone(), armIndices: [] }
    : cut(wing ? 'rider' : key)
  let hands: BufferGeometry | undefined
  if (key === 'rider') {
    hands = new BufferGeometry()
    for (const [name, data] of Object.entries(geometry.attributes)) hands.setAttribute(name, data)
    hands.setIndex(armIndices)
  }
  return { geometry, hands, material: costumeMaterial(), users: 0, distant: null as BufferGeometry | null }
}

const wardrobeCache = new Map<string | Wing, ReturnType<typeof wardrobe>>()

function locators(rig: Rig, kind: Kind) {
  const base = new Object3D(), tip = new Object3D()
  tip.name = 'Blade tip'
  base.name = 'Guard'
  base.position.set(...bladeStart)
  tip.position.set(...bladeEnd(kind))
  rig.joint.weapon.add(base, tip)
  return { base, tip }
}

/** The match owns root position and facing. Attach the optional view model to
 * the camera at the origin. Blade locators always reflect the current pose. */
export function createFighter(kind: Kind, options: { portrait?: boolean; ally?: Wing; rank?: Rank } = {}) {
  const ally = kind === 'rider' ? options.ally : undefined
  const rank = kind === 'rider' && !ally ? undefined : options.rank
  const base = ally ?? kind
  const key = rank === undefined ? base : base + '/' + rank
  const source = ally || rank !== undefined ? wardrobeCache.get(kind)?.geometry : undefined
  const assets = wardrobeCache.get(key) ?? wardrobe(base, source)
  assets.users++
  wardrobeCache.set(key, assets)
  const root = new Group()
  root.name = kind
  const body = dress(assets.geometry, assets.material)
  if (ally && assets.users === 1) dyeWing(body, ally)
  if (rank !== undefined && assets.users === 1) markRank(body, kind, rank)
  root.add(body.mesh)
  const blade = locators(body, kind)
  const hands = assets.hands ? dress(assets.hands, assets.material) : undefined
  const view = hands ? locators(hands, kind) : undefined
  let viewModel: Group | undefined
  if (hands) {
    viewModel = new Group()
    viewModel.name = 'First-person arms'
    viewModel.visible = false
    hands.mesh.castShadow = false
    hands.mesh.receiveShadow = false
    hands.mesh.scale.setScalar(0.91)
    viewModel.add(hands.mesh)
  }
  const motion = new Choreography(kind, options.portrait)
  const viewMotion = hands ? new ViewMotion() : undefined
  const gait = new Locomotion()
  const fabric = kind === 'rider' || kind === 'heavy' ? new DrapeMotion(kind) : null
  // Offset the gusts and blinks only. Combat timing stays on the actor clock.
  const offset = (ally ?? 0) * 0.31
  let mounted: Pose | undefined
  let disposed = false
  let animated = false
  let fall: Fall | undefined

  function update(actor: Actor, dt: number, time: number, seeds?: FallSeeds, climate?: Army) {
    if (mounted) body.joint.weapon.scale.setScalar(1)
    fabric?.setWeather(climate, actor.yaw)
    if (actor.action === 'dead' && !animated) animated = seeds?.restore(actor, body) ?? false
    if (actor.action === 'dead' && animated) {
      const first = !fall
      if (first) seeds?.capture(actor, body)
      body.joint.eyes.scale.y = 0.008
      fall ??= new Fall(body, actor)
      fall.update(actor.elapsed)
      if (first || actor.elapsed < 2) fabric?.update(body, time + offset, dt, 0, 0, 0, 1)
      return
    }
    gait.advance(actor, dt)
    const pose = motion.update(actor, dt, time, gait.gait, gait.move, gait.run)
    animateBody(body, pose, gait, actor)
    articulate(body, pose, time, gait.run)
    if (kind === 'rider') {
      const cycle = (time + 1.275 + offset) % 11.94
      const since = Math.min(Math.abs(cycle - 3.41), Math.abs(cycle - 6.315), Math.abs(cycle - 11.03))
      const blink = Math.min(1, since / 0.086)
      const squint = 1 - 0.76 * Math.max(0, 1 - actor.hitAge / 0.125)
      body.joint.eyes.scale.y = 0.008 + 0.992 * blink * blink * (3 - 2 * blink) * squint
    }
    animated = true
    if (actor.action === 'dead') {
      seeds?.capture(actor, body)
      fall = new Fall(body, actor)
      fall.update(actor.elapsed)
    } else fall = undefined
    fabric?.update(body, time + offset, dt, gait.speed, gait.lateral * gait.speed, gait.turn, pose.tuck)
    if (hands) {
      viewMotion!.update(hands, pose, gait.twist, actor, dt, time)
      articulate(hands, pose, time, gait.run)
    }
  }

  // The worm carries the rider. Use the existing two-bone IK with planted
  // feet, compensating through the hips rather than walking at vehicle speed.
  function ride(actor: Actor, dt: number, time: number, aim: number, recoil: number, landing: number, walking = false, reins = false) {
    const p = mounted ??= new Pose()
    const spring = Math.sin(time * 3.5 + offset)
    const rest = walking ? actor : { ...actor, vx: 0, vz: 0 }
    gait.advance(rest, dt)
    p.hips.y = walking ? .9 : .83 - .037 * spring - landing * .19
    p.torso.set(9 + spring * 2 + landing * 24 - 7 * recoil, 17, -actor.vx * .58)
    p.flinch.x = -aim * 38 + landing * 23
    p.knife.set(.246, 1.234 + .31 * aim - landing * .3, -.32 + recoil * .1)
    p.check.set(.105, 1.318 + .44 * aim - landing * .3, -.541 + recoil * .12)
    if (reins) {
      p.knife.set(.32, .81 + .08 * spring, -.39)
      p.check.set(-.32, .81 + .08 * spring, -.39)
      p.torso.y = 0
    }
    animateBody(body, p, gait, rest)
    body.joint.weapon.scale.setScalar(.001)
    articulate(body, p, time, gait.run)
    fabric?.update(body, time + offset, dt, walking ? gait.speed : 8, actor.vx, 0, 0)
    animated = true
  }

  function setDistant(value: boolean) {
    if (value && !assets.distant) assets.distant = distantPattern(assets.geometry)
    body.mesh.geometry = value && assets.distant ? assets.distant : assets.geometry
  }

  function releasePatterns() {
    assets.distant?.dispose()
    assets.geometry.dispose()
    assets.hands?.dispose()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    root.removeFromParent()
    viewModel?.removeFromParent()
    body.mesh.skeleton.dispose()
    hands?.mesh.skeleton.dispose()
    if (--assets.users === 0) {
      wardrobeCache.delete(key)
      releasePatterns()
      assets.material.map?.dispose()
      assets.material.normalMap?.dispose()
      assets.material.dispose()
    }
  }

  return {
    root, head: body.joint.head, chest: body.joint.chest, viewModel, bladeBase: blade.base, bladeTip: blade.tip, viewBase: view?.base, viewTip: view?.tip,
    update, ride, setDistant, releasePatterns, dispose,
    kneel(dt: number, time: number) {
      kneel(body, time + offset * 4)
      fabric?.update(body, time + offset, dt, 0, 0, 0, .65)
    },
  }
}

export type FighterView = ReturnType<typeof createFighter>
