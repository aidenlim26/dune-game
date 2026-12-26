import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createBattlefield } from '../src/battlefield/index.ts'
import { arrangeArmy, maximum, moveFile } from '../src/battlefield/army.ts'
import { boot, joint } from '../src/battlefield/figure.ts'
import { arrangeFronts, closeDistance, movePair, type Warrior } from '../src/battlefield/motion.ts'
import { Poses } from '../src/battlefield/pose.ts'
import { canStage, groundHeight, SUN_DIR } from '../src/world/index.ts'

function fixture() {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.05, 480)
  camera.position.set(0, 1.63, 0)
  let samples = 0
  const field = createBattlefield(scene, (x, z) => {
    samples++
    return groundHeight(x, z)
  })
  function mesh(name: string) {
    const object = scene.getObjectByName(name)
    assert.ok(object instanceof THREE.Mesh)
    assert.ok(object.geometry instanceof THREE.InstancedBufferGeometry)
    return object as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  }
  const figures = mesh('The flanking companies')
  const dust = mesh('Dust at the skirmish lines')
  const poses = figures.material.uniforms.poses.value as THREE.DataTexture
  const root = figures.parent!
  return { scene, camera, field, figures, dust, poses, root, samples: () => samples }
}

test('the menu hides and freezes the whole battlefield, including dust', () => {
  const { field, camera, root, samples, poses } = fixture()
  assert.equal(root.visible, false)
  field.update(10, camera, 0)
  assert.equal(samples(), 0)
  field.update(0.5, camera, 1)
  assert.equal(root.visible, true)
  const before = samples()
  const pose = poses.image.data!.slice()
  field.setVisible(false)
  field.update(10, camera, 4)
  assert.equal(root.visible, false)
  assert.equal(samples(), before)
  field.setVisible(true)
  assert.equal(root.visible, true)
  field.update(0, camera, 2)
  assert.deepEqual(poses.image.data, pose, 'changing wave during hit-stop must not jump the animation')
  field.update(0, camera, 0)
  field.setVisible(true)
  assert.equal(root.visible, false)
  field.dispose()
})

test('quality scales whole engagements and camera culling keeps all four approaches active', () => {
  const { field, camera, figures, dust } = fixture()
  assert.equal(figures.material.depthTest, true)
  assert.equal(figures.material.fog, true)
  assert.equal(dust.material.depthWrite, false)
  const counts: number[] = []
  for (const quality of ['low', 'medium', 'high'] as const) {
    field.setQuality(quality)
    for (let i = 0; i < 4; i++) {
      camera.rotation.y = i * Math.PI / 2
      field.update(0, camera, 1)
      assert.ok(figures.geometry.instanceCount >= 2, `no action at heading ${90 * i} on ${quality}`)
      assert.ok(dust.geometry.instanceCount > figures.geometry.instanceCount)
      if (i === 0) counts.push(figures.geometry.instanceCount)
    }
  }
  assert.ok(counts[0] < counts[1] && counts[1] < counts[2])
  camera.rotation.set(Math.PI / 2, 0, 0)
  field.update(0, camera, 1)
  assert.equal(figures.geometry.instanceCount, 0)
  assert.equal(dust.geometry.instanceCount, 0)
  field.dispose()
})

test('pursuits and lunges stay beyond the arena and clear of terrain obstacles', () => {
  const engagements = arrangeFronts().flat()
  let runs = 0
  for (const pair of engagements) {
    for (let frame = 0; frame < 600; frame++) {
      movePair(pair, frame * 0.15)
      for (const w of [pair.a, pair.b]) {
        assert.ok(Math.hypot(w.x, w.z) > 22, 'keep a two metre allowance for blades and flapping cloth')
        assert.ok(canStage(w.x, w.z), 'route crosses a boulder, cliff or standard')
        assert.ok(Math.abs(Math.hypot(w.fx, w.fz) - 1) < 1e-6)
        if (w.run > 0.9) runs++
      }
      assert.ok(Math.hypot(pair.a.x - pair.b.x, pair.a.z - pair.b.z) >= closeDistance - 1e-6, 'crossed the shared blade mark')
    }
  }
  assert.ok(runs > 0)
})

