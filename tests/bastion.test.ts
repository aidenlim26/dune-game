import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Scene } from 'three'
import { createMatch } from '../src/combat/index.ts'
import { type Citadel, dune, RADIUS, TOWER } from '../src/command.ts'
import { plateauGeometry } from '../src/world/plateau.ts'
import { createBastion } from '../src/play/bastion.ts'

test('the plateau follows the raid terrain and clears the sightline from each approach', () => {
  const geometry = plateauGeometry()
  const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i)
    if (Math.hypot(x, z) > RADIUS) continue
    assert.ok(Math.abs(p.getY(i) - dune(x, z)) < .0001)
    assert.ok(n.getY(i) > 0)
  }
  geometry.dispose()

  for (const [x, z, height] of [[-74,86,6],[74,86,6],[0,60,2]]) {
    const eye = dune(x,z) + height
    for (let i = 0; i <= 128; i++) {
      const u = i / 128
      const ground = dune(x + (TOWER.x-x)*u, z + (TOWER.z-z)*u)
      assert.ok(ground < eye + (TOWER.y-eye)*u)
    }
  }
})

test('only impacts reveal the veil, the sentry drops with the gate, and restart restores the approach', () => {
  const scene = new Scene(), camera = new PerspectiveCamera()
  const kit = createBastion(scene)
  const citadel: Citadel & { launcher: boolean } = {
    phase: 'tower', spawn: 'west', order: 'rally', mounts: [], launcher: true, guns: [], tracers: [],
    plates: 4, shield: 4, recovering: false, woundedAt: -10, pulse: 2, weak: TOWER, reload: 0, rocket: null, impact: null, brokenAt: -1,
    burst: null, burner: null, resolution: null,
  }
  const m = Object.assign(createMatch('battle','recruit'), { citadel })
  const visible = (name: string) => scene.getObjectByName(name)?.visible
  function frame(t: number, veil: boolean, gate: boolean, target: boolean) {
    m.time = t
    kit.draw(m, camera, 0, false)
    assert.equal(visible('Impact veil'), veil)
    assert.equal(visible('Gate'), gate)
    assert.equal(visible('Suspended sentry'), gate)
    assert.equal(visible('Active emitter'), target)
  }
  frame(0, false, true, true)
  citadel.impact = { ...TOWER, at: 1 }
  citadel.weak = null
  frame(1, true, true, false)
  frame(2, false, true, false)
  citadel.brokenAt = 2
  frame(5, false, false, false)
  kit.reset()
  assert.equal(visible('Imperial command base'), false)
  Object.assign(citadel, { brokenAt: -1, impact: null, weak: TOWER })
  frame(0, false, true, true)
  assert.equal(visible('Imperial command base'), true)
  kit.dispose()
  assert.equal(scene.children.length, 0)
})
