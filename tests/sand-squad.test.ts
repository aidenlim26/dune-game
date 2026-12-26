import assert from 'node:assert/strict'
import test from 'node:test'
import { Mesh, PerspectiveCamera, Scene, Vector3, type InstancedBufferGeometry } from 'three'
import { createMatch } from '../src/combat/index.ts'
import { createFighter } from '../src/fighters/index.ts'
import { PoseTrack } from '../src/play/pose.ts'
import { createSand } from '../src/sand/index.ts'
import { companion, STEP, type Input } from '../src/shared.ts'

const still: Input = {
  forward: 0, right: 0, yaw: 0, sprint: false, guard: false, cut: false, holdCut: false,
  thrust: false, overhead: false, kick: false, evade: false, burrow: false,
}

function fixture() {
  const scene = new Scene(), camera = new PerspectiveCamera()
  const sand = createSand(scene)
  const match = createMatch('rush', 'veteran')
  function layer(name: string) {
    const mesh = scene.getObjectByName(name)
    assert.ok(mesh instanceof Mesh)
    return mesh.geometry as InstancedBufferGeometry
  }
  function tick(input: Input) {
    match.step(STEP, input)
    for (const event of match.events) sand.event(event, match)
  }
  return { scene, camera, match, sand, tick, marks: layer('Sand impressions'),
    dust: layer('Sand plumes'), grains: layer('Ejected grains') }
}

test('three dives keep every fan alive inside the existing budgets at each quality', () => {
  for (const quality of ['high', 'medium', 'low'] as const) {
    // Start with the left rider, join the right rider or dive during the first fall.
    for (const [wait, yaw, stride] of [[0, 0, 1], [22, -0.5, 2], [22, Math.PI / 2, 4], [186, Math.PI / 2, 12]]) {
      const { match, sand, camera, tick, dust, grains } = fixture()
      assert.equal(dust.getAttribute('origin').count, 320)
      assert.equal(grains.getAttribute('origin').count, 4096)
      sand.setQuality(quality)
      const arrivals = new Set<number>()
      try {
        for (let i = 0; i < wait + 192; i++) {
          tick({ ...still, yaw, burrow: i === wait })
          for (const event of match.events) if (event.type === 'emerge') arrivals.add(event.source)
          if ((i + 1) % stride) continue
          sand.update(STEP * stride, match, camera)
          for (const layer of [dust, grains]) {
            const capacity = layer.getAttribute('origin').count
            assert.ok(layer.instanceCount < capacity,
              `${quality} hit the ${capacity} limit at ${match.time}s, input tick ${wait}, yaw ${yaw}`)
          }
        }
        assert.equal(arrivals.size, 3)
      } finally {
        sand.dispose()
      }
    }
  }
})

test('each eruption starts on its own rise tick even inside a long render frame', () => {
  const { match, sand, camera, tick, marks, grains } = fixture()
  // The first sample of a replay can have a nonzero match clock.
  const exits = []
  try {
    for (let i = 0; i < 24; ++i) tick({ ...still, burrow: i === 0 })
    const start = match.time
    sand.reset()
    sand.update(0, match, camera)
    for (let i = 24; i < 120; i++) {
      tick(still)
      for (const e of match.events) {
        if (e.type === 'emerge') exits.push({ ...e, at: match.time - start })
      }
      if (i % 8 === 7) sand.update(8 * STEP, match, camera)
    }
    assert.equal(exits.length, 3)
    const origin = marks.getAttribute('origin'), kind = marks.getAttribute('detail')
    const grit = grains.getAttribute('origin'), velocity = grains.getAttribute('motion')
    for (const exit of exits) {
      let lips = 0, high = 0
      for (let i = 0; i < marks.instanceCount; ++i) {
        if (kind.getX(i) !== 3 || Math.hypot(origin.getX(i) - exit.x, origin.getY(i) - exit.z) > 0.01) continue
        assert.ok(Math.abs(origin.getZ(i) - exit.at) < 1e-5, `rider ${exit.source} erupted out of phase`)
        ++lips
      }
      assert.equal(lips, 1)
      for (let i = 0; i < grains.instanceCount; ++i) {
        if (Math.hypot(grit.getX(i) - exit.x, grit.getY(i) - exit.z) < 0.65 && velocity.getY(i) > 6.3) ++high
      }
      assert.ok(high >= (exit.source === 0 ? 100 : 8), `missing high fan on rider ${exit.source}`)
    }
  } finally {
    sand.dispose()
  }
})

test('eight interpolated rigs leave prints under planted boots and one scuff at each torso landing', () => {
  const { match, sand, tick, scene, camera, marks } = fixture()
  const rigs = match.actors.map(actor => {
    const model = createFighter(actor.kind, companion(actor) ? { ally: actor.id === 1 ? -1 : 1 } : {})
    scene.add(model.root)
    const joint = (name: string) => model.root.getObjectByName(name)!.matrixWorld
    return { actor, model, pose: new PoseTrack(actor), left: joint('footL'), right: joint('footR'),
      head: joint('head'), hips: joint('hips'), arms: [joint('upperL'), joint('upperR')] }
  })
  const origin = marks.getAttribute('origin'), detail = marks.getAttribute('detail')
  const sole = new Vector3(), print = new Vector3()
  const landed = new Set<number>()
  let count = 0, printed = 0
  try {
    for (let i = 1; i <= 600; ++i) {
      for (const { actor, pose } of rigs) pose.capture(actor)
      tick({ ...still, burrow: i === 1, cut: i === 156 })
      if (i % 2) continue
      const contacts: Vector3[] = []
      for (const { actor, model, pose, hips, head, arms } of rigs) {
        const sample = pose.sample(actor, 0.5)
        model.root.position.set(sample.x, 0, sample.z)
        model.root.rotation.y = sample.yaw
        model.update(sample, 2 * STEP, match.time)
        model.root.updateMatrixWorld()
        if (actor.action !== 'dead' || landed.has(actor.id)) continue
        if (hips.elements[13] > 0.177 && head.elements[13] > 0.16 && arms.every(m => m.elements[13] > 0.128)) continue
        landed.add(actor.id)
        contacts.push(new Vector3().setFromMatrixPosition(hips)
          .lerp(new Vector3().setFromMatrixPosition(head), 0.39).setY(0))
      }
      sand.update(2 * STEP, match, camera)
      for (; count < marks.instanceCount; ++count) {
        print.set(origin.getX(count), 0, origin.getY(count))
        if (detail.getX(count) === 0) {
          const right = detail.getY(count) > 0
          const grounded = rigs.some(rig => sole.set(0, -0.089, -0.079)
            .applyMatrix4(right ? rig.right : rig.left).distanceTo(print) < 0.002)
          assert.ok(grounded, `no planted boot at print ${count} on tick ${i}`)
          ++printed
        } else if (detail.getX(count) === 1) {
          // No rolls in this fight, so a scuff can only be a fall.
          const index = contacts.findIndex(p => p.distanceTo(print) < 0.01)
          assert.ok(index >= 0, `scuff without a landing on tick ${i}`)
          contacts.splice(index, 1)
        }
      }
      assert.equal(contacts.length, 0, `missed a landing on tick ${i}`)
    }
    assert.ok(printed >= 15 && landed.size > 0)
  } finally {
    for (const { model } of rigs) model.dispose()
    sand.dispose()
  }
})
