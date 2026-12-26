import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { Quaternion, SkinnedMesh, Vector3 } from 'three'
import { Fighter } from '../src/combat/fighter.ts'
import { MOVES } from '../src/combat/moves.ts'
import { BLADE, BLADE_ROOT, bladePose } from '../src/combat/path.ts'
import { createFighter } from '../src/fighters/index.ts'
import { digits } from '../src/fighters/digits.ts'
import { ankleY } from '../src/fighters/kinematics.ts'
import { STEP, type Attack, type Kind } from '../src/shared.ts'

// Keep the shared garment buffers alive while giving every trial fresh
// joints, action timing and stance history.
const warm = createFighter('rider')
after(() => warm.dispose())

function rig(kind: Kind = 'rider') {
  const actor = new Fighter(0, kind, 0, 0, 0, 'veteran', () => {})
  const view = createFighter(kind)
  const mesh = view.root.children[0]
  assert.ok(mesh instanceof SkinnedMesh)
  let time = 0
  function pose(dt = STEP) {
    time += dt
    view.root.position.set(actor.x, 0, actor.z)
    view.root.rotation.y = actor.yaw
    view.update(actor, dt, time)
    view.root.updateMatrixWorld(true)
  }
  function advance(held = false) {
    actor.begin(STEP, held, true)
    actor.integrate(STEP)
    actor.measure(STEP)
    pose()
  }
  const bone = (name: string) => mesh.skeleton.getBoneByName(name)!
  pose()
  return { actor, view, mesh, bone, pose, advance }
}

test('the tip reaches the simulated contact line for every weapon and swing direction', () => {
  for (const kind of ['rider', 'guard', 'heavy', 'captain'] as const) {
    const { actor, view, pose, bone } = rig(kind)
    try {
      for (const attack of ['cut', 'backcut', 'heavy', 'thrust', 'overhead', 'rise', 'sweep', 'reverse', 'collar'] as const) {
        const move = MOVES[attack]
        actor.action = 'attack'
        actor.attack = attack
        actor.phase = 'active'
        for (const t of [0, 0.09, 0.19, 0.29, 0.4, 0.51, 0.62, 0.81, 0.94, 1]) {
          actor.phaseT = t
          pose()
          const { x, y, z } = bladePose(attack, t, BLADE[kind].length)
          const gap = bone('handR').position.distanceTo(new Vector3(x, y, z))
          assert.ok(gap < 0.002, `${kind} ${attack} at ${t} missed its grip target by ${gap} m`)
        }
        actor.phaseT = move.sweep ? 0.42 : 0.45
        pose(0.25)
        const tip = view.bladeTip.getWorldPosition(new Vector3())
        const diagnostic = [kind, attack, ...tip.toArray()].join(' ')
        assert.ok(Math.abs(tip.z + move.reach) < 0.032, diagnostic)
        assert.ok(Math.abs(tip.x) < 0.075, diagnostic)
        const low = attack === 'sweep' ? 0.847 : attack === 'collar' ? 1.413 : 1.01
        const high = attack === 'sweep' ? 1.055 : attack === 'collar' ? 1.63 : 1.54
        assert.ok(tip.y > low && tip.y < high, diagnostic)
      }
    } finally {
      view.dispose()
    }
  }
})

test('stationary strikes transfer support one foot at a time without flipping the elbow', () => {
  for (const attack of ['cut', 'backcut', 'heavy', 'thrust', 'overhead', 'kick', 'charge', 'sweep', 'reverse', 'collar'] as const) {
    const { actor, view, bone, advance } = rig()
    try {
      const limbs = ['upperL', 'lowerL', 'upperR', 'lowerR'].map(bone)
      const last = limbs.map(b => b.quaternion.clone())
      const hands = ['R', 'L'].map(side => ({
        wrist: bone('wrist' + side), elbow: bone('lower' + side), fist: bone('hand' + side),
      }))
      if (attack === 'charge') {
        actor.strike('cut')
        actor.strike('cut', { holdCut: true })
        assert.equal(actor.attack, 'backcut')
      } else actor.strike(attack)
      let charged = false
      for (let frame = 0; frame < 160; frame++) {
        advance(attack === 'charge')
        charged ||= actor.attack === 'heavy'
        const low = Math.min(bone('footL').position.y, bone('footR').position.y)
        assert.ok(low <= ankleY + 0.005, attack + ' lost support on frame ' + frame)
        for (const { wrist, elbow, fist } of hands) {
          const forearm = wrist.position.clone().sub(elbow.position)
          const hand = fist.position.clone().sub(wrist.position)
          assert.ok(forearm.angleTo(hand) < Math.PI / 2,
            `${attack} folded ${wrist.name} back on frame ${frame}`)
        }
        for (let i = 0; i < limbs.length; i++) {
          const joint = limbs[i]
          assert.ok(last[i].angleTo(joint.quaternion) < 0.88, [attack, joint.name, frame].join(' '))
          last[i].copy(joint.quaternion)
        }
      }
      if (attack === 'charge') assert.ok(charged)
    } finally {
      view.dispose()
    }
  }
})

