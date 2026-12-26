import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { createBattlefield } from '../src/battlefield/index.ts'
import { joint } from '../src/battlefield/figure.ts'
import { arrangeFronts, movePair, type Warrior } from '../src/battlefield/motion.ts'
import { Poses } from '../src/battlefield/pose.ts'
import { canStage, groundHeight } from '../src/world/index.ts'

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
      assert.ok(Math.hypot(pair.a.x - pair.b.x, pair.a.z - pair.b.z) > 1.7)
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