// Recover the world point where each sword axis reaches the opponent's centre
// line. A screen-space crossing alone can conceal a large gap between blades.
function meetPoint(w: Warrior, y: number, pose: Float32Array) {
  const i = joint.blade * 12
  const distance = -pose[i + 3] / pose[i + 1]
  assert.ok(distance > 0.12 && distance < 1.05, 'contact must fall on the steel')
  const ahead = -(pose[i + 11] + distance * pose[i + 9]) * w.scale
  return new THREE.Vector3(w.x + w.fx * ahead, y + (pose[i + 7] + distance * pose[i + 5]) * w.scale,
    w.z + w.fz * ahead)
}

test('on slopes the legs keep their length and the opposing blades actually cross', () => {
  const rig = new Poses(1, groundHeight)
  let clashes = 0
  for (const pair of arrangeFronts().flat()) {
    for (let i = 0; i < 200; i++) {
      const t = i / 10
      movePair(pair, t)
      const { a, b } = pair
      const ay = groundHeight(a.x, a.z), by = groundHeight(b.x, b.z)
      const hit = a.cut === 1 || b.cut === 1
      rig.write(0, a, ay, by, t)
      for (const start of [joint.left, joint.right]) {
        for (let k = start; k < start + 5; k++) {
          const j = 12 * k + 1
          const length = Math.hypot(rig.data[j], rig.data[j + 4], rig.data[j + 8])
          assert.ok(Math.abs(length - 1) < 0.01, 'a planted limb stretched')
        }
      }
      if (hit) {
        const point = meetPoint(a, ay, rig.data)
        rig.write(0, b, by, ay, t)
        assert.ok(point.distanceTo(meetPoint(b, by, rig.data)) < 0.001)
        clashes++
      }
    }
  }
  assert.ok(clashes > 100)
})

test('disposal releases both batches and pose texture once, preserving other scene owners', () => {
  const { field, camera, scene, figures, dust, poses } = fixture()
  const unrelated = new THREE.Group()
  scene.add(unrelated)
  field.update(0, camera, 1)
  let releases = 0
  const resources = [figures.material, figures.geometry, dust.material, dust.geometry, poses]
  for (const resource of resources) resource.addEventListener('dispose', () => { releases++ })
  field.dispose()
  field.dispose()
  field.update(1, camera, 1)
  assert.equal(releases, resources.length)
  assert.deepEqual(scene.children, [unrelated])
})

const armies = ['guard', 'heavy', 'captain'] as const

test('the army switch changes light and trail lifetime together, then restores the warm mixed field', () => {
  const { field, camera, figures, dust } = fixture()
  assert.equal(dust.material.uniforms.company, figures.material.uniforms.company)
  const trail = dust.geometry.getAttribute('origin')
  const rates = []
  for (const army of [...armies, undefined]) {
    field.setArmy(army)
    field.update(0, camera, 1)
    assert.ok(trail.getW(0) < 0, 'the first contact shadow should precede its boot trail')
    const start = trail.getW(1)
    field.update(0.16, camera, 1)
    rates.push((1 + trail.getW(1) - start) % 1)
  }
  const [sand, ash, spray, mixed] = rates
  assert.ok(ash < sand && sand < spray, 'ash hangs in the air while a splash falls back quickly')
  assert.ok(Math.abs(mixed - sand) < 1e-6)
  field.dispose()
})

test('shore and foundry contact shadows follow both moving boots on the same terrain strip', () => {
  const { field, camera, figures, dust, poses } = fixture()
  const origin = dust.geometry.getAttribute('origin')
  const soles = dust.geometry.getAttribute('soles')
  const facing = figures.geometry.getAttribute('facing')
  const anchor = figures.geometry.getAttribute('anchor')
  const sun = new THREE.Vector2(SUN_DIR.x, SUN_DIR.z).normalize()
  assert.ok(soles, 'the shadow strip needs the boot offsets from the current pose')
  for (const army of ['captain', 'heavy'] as const) {
    field.setArmy(army)
    for (const dt of [0.13, 1.6, 2.72]) {
      field.update(dt, camera, 1)
      let slot = 0
      for (let i = 0; i < dust.geometry.instanceCount; i++) {
        if (origin.getW(i) >= 0) continue
        assert.equal(origin.getX(i), anchor.getX(slot))
        assert.equal(origin.getZ(i), anchor.getZ(slot))
        for (const [side, bone] of [joint.left, joint.right].entries()) {
          const index = 12 * (slot * joint.count + bone + boot)
          const x = poses.image.data![index+3] * anchor.getW(slot)
          const z = poses.image.data![index+11] * anchor.getW(slot)
          const right = soles.getComponent(i, 2*side)
          const along = soles.getComponent(i, 2*side+1)
          const dx = right*sun.y - along*sun.x
          const dz = -right*sun.x - along*sun.y
          assert.ok(Math.abs(dx + facing.getY(slot)*x + facing.getX(slot)*z) < 1e-5)
          assert.ok(Math.abs(dz - facing.getX(slot)*x + facing.getY(slot)*z) < 1e-5)
        }
        slot++
      }
      assert.equal(slot, figures.geometry.instanceCount)
    }
  }
  field.dispose()
})