test('the draw cut reverses the hilt inside a closed hand and recovers the normal grip', () => {
  const { actor, bone, view, advance } = rig()
  try {
    actor.strike('reverse')
    const hand = bone('handR'), weapon = bone('weapon')
    const last = hand.quaternion.clone()
    let release = 0
    for (let i = 0; i < 84; i++) {
      advance()
      assert.ok(hand.position.distanceTo(weapon.position) < 0.0001)
      assert.ok(last.angleTo(hand.quaternion) < 0.84, 'abrupt regrip on frame ' + i)
      last.copy(hand.quaternion)
      if (actor.phase !== 'active') continue
      const palm = new Vector3(0, 1, 0).applyQuaternion(hand.quaternion)
      const blade = new Vector3(0, 1, 0).applyQuaternion(weapon.quaternion)
      assert.ok(blade.y < -0.55 && palm.dot(blade) < -0.995)
      release++
    }
    assert.ok(release > 8)
    assert.equal(actor.action, 'idle')
    const palm = new Vector3(0, 1, 0).applyQuaternion(hand.quaternion)
    const blade = new Vector3(0, 1, 0).applyQuaternion(weapon.quaternion)
    assert.ok(palm.dot(blade) > 0.999, 'did not return to a forward grip')
  } finally {
    view.dispose()
  }
})

test('one roll completes exactly one rotation including the return to idle', () => {
  for (let i = 0; i < 16; i++) {
    const heading = i * Math.PI / 8
    const { actor, view, mesh, advance, bone } = rig()
    try {
      const previous = new Quaternion()
      let travel = 0
      actor.roll(heading)
      for (let frame = 0; frame < 93; frame++) {
        advance()
        assert.ok(view.bladeTip.getWorldPosition(new Vector3()).y > 0,
          'blade entered sand during roll at ' + heading + ' on frame ' + frame)
        travel += previous.angleTo(mesh.quaternion)
        previous.copy(mesh.quaternion)
      }
      assert.equal(actor.action, 'idle')
      assert.ok(Math.abs(travel - 2 * Math.PI) < 0.015, 'unexpected roll distance ' + travel)
      assert.ok(bone('head').getWorldPosition(new Vector3()).y > 1.5)
    } finally {
      view.dispose()
    }
  }
})

test('a quick pivot plants one shoe, turns the head first and crosses the yaw seam cleanly', () => {
  const { actor, view, bone, pose } = rig()
  try {
    let lifted = false
    for (let i = 0; i < 80; i++) {
      actor.yaw = Math.min(i / 41, 1) * (Math.PI + 0.1)
      if (actor.yaw > Math.PI) actor.yaw -= Math.PI * 2
      const head = bone('head').getWorldQuaternion(new Quaternion())
      pose()
      const heights = [bone('footL').position.y, bone('footR').position.y]
      assert.ok(Math.min(...heights) <= ankleY + 0.001)
      lifted ||= Math.max(...heights) > ankleY + 0.019
      assert.ok(head.angleTo(bone('head').getWorldQuaternion(new Quaternion())) < 0.14)
      if (i === 15) assert.ok(bone('head').rotation.y > bone('chest').rotation.y)
    }
    assert.ok(lifted)
  } finally {
    view.dispose()
  }
})

