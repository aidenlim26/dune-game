import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { Quaternion, SkinnedMesh, Vector3 } from 'three'
import { Fighter } from '../src/combat/fighter.ts'
import { MOVES } from '../src/combat/moves.ts'
import { BLADE, BLADE_ROOT } from '../src/combat/path.ts'
import { createFighter } from '../src/fighters/index.ts'
import { digits } from '../src/fighters/digits.ts'
import { ankleY } from '../src/fighters/kinematics.ts'
import { STEP, type Kind } from '../src/shared.ts'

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
    const { actor, view, pose } = rig(kind)
    try {
      for (const attack of ['cut', 'backcut', 'heavy', 'thrust', 'overhead', 'rise'] as const) {
        const move = MOVES[attack]
        actor.action = 'attack'
        actor.attack = attack
        actor.phase = 'active'
        actor.phaseT = move.sweep ? 0.42 : 0.45
        pose(0.25)
        const tip = view.bladeTip.getWorldPosition(new Vector3())
        const diagnostic = [kind, attack, ...tip.toArray()].join(' ')
        assert.ok(Math.abs(tip.z + move.reach) < 0.032, diagnostic)
        assert.ok(Math.abs(tip.x) < 0.075, diagnostic)
        assert.ok(tip.y > 1.03 && tip.y < 1.54, diagnostic)
      }
    } finally {
      view.dispose()
    }
  }
})

test('stationary strikes transfer support one foot at a time without flipping the elbow', () => {
  for (const attack of ['cut', 'backcut', 'heavy', 'thrust', 'overhead', 'kick', 'charge'] as const) {
    const { actor, view, bone, advance } = rig()
    try {
      const limbs = ['upperL', 'lowerL', 'upperR', 'lowerR'].map(bone)
      const last = limbs.map(b => b.quaternion.clone())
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

test('one roll completes exactly one rotation including the return to idle', () => {
  for (const heading of [0, Math.PI / 2, -Math.PI / 4, Math.PI]) {
    const { actor, view, mesh, advance, bone } = rig()
    try {
      const previous = new Quaternion()
      let travel = 0
      actor.roll(heading)
      for (let frame = 0; frame < 93; frame++) {
        advance()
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
