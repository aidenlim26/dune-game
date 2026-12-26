import assert from 'node:assert/strict'
import test from 'node:test'
import { Mesh, PerspectiveCamera, Scene, type InstancedBufferGeometry } from 'three'
import { createMatch } from '../src/combat/index.ts'
import { createSand } from '../src/sand/index.ts'
import { STEP, type Actor, type Army, type CombatEvent, type Input } from '../src/shared.ts'

const idle: Input = {
  forward: 0, right: 0, yaw: 0, sprint: false, guard: false, cut: false, holdCut: false,
  thrust: false, overhead: false, kick: false, evade: false, burrow: false,
}

function fixture(army: Army) {
  const scene = new Scene(), camera = new PerspectiveCamera()
  const sand = createSand(scene), match = createMatch('war', 'veteran', 17419, army)
  function layer(name: string) {
    const mesh = scene.getObjectByName(name)
    assert.ok(mesh instanceof Mesh)
    const g = mesh.geometry as InstancedBufferGeometry
    return { g, origin: g.getAttribute('origin'), detail: g.getAttribute('detail'), motion: g.getAttribute('motion') }
  }
  const marks = layer('Sand impressions'), dust = layer('Sand plumes'), grains = layer('Ejected grains')
  const layers = [marks, dust, grains]
  assert.deepEqual(layers.map(l => l.origin.count), [224, 320, 4096])
  function update(dt: number) {
    camera.position.set(match.player.x, 1.6, match.player.z)
    sand.update(dt, match, camera)
  }
  return { match, sand, marks, dust, grains, update }
}

test('four staggered ambushes launch at their own positions and preserve the player fan', () => {
  for (const [army, wait, yaw, stride] of [
    ['captain', 0, 0, 2], ['heavy', 100, 0, 1], ['guard', 134, Math.PI / 2, 4], ['guard', 144, 0, 12],
  ] as const) {
    for (const quality of ['high', 'medium', 'low'] as const) {
      const { match, sand, marks, dust, grains, update } = fixture(army)
      const limits = { high: [320, 4096], medium: [280, 3072], low: [210, 2048] }[quality]
      sand.setQuality(quality)
      const dives = new Set<number>(), arrivals = new Set<number>()
      const pending: (CombatEvent & { at: number })[] = []
      try {
        assert.equal(match.actors.length, 24)
        for (let i = 0; i < 480; ++i) {
          match.step(STEP, { ...idle, yaw, burrow: i === wait })
          for (const e of match.events) {
            sand.event(e, match)
            if (e.type === 'burrow') pending.push({ ...e, at: match.time + 0.085 })
            if (e.type === 'emerge') pending.push({ ...e, at: match.time })
          }
          if ((i + 1) % stride) continue
          update(stride * STEP)
          const frame = `${army} ${quality} tick ${i} with dive at ${wait}`
          assert.ok(marks.g.instanceCount < marks.origin.count, `impressions full on ${frame}`)
          assert.ok(dust.g.instanceCount < limits[0], `too many plumes on ${frame}`)
          assert.ok(grains.g.instanceCount < limits[1], `too much grit on ${frame}`)
          for (const e of pending) {
            let lips = 0, high = 0
            for (let j = 0; j < marks.g.instanceCount; ++j) {
              if (marks.detail.getX(j) !== 3 || Math.abs(marks.origin.getZ(j) - e.at) > 1e-5) continue
              if (Math.hypot(marks.origin.getX(j) - e.x, marks.origin.getY(j) - e.z) < 0.001) ++lips
            }
            assert.equal(lips, 1, `wrong start position or time on rider ${e.source}`)
            if (e.type === 'burrow') {
              dives.add(e.source)
              continue
            }
            arrivals.add(e.source)
            for (let j = 0; j < grains.g.instanceCount; ++j) {
              const delay = grains.origin.getZ(j) - e.at
              if (delay < -1e-5 || delay > 0.115 || grains.motion.getY(j) < 6.3) continue
              if (Math.hypot(grains.origin.getX(j) - e.x, grains.origin.getY(j) - e.z) < 0.65) ++high
            }
            assert.ok(high >= (e.source ? 1 : 50), `lost high fan on rider ${e.source}`)
          }
          pending.length = 0
        }
        assert.equal(arrivals.size, 4)
        assert.ok(arrivals.has(0))
        assert.deepEqual(dives, arrivals)
      } finally {
        sand.dispose()
      }
    }
  }
})

test('a running formation leaves a fresh trail without erasing the first player print', () => {
  const { match, sand, update, marks, grains, dust } = fixture('guard')
  try {
    for (const a of match.actors) a.vz = -4.25
    for (let i = 0; i < 240; ++i) {
      for (const a of match.actors) a.z += a.vz / 60
      update(1 / 60)
      assert.ok(marks.g.instanceCount < marks.origin.count)
      if (i === 0) {
        assert.equal(marks.g.instanceCount, 24)
        for (const { g, origin } of [grains, dust]) {
          const near = (a: Actor) => {
            let n = 0
            for (let j = 0; j < g.instanceCount; ++j) {
              if (Math.hypot(origin.getX(j) - a.x, origin.getY(j) - a.z) < 0.8) ++n
            }
            return n
          }
          assert.equal(near(match.actors[1]), near(match.player))
          assert.ok(near(match.actors[3]) > 0 && near(match.actors[3]) < near(match.player))
          assert.equal(near(match.actors[12]), 0)
        }
      }
    }
    assert.ok(marks.g.instanceCount > 100)
    assert.ok(Math.abs(marks.origin.getZ(0) - 1 / 60) < 1e-5)
    for (const a of match.actors) a.vz = 0
    update(2)
    assert.ok(marks.g.instanceCount > 10 && marks.g.instanceCount < 20)
    update(16)
    assert.equal(marks.g.instanceCount, 0)
  } finally {
    sand.dispose()
  }
})

test('simultaneous landings follow each body after knockback and leave room for an ambush', () => {
  const { match, sand, update, marks, dust, grains } = fixture('heavy')
  try {
    const fallen = match.actors.slice(1)
    for (const a of fallen) {
      Object.assign(a, { action: 'dead', hp: 0, hitYaw: -Math.PI / 2 })
      match.time += STEP
      sand.event({ type: 'death', source: 0, target: a.id, x: 0, z: 0, yaw: 0 }, match)
      a.x += 0.75
    }
    update(match.time)
    assert.equal(marks.g.instanceCount, 0)
    const { x, z } = match.player
    sand.event({ type: 'emerge', source: 0, x, z, yaw: 0 }, match)
    update(0.54)
    assert.equal(marks.g.instanceCount, 24)
    for (const a of fallen) {
      const i = a.id
      assert.equal(marks.detail.getX(i), 1)
      assert.ok(Math.abs(marks.origin.getX(i) - a.x - 0.68) < 1e-5)
      assert.ok(Math.abs(marks.origin.getY(i) - a.z) < 1e-5)
      assert.ok(Math.abs(marks.origin.getZ(i) - (i * STEP + 0.53)) < 1e-5)
    }
    assert.ok(dust.g.instanceCount < dust.origin.count && grains.g.instanceCount < grains.origin.count)
    let crest = 0
    for (let i = 0; i < grains.g.instanceCount; ++i) if (grains.motion.getY(i) > 6.3) ++crest
    assert.ok(crest > 100, 'mass landings displaced the player fan')
    update(3)
    assert.equal(marks.g.instanceCount, 24)
    assert.equal(dust.g.instanceCount + grains.g.instanceCount, 0)
  } finally {
    sand.dispose()
  }
})