test('a raised guard presents the curved part of the blade at the forecast contact', () => {
  const { actor, view, pose } = rig()
  try {
    actor.guard(true)
    for (const x of [-0.23, 0.021, 0.236]) {
      const point = new Vector3(x, 1.314 + x * 0.35, -0.612)
      actor.guardIntercept = { ...point, attack: x > 0.1 ? 'backcut' : 'cut', timeToImpact: 0 }
      pose(0.128)
      const local = view.bladeTip.parent!.worldToLocal(point)
      const blade = BLADE.rider
      const t = (local.y - BLADE_ROOT) / (blade.length - BLADE_ROOT)
      const spine = blade.point * t ** 3 - blade.bend * Math.sin(t * Math.PI)
      assert.ok(t > 0 && t < 1)
      assert.ok(Math.hypot(local.x, local.z - spine) < 0.005)
    }
  } finally {
    view.dispose()
  }
})

test('an impact follows its side and height, then returns to a stable stance', () => {
  function react(attack: Attack, yaw = Math.PI) {
    const { actor, view, bone, advance, pose } = rig()
    try {
      const head = bone('head')
      const before = head.position.clone()
      actor.impulse(yaw, 0, 0.72, attack)
      actor.stagger(0.24)
      pose(0)
      assert.ok(before.distanceTo(head.position) < 0.001, 'moved before hit stop ended')
      for (let i = 0; i < 10; i++) advance()
      const result = { x: head.position.x, pitch: head.rotation.x, turn: head.rotation.y }
      for (let i = 0; i < 52; i++) advance()
      assert.equal(actor.action, 'idle')
      assert.ok(before.distanceTo(head.position) < 0.035, 'failed to recover from ' + attack)
      return result
    } finally {
      view.dispose()
    }
  }
  assert.ok(react('cut').turn < react('backcut').turn - 0.23, 'blade direction should turn the head')
  assert.ok(react('collar').pitch > react('sweep').pitch + 0.2, 'head should lift on a high cut')
  assert.ok(react('thrust', -Math.PI / 2).x > 0.15, 'rightward knockback')
  assert.ok(react('thrust', Math.PI / 2).x < -0.15, 'leftward knockback')
})

test('the buried rider emerges into a rising cut, then falls from the live pose and settles', () => {
  const { actor, view, advance, bone, pose } = rig()
  try {
    actor.burrow(-0.585, 4.1, 0.3)
    for (let i = 0; i < 53; i++) advance()
    const head = () => bone('head').getWorldPosition(new Vector3())
    assert.ok(head().y < 0)
    for (let i = 0; i < 54; i++) advance()
    assert.equal(actor.attack, 'rise')
    assert.equal(actor.phase, 'active')
    assert.ok(head().y > 1.17)
    const start = head()
    actor.impulse(Math.PI, 0, 0.95)
    actor.die()
    pose(0)
    assert.ok(head().distanceTo(start) < 0.005)
    for (let i = 0; i < 245; i++) advance()
    const end = head()
    assert.ok(end.y >= 0.125 && end.y < 0.35)
    assert.ok(view.bladeTip.getWorldPosition(new Vector3()).y < 0.12)
    for (let i = 0; i < 24; i++) advance()
    assert.ok(head().distanceTo(end) < 0.0001)
  } finally {
    view.dispose()
  }
})

test('first-person indices contain only arms and weapon and keep the ready blade in front', () => {
  const { view } = rig()
  try {
    const mesh = view.viewModel?.children[0]
    assert.ok(mesh instanceof SkinnedMesh)
    const indices = mesh.geometry.index!
    const joints = mesh.geometry.getAttribute('skinIndex')
    const used = new Set<number>()
    for (let i = 0; i < indices.count; i++) used.add(joints.getX(indices.getX(i)))
    const allowed = new Set<string>(['weapon', 'upperL', 'upperR', 'lowerL', 'lowerR',
      'wristL', 'wristR', 'handL', 'handR', ...digits])
    for (const joint of used) assert.ok(allowed.has(mesh.skeleton.bones[joint].name))
    const tip = view.viewTip!.getWorldPosition(new Vector3())
    const hilt = view.viewBase!.getWorldPosition(new Vector3())
    assert.ok(tip.z < hilt.z && hilt.z < -0.25)
    assert.ok(tip.y > hilt.y && tip.x < hilt.x)
  } finally {
    view.dispose()
  }
})
