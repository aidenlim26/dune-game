import assert from 'node:assert/strict'
import test from 'node:test'
import { Mesh, PerspectiveCamera, Scene, type InstancedBufferGeometry, type ShaderMaterial } from 'three'
import { createMatch } from '../src/combat/index.ts'
import { createSand } from '../src/sand/index.ts'
import { STEP, type Army, type CombatEvent, type Input } from '../src/shared.ts'

function fixture(army: Army = 'guard') {
  const scene = new Scene(), camera = new PerspectiveCamera()
  const sand = createSand(scene), match = createMatch('war', 'veteran', 17419, army)
  function layer(name: string) {
    const mesh = scene.getObjectByName(name)
    assert.ok(mesh instanceof Mesh)
    const { geometry: g, material } = mesh as Mesh<InstancedBufferGeometry, ShaderMaterial>
    return { g, material, origin: g.getAttribute('origin'), detail: g.getAttribute('detail'), motion: g.getAttribute('motion') }
  }
  const marks = layer('Sand impressions'), dust = layer('Sand plumes'), grains = layer('Ejected grains')
  const layers = [marks, dust, grains]
  function update(dt: number) {
    camera.position.set(match.player.x, 1.6, match.player.z)
    sand.update(dt, match, camera)
  }
  return { scene, match, sand, layers, marks, dust, grains, update }
}

test('campaign changes reuse all three draws, reset active tracks and restore identical desert bursts', () => {
  const { scene, match, sand, layers, update } = fixture()
  const buffers = layers.map(l => l.origin.array)
  const { id, x, z } = match.player
  function rise() {
    sand.event({ type: 'emerge', source: id, x, z, yaw: 0 }, match)
    update(0.1)
    return layers.map(l => l.origin.array.slice(0, l.g.instanceCount * 12))
  }
  try {
    const reference = rise()
    const material = layers[0].material.uniforms.substrate
    const desert = material.value
    for (const next of ['heavy', 'captain', 'guard', 'heavy', undefined] as const) {
      const previous = material.value
      sand.setArmy(next)
      assert.notEqual(material.value, previous)
      assert.ok(layers.every(l => l.g.instanceCount === 0))
      const burst = rise()
      if (!next || next === 'guard') {
        assert.equal(material.value, desert)
        assert.deepEqual(burst, reference)
      }
      sand.setArmy(next)
      update(0)
      for (const [i, l] of layers.entries()) {
        assert.equal(l.origin.array, buffers[i])
        assert.equal(l.g.instanceCount * 12, burst[i].length)
        assert.equal(l.material.uniforms.seconds.value, 0.1)
        assert.equal(l.material.uniforms.substrate, material)
      }
      assert.equal(scene.children.length, 3)
    }
    sand.reset()
    sand.event({ type: 'burrow', source: id, x, z, yaw: 0 }, match)
    sand.setArmy('captain')
    update(0.2)
    assert.ok(layers.every(l => l.g.instanceCount === 0), 'an outgoing dive crossed into the new world')
  } finally { sand.dispose() }
})

test('a wet boot sends a ripple from the print and sheds drops that settle on first contact', () => {
  const { match, sand, marks, dust, grains, update } = fixture()
  match.actors.length = 1
  match.player.vz = -6
  try {
    function step(army: Army) {
      sand.setArmy(army)
      sand.reset()
      update(1 / 60)
      assert.equal(marks.g.instanceCount, 1)
      return {
        printLife: marks.origin.getW(0), count: grains.g.instanceCount, plumes: dust.g.instanceCount,
        drag: grains.detail.getW(0), bounce: grains.detail.getZ(0),
      }
    }
    const dry = step('guard'), ash = step('heavy'), wet = step('captain')
    assert.ok(dry.bounce > ash.bounce && ash.bounce > wet.bounce)
    assert.ok(ash.drag > dry.drag)
    assert.ok(wet.printLife < dry.printLife)
    assert.ok(wet.count > 0 && wet.count <= dry.count && wet.plumes <= dry.plumes)
    assert.equal(dust.detail.getZ(0), 2)
    for (const axis of ['getX', 'getY', 'getZ'] as const) {
      assert.equal(dust.origin[axis](0), marks.origin[axis](0))
    }
    const plant = marks.origin.getZ(0)
    assert.ok(grains.origin.getZ(0) - plant < 0.04, 'missed initial contact')
    assert.ok(grains.origin.getZ(wet.count - 1) - plant > 0.12, 'missed toe-off')
    for (let i = 0; i < wet.count; ++i) {
      assert.equal(grains.detail.getZ(i), 0)
      assert.ok(Math.abs(grains.origin.getW(i) - 2 * grains.motion.getY(i) / 9.81) < 1e-5)
    }
    match.player.vz = 0
    update(1)
    assert.equal(dust.g.instanceCount + grains.g.instanceCount, 0)
    assert.equal(marks.g.instanceCount, 1)
  } finally { sand.dispose() }
})

const idle: Input = {
  forward: 0, right: 0, yaw: 0, sprint: false, guard: false, cut: false, holdCut: false,
  thrust: false, overhead: false, kick: false, evade: false, burrow: false,
}

test('ash and surf retain the leading eruption and stay inside the 24-actor budgets at 60 Hz', () => {
  for (const army of ['heavy', 'captain'] as const) {
    for (const quality of ['high', 'medium', 'low'] as const) {
      const { match, sand, layers, grains, marks, update } = fixture(army)
      try {
        sand.setArmy(army)
        sand.setQuality(quality)
        assert.equal(match.actors.length, 24)
        assert.deepEqual(layers.map(l => l.origin.count), [224, 320, 4096])
        const rises = new Set<number>(), pending: CombatEvent[] = []
        let lead = 0, support = 0
        for (let i = 0; i < 360; ++i) {
          match.step(STEP, { ...idle, burrow: i === 100 })
          for (const e of match.events) {
            sand.event(e, match)
            if (e.type === 'emerge') pending.push(e)
          }
          if (i % 2 === 0) continue
          update(2 * STEP)
          const label = `${army} ${quality} tick ${i}`
          for (const l of layers) assert.ok(l.g.instanceCount < l.origin.count, label + ' exhausted a pool')
          for (const e of pending) {
            for (let j = 0; j < marks.g.instanceCount; ++j) {
              if (marks.detail.getX(j) !== 3 || Math.hypot(marks.origin.getX(j) - e.x,
                marks.origin.getY(j) - e.z) > 0.001) continue
              if (e.source === 0) lead = marks.detail.getZ(j)
              else support = Math.max(support, marks.detail.getZ(j))
            }
            let high = 0
            for (let j = 0; j < grains.g.instanceCount; ++j) {
              if (grains.motion.getY(j) > 6.3 && Math.hypot(grains.origin.getX(j) - e.x,
                grains.origin.getY(j) - e.z) < 0.65) ++high
            }
            assert.ok(high >= (e.source ? 1 : 50), label + ' lost the fan at rider ' + e.source)
            rises.add(e.source)
          }
          pending.length = 0
        }
        assert.equal(rises.size, 4)
        assert.ok(rises.has(0))
        assert.ok(support > 0 && lead > support, 'allied eruptions should leave fainter marks')
      } finally { sand.dispose() }
    }
  }
})
