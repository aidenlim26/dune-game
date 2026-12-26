import assert from 'node:assert/strict'
import test from 'node:test'
import { DataTexture, Material, MeshBasicMaterial, ShaderLib, Vector3, type SkinnedMesh, type WebGLRenderer } from 'three'
import { resolve, separate } from '../src/combat/contact.ts'
import { Fighter } from '../src/combat/fighter.ts'
import { createFighter } from '../src/fighters/index.ts'
import { STEP, type CombatEvent, type Kind } from '../src/shared.ts'
import { createWear } from '../src/wear/index.ts'
import { belt, chest, helmet, size } from '../src/wear/surface.ts'

const contact: CombatEvent = Object.freeze({
  type: 'hit', source: 0, target: 1, x: 0, z: .335, yaw: 0, attack: 'cut', damage: 35,
})

function fixture(kind: Kind = 'guard', id = 1) {
  const actor = new Fighter(id, kind, 0, id ? 0 : 1.31, id ? Math.PI : 0, 'veteran', () => {})
  const model = createFighter(kind)
  model.update(actor, 1 / 120, 0)
  const body = model.root.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh
  const hands = model.viewModel?.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh | undefined
  const source = body.material
  const wear = createWear(body, hands)
  const material = body.material
  assert.ok(material instanceof Material)
  const shader = { ...ShaderLib.standard, uniforms: {} } as Parameters<Material['onBeforeCompile']>[0]
  material.onBeforeCompile(shader, {} as WebGLRenderer)
  const map = () => shader.uniforms.wearMap.value as DataTexture | null
  function pixels() {
    const texture = map()
    assert.ok(texture instanceof DataTexture)
    return texture.image.data as Uint8Array
  }
  function dispose() { wear.dispose(); model.dispose() }
  return { actor, model, body, hands, source, material, wear, shader, map, pixels, dispose }
}

function count(bytes: Uint8Array, channel: number) {
  let total = 0
  for (let i = channel; i < bytes.length; i += 4) if (bytes[i]) total++
  return total
}

test('only confirmed contacts mark either participant and kicks leave just a dry scuff', t => {
  const a = fixture('rider', 0), b = fixture()
  t.after(a.dispose)
  t.after(b.dispose)
  for (const rig of [a, b]) {
    for (const type of ['windup', 'swing', 'block', 'parry', 'death'] as const) {
      rig.wear.strike({ ...contact, type }, rig.actor)
    }
    rig.wear.strike({ ...contact, source: 7, target: 8 }, rig.actor)
    assert.equal(rig.map(), null)
    rig.wear.strike({ ...contact, attack: 'kick', type: 'break' }, rig.actor)
  }
  assert.equal(a.map(), null)
  assert.equal(count(b.pixels(), 2), 0)
  assert.equal(count(b.pixels(), 0), 0)
  assert.ok(count(b.pixels(), 3) > 0)
})

