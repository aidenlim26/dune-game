import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { Controller } from '../src/combat/controller.ts'
import { Fighter } from '../src/combat/fighter.ts'
import { BLADE, bladePose } from '../src/combat/path.ts'
import { createFighter } from '../src/fighters/index.ts'
import { BattleClock } from '../src/play/clock.ts'
import { InputBuffer } from '../src/play/input.ts'
import { PoseTrack } from '../src/play/pose.ts'
import { STEP } from '../src/shared.ts'

// Press on each fixed tick that can lead to a different displayed pose.
// A second click in recovery is buffered into the earliest legal backcut.
function play(hz: number, delay: number, opening: 'idle' | 'cut', attack: 'backcut' | 'thrust') {
  const actor = new Fighter(0, 'rider', 0, 0, 0, 'veteran', () => {})
  const controller = new Controller(() => {})
  const input = new InputBuffer()
  const track = new PoseTrack(actor)
  const clock = new BattleClock()
  const view = createFighter('rider')
  const bone = (name: string) => view.root.getObjectByName(name)!
  const wrists = ['R', 'L'].map(side => ({
    hand: bone('hand' + side), wrist: bone('wrist' + side), elbow: bone('lower' + side),
  }))
  const check = wrists[1].hand
  const previous = check.quaternion.clone()
  const chain = opening === 'cut'
  let peak = 0
  let tick = 0, time = 0, queued = false, released = false
  const press = (key: string) => { input.down(key); input.up(key) }
  function advance(dt: number) {
    track.capture(actor)
    if (tick++ === 24 + delay) press(chain ? 'Mouse0' : 'KeyQ')
    if (chain && !queued && actor.phase === 'recover' && actor.phaseT > 0.39) {
      press(attack === 'thrust' ? 'KeyQ' : 'Mouse0')
      queued = true
    }
    actor.begin(dt, false, true)
    controller.tick(dt, input.consume(0), actor, [actor])
    actor.integrate(dt)
    actor.measure(dt)
  }
  try {
    for (let i = 0; i < hz * 1.6; i++) {
      const before = clock.blend
      const seconds = clock.advance(1 / hz, advance)
      const elapsed = Math.max(0, seconds + (clock.blend - before) * STEP)
      const pose = track.sample(actor, clock.blend)
      time += elapsed
      view.update(pose, elapsed, time)
      const clip = `${hz} Hz, delay ${delay}, ${pose.attack} ${pose.phase} at ${pose.phaseT.toFixed(3)}`
      if (i) assert.ok(previous.angleTo(check.quaternion) < Math.PI / 2, clip + ' flipped the free hand')
      previous.copy(check.quaternion)
      for (const { hand, elbow, wrist } of wrists) {
        const forearm = wrist.position.clone().sub(elbow.position)
        const palm = hand.position.clone().sub(wrist.position)
        const angle = forearm.angleTo(palm) * 180 / Math.PI
        peak = Math.max(peak, angle)
        assert.ok(angle < 90, `${clip} folded ${wrist.name} by ${angle.toFixed(1)}°`)
      }
      if (pose.phase === 'active' && pose.attack && pose.attack !== 'kick') {
        const { x, y, z } = bladePose(pose.attack, pose.phaseT, BLADE.rider.length)
        assert.ok(wrists[0].hand.position.distanceTo(new Vector3(x, y, z)) < 0.002, clip)
        released ||= pose.attack === attack
      }
      if (released && pose.action === 'idle') break
    }
    assert.ok(released, 'expected follow-through was never displayed')
    return peak
  } finally {
    view.dispose()
  }
}

test('display sampling keeps the wrists aligned through backcuts and retracting thrusts', t => {
  const warm = createFighter('rider')
  try {
    for (const hz of [30, 60, 120, 240]) {
      let peak = 0
      for (let delay = 0; delay < 1 / (STEP * hz); delay++) {
        peak = Math.max(peak,
          play(hz, delay, 'cut', 'backcut'),
          play(hz, delay, 'idle', 'thrust'),
          play(hz, delay, 'cut', 'thrust'))
      }
      t.diagnostic(`${hz} Hz display, peak wrist bend ${peak.toFixed(1)}°`)
    }
  } finally {
    warm.dispose()
  }
})
