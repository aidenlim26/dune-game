import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferGeometry, MeshStandardMaterial, Vector3 } from 'three'
import { Fighter } from '../src/combat/fighter.ts'
import { Choreography } from '../src/fighters/choreography.ts'
import { articulate, digits } from '../src/fighters/digits.ts'
import { Fall } from '../src/fighters/fall.ts'
import { createFighter } from '../src/fighters/index.ts'
import { animateBody, Locomotion } from '../src/fighters/kinematics.ts'
import { dress } from '../src/fighters/tailor.ts'
import { bladeEnd } from '../src/fighters/weapon.ts'
import { STEP, type Actor, type Attack, type Kind } from '../src/shared.ts'

type Trial = {
  kind?: Kind
  pose?: Partial<Actor>
  vx?: number
  vz?: number
  angle?: number
  yaw?: number
  power?: number
  attack?: Attack
}

// Animate the real rig without building costume buffers. Keep the starting
// stance independent of the measured velocity to isolate the impact response.
function trial({ kind = 'guard', pose, vx = 0, vz = 0, yaw = 0, angle = Math.PI,
  power = 0.72, attack }: Trial = {}) {
  const actor = new Fighter(1, kind, 0, 0, yaw, 'veteran', () => {})
  const rig = dress(new BufferGeometry(), new MeshStandardMaterial())
  const gait = new Locomotion(), motion = new Choreography(kind)
  Object.assign(actor, pose)
  for (let tick = 0; tick <= 50; tick++) {
    actor.x += actor.vx * STEP
    actor.z += actor.vz * STEP
    gait.advance(actor, STEP)
    const p = motion.update(actor, STEP, tick * STEP, gait.gait, gait.move, gait.run)
    animateBody(rig, p, gait, actor)
    articulate(rig, p, tick * STEP, gait.run)
  }
  const j = rig.joint
  const bones = [j.hips, j.chest, j.head, j.weapon, j.thighL, j.thighR, j.shinL, j.shinR, j.footL, j.footR,
    j.upperL, j.upperR, j.lowerL, j.lowerR, j.wristL, j.wristR, j.handL, j.handR, ...digits.map(k => j[k])]
  const snapshot = () => bones.flatMap(b => [...b.position.toArray(), ...b.quaternion.toArray(), b.scale.y])
  const initial = snapshot()
  actor.vx = vx
  actor.vz = vz
  actor.impulse(yaw + angle, 0, power)
  actor.die(attack)
  const fall = new Fall(rig, actor)
  const tip = () => new Vector3(...bladeEnd(kind)).applyQuaternion(j.weapon.quaternion).add(j.weapon.position)
  return { fall, j, tip, bones, snapshot, initial }
}

test('the interrupted grip, wrist twist and chest survive impact, hit-stop and replay seeks', () => {
  const spec: Trial = { kind: 'captain', attack: 'backcut', vz: -4,
    pose: { action: 'attack', attack: 'thrust', phase: 'active', phaseT: 0.45 } }
  const a = trial(spec), b = trial(spec)
  a.fall.update(0)
  assert.deepEqual(a.snapshot(), a.initial)
  for (const tick of [11, 55, 92, 240]) {
    for (let t = 0; t <= tick; t++) a.fall.update(t * STEP)
    b.fall.update(tick * STEP)
    assert.deepEqual(a.snapshot(), b.snapshot())
    const held = b.snapshot()
    b.fall.update((tick + 0.3) * STEP)
    assert.deepEqual(b.snapshot(), held)
  }
  b.fall.update(0)
  assert.deepEqual(b.snapshot(), b.initial)
  b.fall.update(5)
  assert.deepEqual(b.snapshot(), a.snapshot())
})

test('a charge carries through a cut and a retreat adds to it, in any facing', () => {
  const drift = (yaw: number, speed: number) => {
    const { j, fall } = trial({ attack: 'cut', yaw, vx: speed * Math.sin(yaw), vz: speed * Math.cos(yaw) })
    const start = j.hips.position.z
    fall.update(0.25)
    return j.hips.position.z - start
  }
  const rest = drift(0, 0)
  for (const yaw of [0, 1.3, -2.6, Math.PI]) {
    assert.ok(drift(yaw, -5.6) < rest - 0.23, 'charge stopped at yaw ' + yaw)
    assert.ok(drift(yaw, 3.1) > rest + 0.17, 'lost retreat at yaw ' + yaw)
  }
  assert.ok(Math.abs(drift(0, 120)) < 0.95, 'a correction from the arena wall launched the body')
})

test('a replay starting on an already fallen fighter uses the recorded motion and stays still', () => {
  const actor = new Fighter(1, 'guard', 0, 0, 0, 'veteran', () => {})
  actor.vz = -3.55
  actor.impulse(Math.PI, 4.13, 0.72, 'cut')
  actor.die('cut')
  const view = createFighter('guard')
  const head = view.root.getObjectByName('head')!
  try {
    // By the first replay frame the match's velocity contains knockback.
    actor.vz = 1.2
    actor.elapsed = 0.34
    view.update(actor, STEP, 1.34)
    assert.ok(head.position.z < -0.2, 'late knockback replaced the incoming stride')
    assert.ok(head.position.y > 0.4 && head.position.y < 1.44)
    actor.elapsed = 2
    view.update(actor, STEP, 3)
    const rest = head.position.clone()
    assert.ok(rest.y >= 0.14 && rest.y < 0.3)
    assert.ok(view.bladeTip.getWorldPosition(new Vector3()).y < 0.025)
    actor.elapsed = 5
    view.update(actor, STEP, 6)
    assert.deepEqual(head.position, rest)
  } finally {
    view.dispose()
  }
})