test('separate rigs keep the original costume, shared geometry and independent accumulated marks', t => {
  const a = fixture(), b = fixture('guard', 2)
  t.after(a.dispose)
  t.after(b.dispose)
  assert.equal(a.source, b.source)
  assert.equal(a.body.geometry, b.body.geometry)
  assert.notEqual(a.material, b.material)
  assert.equal(a.material.customProgramCacheKey(), b.material.customProgramCacheKey())
  assert.match(a.shader.vertexShader, /attribute vec4 finish/)
  assert.match(a.shader.fragmentShader, /textureGrad\(wearMap/)
  const originalPositions = a.body.geometry.getAttribute('position').array.slice()
  a.wear.strike(contact, a.actor)
  const bytes = a.pixels()
  const initial = count(bytes, 2)
  assert.ok(initial > 0)
  assert.equal(count(bytes.subarray(bytes.length / 2, 3 * bytes.length / 4), 2), 0)
  a.wear.strike({ ...contact, type: 'break', attack: 'overhead' }, a.actor)
  assert.ok(count(bytes, 2) > initial)
  assert.equal(b.map(), null)
  const snapshot = bytes.slice()
  a.actor.action = 'dead'
  for (let i = 0; i < 180; i++) {
    a.actor.elapsed = i / 120
    a.model.update(a.actor, 1 / 120, i / 120)
  }
  assert.deepEqual(a.pixels(), snapshot)
  assert.deepEqual(a.body.geometry.getAttribute('position').array, originalPositions)
})

test('turning off blood clears existing stains on both sides and never replays a hidden strike', t => {
  for (const rig of [fixture('rider', 0), fixture()]) {
    t.after(rig.dispose)
    rig.wear.strike(contact, rig.actor)
    const pixels = rig.pixels()
    const scuffs = count(pixels, 0)
    assert.ok(scuffs > 0 && count(pixels, 2) > 0)
    rig.wear.setVisible(false)
    assert.equal(count(pixels, 0), scuffs)
    assert.equal(count(pixels, 2), 0)
    rig.wear.strike({ ...contact, attack: 'thrust' }, rig.actor)
    rig.wear.setVisible(true)
    assert.equal(count(pixels, 2), 0)
    rig.wear.strike({ ...contact, attack: 'heavy' }, rig.actor)
    assert.ok(count(pixels, 2) > 0)
    assert.equal(rig.pixels(), pixels)
  }
})

test('the camera and world share one edge, even while stage holds the shadow material', t => {
  const rig = fixture('rider', 0)
  t.after(rig.dispose)
  const shadow = new MeshBasicMaterial()
  t.after(() => shadow.dispose())
  assert.equal(rig.hands?.material, rig.material)
  rig.body.material = shadow
  rig.wear.strike(contact, rig.actor)
  const pixels = rig.pixels()
  assert.equal(count(pixels.subarray(0, pixels.length / 2), 2), 0)
  assert.ok(count(pixels.subarray(pixels.length / 2, 3 * pixels.length / 4), 2) > 0)
  let disposed = 0
  rig.material.addEventListener('dispose', () => ++disposed)
  rig.map()!.addEventListener('dispose', () => ++disposed)
  shadow.addEventListener('dispose', () => ++disposed)
  rig.wear.dispose()
  rig.wear.dispose()
  assert.equal(disposed, 2)
  assert.equal(rig.body.material, shadow)
  assert.equal(rig.hands?.material, rig.source)
})

test('a blood preference change has no effect on the dry chips left by the same contacts', t => {
  const wet = fixture(), dry = fixture()
  t.after(wet.dispose)
  t.after(dry.dispose)
  dry.wear.setVisible(false)
  for (const rig of [wet, dry]) {
    rig.wear.strike({ ...contact, attack: 'overhead' }, rig.actor)
    rig.wear.strike({ ...contact, attack: 'thrust', source: 1, target: 0, z: 1.1 }, rig.actor)
    rig.wear.setVisible(false)
  }
  const expected = dry.pixels()
  assert.ok(wet.pixels().every((value, i) => value === expected[i]), 'dry marks differ')
})

test('world height selects the belt, lower plate, collar or helmet, including out-of-range contacts', t => {
  function sample(y?: number) {
    const rig = fixture()
    t.after(rig.dispose)
    rig.wear.strike({ ...contact, y }, rig.actor)
    const pixels = rig.pixels()
    const { width } = rig.map()!.image
    let sum = 0, area = 0
    for (let i = 0; i < pixels.length / 2; i += 4) {
      sum += Math.floor(i / (width * 4)) * pixels[i]
      area += pixels[i]
    }
    const upper = count(pixels.subarray(3 * pixels.length / 4), 0)
    assert.equal(count(pixels.subarray(pixels.length / 2, 3 * pixels.length / 4), 0), 0)
    return { row: area && sum / area, upper }
  }
  const low = sample(0), middle = sample(1.24), high = sample(1.51), above = sample(2.4)
  assert.deepEqual(sample(), middle, 'a heightless cut uses its previous 1.24 m fallback')
  assert.ok(low.row >= belt.bottom && low.row < belt.top)
  assert.ok(middle.row >= chest.bottom && middle.row < high.row - 50)
  assert.ok(high.row > 196 && high.row < chest.top)
  assert.equal(low.upper, 0)
  assert.equal(above.row, 0, 'the helmet must not duplicate a cut onto the plate')
  assert.ok(above.upper > 0)
})

test('real contacts stay on the incoming side of each posed joint, including across the back seam', t => {
  for (const [attack, yaw, jointName, part] of [
    ['cut', 0, 'chest', chest], ['cut', Math.PI / 2, 'chest', chest],
    ['cut', -Math.PI / 2, 'chest', chest], ['backcut', Math.PI, 'chest', chest],
    ['sweep', 0, 'hips', belt], ['reverse', 0, 'chest', chest],
    ['collar', 0, 'chest', chest], ['overhead', 0, 'head', helmet],
  ] as const) {
    const rig = fixture()
    t.after(rig.dispose)
    const attacker = new Fighter(0, 'rider', 1.35 * Math.sin(yaw), 1.35 * Math.cos(yaw), yaw, 'veteran', () => {})
    const fighters = [attacker, rig.actor]
    const hits: CombatEvent[] = []
    attacker.strike(attack)
    for (let i = 0; i < 120 && !hits.length; i++) {
      for (const a of fighters) a.begin(STEP, false, true)
      for (const a of fighters) a.integrate(STEP)
      separate(fighters)
      for (const a of fighters) a.measure(STEP)
      rig.model.update(rig.actor, STEP, i * STEP)
      resolve(fighters, e => { if (e.type === 'hit') hits.push(e) })
    }
    const event = hits[0]
    assert.ok(event?.y !== undefined, 'the blade should report a world-space contact')
    rig.model.root.position.set(rig.actor.x, 0, rig.actor.z)
    rig.model.root.rotation.y = rig.actor.yaw
    const joint = rig.body.skeleton.getBoneByName(jointName)!
    const point = joint.worldToLocal(new Vector3(event.x, event.y, event.z))
    rig.wear.strike(event, rig.actor)

    // The central gouge should pass within a centimetre of the measured point.
    const width = rig.map()!.image.width, pixels = rig.pixels()
    const period = part === helmet ? helmet.width : width
    const u = Math.round(width / 2 + period * Math.atan2(point.x * part.aspect, -point.z) / (2 * Math.PI))
    const v = Math.round(part.base + part.scale * point.y)
    let deepest = 0
    for (let y = v - 4; y <= v + 4; y++) for (let x = u - 4; x <= u + 4; x++) {
      deepest = Math.max(deepest, pixels[4 * (y * width + (x + width) % width)])
    }
    assert.ok(deepest > 150, `${attack} missed the ${jointName} mark at yaw ${yaw}`)
  }
})

test('sweep, reverse and collar leave different cuts on the gear and blade they actually reach', t => {
  function measure(attack: 'sweep' | 'reverse' | 'collar', y: number) {
    const rig = fixture(), rider = fixture('rider', 0)
    t.after(rig.dispose)
    t.after(rider.dispose)
    const event = { ...contact, attack, y }
    rig.wear.strike(event, rig.actor)
    rider.wear.strike(event, rider.actor)
    const mask = rig.pixels(), bladeMask = rider.pixels()
    const stride = size * 4
    const waist = count(mask.subarray(0, chest.bottom * stride), 0)
    const plate = count(mask.subarray(chest.bottom * stride, 256 * stride), 0)
    assert.ok(count(bladeMask.subarray(256 * stride, 384 * stride), 0) > 0)
    assert.equal(count(mask.subarray(256 * stride, 384 * stride), 0), 0)
    let weighted = 0, total = 0, left = size, right = 0
    for (let i = 0; i < 256 * stride; i += 4) {
      if (mask[i] <= 155) continue
      const x = i / 4 % size
      left = Math.min(x, left)
      right = Math.max(x, right)
      weighted += Math.floor(i / stride) * mask[i]
      total += mask[i]
    }
    assert.ok(total > 0)
    return { waist, plate, row: weighted / total, width: right - left, bladeMask }
  }
  const sweep = measure('sweep', .95), reverse = measure('reverse', 1.25), collar = measure('collar', 1.51)
  assert.ok(sweep.waist && !sweep.plate)
  assert.ok(!reverse.waist && reverse.plate && !collar.waist && collar.plate)
  assert.ok(collar.row > 196 && collar.row > reverse.row + 55)
  assert.ok(sweep.width > collar.width && collar.width > reverse.width)
  assert.ok(sweep.bladeMask.some((v, i) => v !== reverse.bladeMask[i]))
})

test('a helmet scrape wraps at the back, misses both shoulder strips and survives a release', t => {
  for (const kind of ['guard', 'captain', 'heavy'] as const) {
    const rig = fixture(kind)
    t.after(rig.dispose)
    rig.model.root.rotation.y = rig.actor.yaw
    const head = rig.body.skeleton.getBoneByName('head')!
    head.rotation.y += .46
    const hit = head.localToWorld(new Vector3(0, .012, .14))
    rig.wear.strike({ ...contact, x: hit.x, y: hit.y, z: hit.z, attack: 'collar' }, rig.actor)
    const pixels = rig.pixels()
    assert.equal(count(pixels, 2), 0, 'helmet marks are dry')
    assert.equal(count(pixels.subarray(0, size * 4 * 384), 0), 0)
    const mid = size / 2, half = helmet.width / 2
    let left = 0, right = 0, spill = 0
    for (let y = 384; y < size; y++) for (let x = 0; x < size; x++) {
      const value = pixels[(y * size + x) * 4]
      if (x < mid - half - 4 || x >= mid + half + 4) spill += value
      else if (x < mid) left += value
      else right += value
    }
    assert.equal(spill, 0)
    assert.ok(left && right, 'both sides of the helmet seam must be marked')
    const snapshot = pixels.slice()
    let released = false
    rig.map()!.addEventListener('dispose', () => { released = true })
    rig.wear.release()
    assert.ok(released)
    head.rotation.y -= .75
    rig.model.update(rig.actor, STEP, .4)
    assert.deepEqual(rig.pixels(), snapshot)
    rig.wear.strike({ ...contact, attack: 'reverse', y: 1.22 }, rig.actor)
    assert.ok(count(pixels, 2) > 0)
  }
})

test('the enclosed rider helmet takes a dry nick and the blood toggle keeps that nick', t => {
  const rig = fixture('rider', 0)
  t.after(rig.dispose)
  for (const [attack, y] of [['collar', 1.76], ['sweep', .95], ['reverse', 1.19]] as const) {
    rig.wear.strike({ ...contact, target: 0, source: 1, attack, y, z: rig.actor.z - .21 }, rig.actor)
    const pixels = rig.pixels()
    assert.equal(count(pixels, 2) > 0, attack !== 'collar')
    const dry = count(pixels, 0)
    rig.wear.setVisible(false)
    rig.wear.setVisible(true)
    assert.equal(count(pixels, 2), 0)
    assert.equal(count(pixels, 0), dry)
    assert.ok(count(pixels.subarray(384 * size * 4), 0) > 0, 'helmet mark was lost')
  }
})

test('a high lateral contact nicks the near shoulder and collar without crossing onto the helmet', t => {
  const rig = fixture()
  t.after(rig.dispose)
  rig.model.root.rotation.y = rig.actor.yaw
  const joint = rig.body.skeleton.getBoneByName('chest')!
  const hit = joint.localToWorld(new Vector3(-.229, .515, .03))
  rig.wear.strike({ ...contact, attack: 'collar', type: 'break', x: hit.x, y: hit.y, z: hit.z }, rig.actor)
  const mask = rig.pixels()
  assert.ok(count(mask.subarray(196 * size * 4, 256 * size * 4), 0) > 0)
  let nicks = 0
  for (let y = 384; y < size; y++) {
    const row = mask.subarray(4 * size * y, 4 * size * (y + 1))
    nicks += count(row.subarray(0, 4 * 120), 0)
    assert.equal(count(row.subarray(4 * 120), 0), 0)
    assert.equal(count(row, 2), 0)
  }
  assert.ok(nicks > 0)
})