test('changing armies replaces the company, repeated selection preserves the clock, and solo play restores the skirmishes', () => {
  const { field, camera, figures, dust, poses, samples } = fixture()
  field.update(0, camera, 1)
  const front = figures.geometry.instanceCount
  const original = poses.image.data!.slice(0, front * joint.count * 12)
  const company = figures.material.uniforms.company
  for (const army of armies) {
    field.setArmy(army)
    assert.equal(company.value, armies.indexOf(army) + 1)
    assert.equal(figures.geometry.instanceCount + dust.geometry.instanceCount, 0)
    const densities = []
    for (const quality of ['low', 'medium', 'high'] as const) {
      field.setQuality(quality)
      for (let i = 0; i < 4; i++) {
        camera.rotation.y = i * Math.PI / 2
        field.update(0, camera, 1)
        assert.ok(figures.geometry.instanceCount >= 8, 'a whole approach was deserted')
        if (!i) densities.push(figures.geometry.instanceCount)
      }
    }
    assert.ok(densities[0] < densities[1] && densities[1] < densities[2])
    assert.ok(densities[2] > 2 * front, 'the high setting should visibly outnumber the usual skirmishes')
    camera.rotation.y = 0
    field.update(0.69, camera, 1)
    const frozen = poses.image.data!.slice()
    field.setArmy(army)
    field.update(0, camera, 2)
    assert.deepEqual(poses.image.data, frozen)
    field.setVisible(false)
    const n = samples()
    field.update(50, camera, 1)
    assert.equal(samples(), n)
    field.setVisible(true)
  }
  field.setArmy(undefined)
  field.update(0, camera, 1)
  assert.equal(company.value, 0)
  assert.equal(figures.geometry.instanceCount, front)
  assert.deepEqual(poses.image.data!.slice(0, original.length), original)
  field.dispose()
})

test('the entire width of each formation clears the playable ring and scenery', () => {
  const files = arrangeArmy('guard')
  assert.ok(files.length * 4 >= 200)
  assert.equal(maximum, files.length * 5)
  for (const f of files) {
    const steps = Math.ceil(8 * f.length)
    for (let i = 0; i <= steps; i++) {
      const d = (2 * i / steps - 1) * f.length
      for (const side of [-0.73, 0, 0.73]) {
        const x = f.x + f.dx * d - f.dz * side
        const z = f.z + f.dz * d + f.dx * side
        assert.ok(Math.hypot(x, z) > 22 && canStage(x, z), `blocked route ${f.block}/${f.column} at ${x},${z}`)
      }
    }
  }
})

test('the three enemies carry different guard stances and target the same blade contact as their opponent', () => {
  const rig = new Poses(1, groundHeight)
  const raised = []
  for (const army of armies) {
    const f = arrangeArmy(army)[0]
    const a = f.allies[0], b = f.enemies[0]
    moveFile(f, 0)
    const rear = f.enemies[1]
    const y = groundHeight(rear.x, rear.z)
    rig.write(0, rear, y, y, 0)
    raised.push(rig.data[joint.blade * 12 + 5] / rear.reach)
    const t = f.tempo * 0.5 - f.offset
    moveFile(f, t)
    assert.equal(b.cut, 1)
    assert.equal(b.thrust, army === 'guard')
    assert.equal(b.sweep, army === 'captain')
    assert.equal(a.parry, 1)
    const ay = groundHeight(a.x, a.z), by = groundHeight(b.x, b.z)
    rig.write(0, a, ay, by, t)
    const crossing = meetPoint(a, ay, rig.data)
    rig.write(0, b, by, ay, t)
    assert.ok(crossing.distanceTo(meetPoint(b, by, rig.data)) < 0.001)
  }
  assert.ok(Math.abs(raised[0]) < 0.07 && raised[1] > 0.55 && raised[2] > 0.95)
})

