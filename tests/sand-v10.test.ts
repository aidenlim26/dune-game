import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { createFighter } from '../src/fighters/index.ts'
import { Controller } from '../src/combat/controller.ts'
import { Fighter } from '../src/combat/fighter.ts'
import { createMatch } from '../src/combat/index.ts'
import { BURROW_COST, BURROW_TIME } from '../src/combat/moves.ts'
import { InputBuffer } from '../src/play/input.ts'
import { PoseTrack } from '../src/play/pose.ts'
import { SAND_COOLDOWN, STEP, type CombatEvent } from '../src/shared.ts'

function rider() {
  const events: CombatEvent[] = []
  const emit = (event: CombatEvent) => events.push(event)
  const player = new Fighter(0, 'rider', 0, 0, 0, 'veteran', emit)
  const keys = new InputBuffer()
  const controller = new Controller(emit)
  const run = (frames: number, yaw = 0) => {
    for (let i = 0; i < frames; i++) {
      const input = keys.consume(yaw)
      player.begin(STEP, input.holdCut, true)
      controller.tick(STEP, input, player, [player])
      player.integrate(STEP)
      player.measure(STEP)
    }
  }
  keys.down('KeyZ')
  return { player, keys, run, events }
}

test('a short Z press retains the quick rising cut and pays once', () => {
  const { player, keys, run, events } = rider()
  run(10)
  keys.up('KeyZ')
  run(Math.ceil(BURROW_TIME / STEP) - 10)
  assert.equal(player.action, 'burrow')
  run(1)
  assert.equal(player.attack, 'rise')
  assert.ok(Math.abs(player.z + 5.6) < .001)
  assert.equal(player.stamina, player.maxStamina - BURROW_COST)
  assert.deepEqual(events.map(e => e.type), ['burrow', 'emerge', 'windup'])
})

test('holding Z steers through the camera frame and a quiet release returns control', () => {
  const { player, keys, run, events } = rider()
  keys.down('KeyD')
  run(85)
  assert.equal(player.sand?.phase, 'travel')
  assert.ok(player.x > 3 && Math.abs(player.z) < .5)
  const pose = new PoseTrack(player)
  const previous = player.sand?.remaining
  run(40, Math.PI / 2)
  assert.equal(pose.from.sand?.phase, 'travel')
  assert.equal(pose.from.sand?.remaining, previous)
  assert.ok(player.z < -1.5 && player.submerged)
  keys.up('KeyZ')
  keys.up('KeyD')
  run(32)
  assert.equal(player.action, 'idle')
  assert.equal(player.sand, undefined)
  assert.deepEqual(events.map(e => e.type), ['burrow'])
  keys.down('KeyZ')
  run(1)
  assert.equal(player.action, 'idle')
  assert.ok(player.sandCooldown > SAND_COOLDOWN - 1.5)
  keys.down('KeyC')
  run(1)
  assert.equal(player.action, 'slip')
})

test('a click or Space around Z release commits exactly one exit, even across a short tap', () => {
  for (const edge of ['Mouse0', 'Space']) for (const offset of [-8, 0, 6]) {
    const { player, keys, run, events } = rider()
    keys.down('KeyA')
    run(94 + Math.min(0, offset))
    if (offset >= 0) keys.up('KeyZ')
    if (offset > 0) run(offset)
    keys.down(edge)
    keys.up(edge)
    if (offset < 0) run(-offset)
    keys.up('KeyZ')
    run(33)
    assert.equal(player.attack ?? player.action, edge === 'Space' ? 'roll' : 'rise', edge + offset)
    if (edge === 'Space') assert.ok(Math.sin(player.moveYaw) > .99)
    run(120)
    assert.equal(events.filter(e => e.type === 'roll' || e.type === 'windup').length, 1)
  }
})

test('holding through timeout surfaces once and sustained input survives coarse substeps', () => {
  const match = createMatch('duel', 'recruit')
  const keys = new InputBuffer()
  keys.down('KeyZ')
  keys.down('KeyS')
  const events: CombatEvent[] = []
  for (let i = 0; i < 10; i++) {
    match.step(.25, keys.consume(0))
    events.push(...match.events.filter(e => e.source === 0))
    if (i === 4) assert.equal(match.player.sand?.phase, 'travel')
  }
  assert.equal(match.player.action, 'idle')
  assert.ok(match.player.z > 11 && match.player.z < 15)
  assert.deepEqual(events.map(e => e.type), ['burrow'])
})

test('a stagger, death or the end of play cancels the pending exit', () => {
  for (const interrupt of ['stagger', 'die', 'end']) {
    const { player, keys, run, events } = rider()
    run(96)
    keys.down('Mouse0')
    run(1)
    if (interrupt === 'stagger') player.stagger(.11)
    if (interrupt === 'die') player.die()
    if (interrupt === 'end') {
      for (let i = 0; i < 90; i++) player.begin(STEP, false, false)
    } else run(90)
    assert.equal(player.sand, undefined)
    assert.equal(player.action, interrupt === 'die' ? 'dead' : 'idle')
    assert.deepEqual(events.map(e => e.type), ['burrow'])
  }
})

test('quiet and evasive exits break the surface before the dive ends in both views', () => {
  for (const roll of [false, true]) {
    const { player, keys, run } = rider()
    const rig = createFighter('rider')
    const head = new Vector3(), wrist = new Vector3()
    const heights: number[] = [], hands: number[] = []
    try {
      for (let i = 0; i < 135; i++) {
        if (i === 95) {
          keys.up('KeyZ')
          if (roll) keys.down('Space')
        }
        run(1)
        rig.update(player, STEP, i * STEP)
        heights.push(rig.head.getWorldPosition(head).y)
        hands.push(rig.viewBase!.getWorldPosition(wrist).y)
      }
      assert.ok(heights.slice(49, 95).every(y => y < 0))
      assert.ok(heights[122] > .55 && hands[122] > hands[90] + .3)
      for (let i = 95; i < 135; i++) {
        assert.ok(Math.abs(heights[i] - heights[i - 1]) < .19, 'discontinuous head height')
        assert.ok(Math.abs(hands[i] - hands[i - 1]) < .09, 'discontinuous first-person grip')
      }
    } finally {
      rig.dispose()
    }
  }
})

test('letting go of movement with Z preserves the escape line and allows a buffered sidestep', () => {
  for (const escape of [true, false]) {
    const { player, keys, run } = rider()
    keys.down('KeyD')
    run(75)
    keys.up('KeyD')
    keys.up('KeyZ')
    if (escape) keys.down('Space')
    run(23)
    if (!escape) keys.down('KeyC')
    run(11)
    assert.equal(player.action, escape ? 'roll' : 'slip')
    if (escape) assert.ok(Math.sin(player.moveYaw) < -.99)
  }
})