test('opposite cuts turn across the victim, a sweep takes the hips, an overhead compresses', () => {
  function response(attack: Attack) {
    const { j, fall } = trial({ attack })
    const head = j.head.position.clone(), hips = j.hips.position.clone()
    fall.update(0.19)
    return { high: j.head.position.clone().sub(head), low: j.hips.position.clone().sub(hips) }
  }
  const cut = response('cut'), back = response('backcut'), thrust = response('thrust')
  assert.ok(cut.high.x > thrust.high.x + 0.055 && back.high.x < thrust.high.x - 0.055)
  assert.ok(thrust.high.z > cut.high.z)
  const sweep = response('sweep')
  assert.ok(sweep.low.x > sweep.high.x && sweep.low.x > cut.low.x + 0.045)
  assert.ok(response('overhead').high.y < response('rise').high.y - 0.04)
})

test('the checking fingers release, then relax while the blade leaves the fist and lies flat', () => {
  for (const kind of ['guard', 'rider', 'heavy', 'captain'] as const) {
    const { j, fall, tip } = trial({ kind, attack: 'collar' })
    const curl = j.littleL.rotation.x
    fall.update(0.18)
    const open = j.littleL.rotation.x
    assert.ok(open > curl + 0.07)
    assert.ok(j.handR.position.distanceTo(j.weapon.position) > 0.07)
    fall.update(1.95)
    assert.ok(j.littleL.rotation.x < open - 0.08)
    assert.ok(tip().y >= 0 && tip().y < 0.025, kind + ' point ' + tip().y)
    assert.ok(j.weapon.position.y > 0 && j.weapon.position.y < 0.04)
    assert.ok(Math.abs(new Vector3(1, 0, 0).applyQuaternion(j.weapon.quaternion).y) > 0.98,
      kind + ' balanced on its edge')
  }
})

test('runners buckle at the knee, a retreat lands on the hips, and the head follows the shoulders', () => {
  for (const vz of [-3.55, 3]) {
    const { j, fall } = trial({ attack: vz < 0 ? 'cut' : 'thrust', vz, pose: { vz } })
    let knee = Infinity, hips = Infinity, shoulder = Infinity, head = Infinity
    for (let tick = 1; tick <= 150; tick++) {
      fall.update(tick * STEP)
      if (Math.min(j.shinL.position.y, j.shinR.position.y) < 0.14) knee = Math.min(knee, tick)
      if (j.hips.position.y < 0.2) hips = Math.min(hips, tick)
      if (Math.min(j.upperL.position.y, j.upperR.position.y) < 0.16) shoulder = Math.min(shoulder, tick)
      if (j.head.position.y < 0.21) head = Math.min(head, tick)
    }
    const order = [vz, knee, hips, shoulder, head].join(' ')
    assert.ok(vz < 0 ? knee < hips : hips < knee, order)
    assert.ok(hips < shoulder && shoulder <= head && head <= 150, order)
    assert.ok(j.head.position.z * vz > 0, order)
  }
})

test('a moving, unbalanced or partly rotated body stays connected and settles without flips', () => {
  const trials: Trial[] = [
    { attack: 'cut' },
    { attack: 'thrust', vx: 3.1, pose: { vx: 3.1 }, angle: -Math.PI / 2 },
    { attack: 'heavy', vz: -7, pose: { vz: -7, sprinting: true }, power: 1 },
    { attack: 'sweep', vz: -5.1, pose: { action: 'attack', attack: 'thrust', phase: 'active', phaseT: 0.45 } },
    { attack: 'overhead', vx: -1.3, vz: 1.6, pose: { action: 'stagger', progress: 0.24 }, power: 1 },
    { attack: 'reverse', pose: { action: 'attack', attack: 'kick', phase: 'active', phaseT: 0.45 } },
    { attack: 'rise', pose: { action: 'roll', progress: 0.72, moveYaw: 1.7 }, power: 1 },
    { kind: 'rider', attack: 'kick', pose: { action: 'attack', attack: 'rise', phase: 'windup', phaseT: 0.64 } },
    { kind: 'captain', pose: { action: 'attack', attack: 'heavy', phase: 'active', phaseT: 0.35 } },
  ]
  for (const spec of trials) {
    const { j, fall, bones, tip, snapshot } = trial(spec)
    const last = bones.map(b => b.quaternion.clone())
    const hips = j.hips.position.clone(), start = j.head.position.y
    for (let tick = 1; tick <= 240; tick++) {
      fall.update(tick * STEP)
      const label = [spec.attack ?? 'fallback', tick].join(' ')
      assert.ok(j.head.position.y <= start + 0.09 && j.hips.position.distanceTo(hips) < 2, label)
      assert.ok(tip().y >= 0, label + ' buried point')
      for (let i = 0; i < bones.length; i++) {
        const b = bones[i]
        assert.ok(last[i].angleTo(b.quaternion) < 0.48, label + ' flipped ' + b.name)
        last[i].copy(b.quaternion)
      }
      for (const s of ['L', 'R'] as const) {
        const thigh = j[`thigh${s}`].position.distanceTo(j[`shin${s}`].position)
        const forearm = j[`lower${s}`].position.distanceTo(j[`wrist${s}`].position)
        assert.ok(thigh > 0.39 && thigh < 0.51 && forearm > 0.235 && forearm < 0.32, label + s)
      }
    }
    assert.ok(j.head.position.y >= 0.14 && j.head.position.y < 0.29 && j.hips.position.y < 0.24)
    assert.ok(Math.max(j.footL.position.y, j.footR.position.y) < 0.23 && tip().y < 0.03)
    const rest = snapshot()
    fall.update(15)
    assert.deepEqual(snapshot(), rest)
  }
})