test('both sides can break through and relieve casualties without crossing terrain or stretching a fallen limb', () => {
  const rig = new Poses(1, groundHeight)
  for (const army of armies) {
    const files = arrangeArmy(army)
    for (const f of files) {
      const period = f.impact + f.advance
      const fallen = new Set<string>()
      for (let i = 0; i < 132; i++) {
        const t = 2 * period * i / 132
        moveFile(f, t)
        assert.ok(f.count === 4 || f.count === 5)
        for (let j = 0; j < f.count; j++) {
          const w = f.line[j]
          assert.equal(w.troop, w.pale ? army : 'rider')
          assert.ok(Math.hypot(w.x, w.z) > 22 && canStage(w.x, w.z))
          assert.ok(Math.abs(Math.hypot(w.fx, w.fz) - 1) < 1e-6)
          if (w.fall === 1) fallen.add(w.troop!)
          if (!w.fall || i % 3 !== 0) continue
          const y = groundHeight(w.x, w.z)
          rig.write(0, w, y, y, t)
          assert.ok(rig.data.every(Number.isFinite))
          for (const start of [joint.left, joint.right]) {
            for (let k = start; k < start + 5; k++) {
              const n = 12 * k + 1
              const length = Math.hypot(rig.data[n], rig.data[n + 4], rig.data[n + 8])
              assert.ok(Math.abs(length - 1) < 0.01, 'boot sliding down a dune overextended the knee')
            }
          }
        }
      }
      assert.deepEqual(fallen, new Set([army, 'rider']))
      // The reserve that crosses the gap becomes the lead without a visible jump.
      const boundary = Math.ceil((f.offset + 0.1) / period) * period - f.offset
      moveFile(f, boundary - 0.0001)
      const before = f.line.slice(0, f.count).filter(w => w.presence > 0.99).map(w => ({ w, x: w.x, z: w.z }))
      moveFile(f, boundary + 0.0001)
      assert.equal(before.length, 4)
      for (const { w, x, z } of before) {
        assert.ok(f.line.slice(0, f.count).includes(w))
        assert.ok(Math.hypot(w.x - x, w.z - z) < 0.001)
      }
    }
  }
})

test('the distant formations keep human shoulder widths and the right weapon lengths', () => {
  const lengths = { rider: .481, guard: .789, heavy: .837, captain: .949 }
  for (const army of armies) {
    for (const f of arrangeArmy(army)) {
      for (const person of [...f.allies, ...f.enemies]) {
        const length = person.scale * person.reach * (1.05 + .165)
        assert.ok(Math.abs(lengths[person.troop] - length) < .002, person.troop + ' grip to tip')
        assert.ok(person.breadth >= .96 && person.breadth <= 1.04, person.troop + ' shoulder spread')
        assert.ok(person.scale >= .94 && person.scale <= 1.06, person.troop + ' stature')
      }
    }
  }
})

// A blade can aim through the opponent while its tip stops short. Check every
// paired exchange, including relief fighters of different heights on a slope.
test('short blades meet steel on all nonlethal exchanges in the rear companies', () => {
  const rig = new Poses(1, groundHeight)
  for (const army of armies) for (const f of arrangeArmy(army)) {
    for (let leg = 0; leg < 6; leg++) for (let j = 0; j < f.strikes - 1; j++) {
      const t = leg * (f.impact + f.advance) + f.tempo * (j + .5) - f.offset
      moveFile(f, t)
      const [a, b] = f.line.slice(0, f.count).filter(w => w.cut === 1 || w.parry === 1)
      assert.ok(a && b)
      const ay = groundHeight(a.x, a.z), by = groundHeight(b.x, b.z)
      rig.write(0, a, ay, by, t)
      const p = meetPoint(a, ay, rig.data)
      rig.write(0, b, by, ay, t)
      assert.ok(p.distanceTo(meetPoint(b, by, rig.data)) < .001, army + ' missed at ' + t)
    }
  }
})

test('small skirmishes use the fitted rider knife and pale legion sword after leaving any army', () => {
  const { field, figures } = fixture()
  for (const pair of arrangeFronts().flat()) for (const w of [pair.a, pair.b]) {
    assert.equal(w.troop, w.pale ? 'guard' : 'rider')
    assert.ok(Math.abs(w.scale * w.reach * 1.215 - (w.pale ? .789 : .4815)) < .002)
  }
  const initial = figures.material.uniforms.armour.value
  field.setArmy('heavy')
  field.setArmy(undefined)
  assert.deepEqual(figures.material.uniforms.armour.value, initial)
  field.dispose()
})
