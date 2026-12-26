import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { PerspectiveCamera, SkinnedMesh, Vector3 } from 'three'
import { Fighter } from '../src/combat/fighter.ts'
import { MOVES } from '../src/combat/moves.ts'
import { BLADE, BLADE_ROOT } from '../src/combat/path.ts'
import { createFighter } from '../src/fighters/index.ts'
import { STEP, type Attack } from '../src/shared.ts'

const cache = createFighter('rider')
after(() => cache.dispose())
const cuts = ['cut', 'backcut', 'sweep', 'collar', 'reverse', 'heavy', 'rise'] as const
const attacks: Attack[] = [...cuts, 'overhead', 'thrust', 'kick']
const project = (p: Vector3) => [0.5 - 0.5 * p.x / p.z / 1.245, 0.5 + 0.5 * p.y / p.z / 0.7002]

function setup() {
  const rider = new Fighter(0, 'rider', 0, 0, 0, 'veteran', () => {})
  const model = createFighter('rider')
  const mesh = model.viewModel!.children[0]
  assert.ok(mesh instanceof SkinnedMesh)
  const bone = (name: string) => mesh.skeleton.getBoneByName(name)!
  const point = (name: string) => bone(name).getWorldPosition(new Vector3())
  let time = 0
  function update(dt = STEP) {
    model.update(rider, dt, time += dt)
    model.viewModel!.updateMatrixWorld(true)
    return model.viewTip!.getWorldPosition(new Vector3())
  }
  function step(held = false, vz = 0) {
    rider.begin(STEP, held, true)
    rider.velocity(0, vz)
    rider.integrate(STEP)
    rider.measure(STEP)
    return update()
  }
  update()
  return { rider, model, bone, point, update, step }
}

test('the blade crosses the aim line once, on the combat clock, with a distinct high and low cut', () => {
  const { rider, model, update } = setup()
  try {
    const height = new Map<Attack, number>()
    for (const attack of [...cuts, 'overhead', 'thrust'] as const) {
      rider.strike(attack)
      rider.phase = 'active'
      const direction = Math.sign(MOVES[attack].sweep)
      let previous = Infinity
      for (let frame = 0; frame <= 100; frame++) {
        rider.phaseT = frame / 100
        const tip = update()
        if (direction) {
          assert.ok(direction * tip.x <= previous + 0.0001, attack + ' reversed at ' + frame)
          previous = direction * tip.x
        }
        if (frame !== (direction ? 42 : 45)) continue
        assert.ok(Math.abs(tip.x) < 0.032, attack + ' misses centre by ' + tip.x)
        assert.ok(tip.z < -0.90, attack + ' falls short')
        height.set(attack, tip.y)
      }
    }
    assert.ok(height.get('collar')! - height.get('sweep')! > 0.20)
  } finally { model.dispose() }
})

test('draw, release and recovery keep a rigid grip and the blade clear of the lens', () => {
  for (const attack of attacks) {
    const { rider, model, step, bone, point } = setup()
    try {
      if (attack === 'rise') rider.burrow(0, 4)
      else rider.strike(attack)
      let released = false
      let last = model.viewTip!.getWorldPosition(new Vector3())
      let previous = point('handR')
      for (let i = 0; i < 192; ++i) {
        const tip = step()
        released ||= rider.phase === 'active' && rider.attack === attack
        const grip = point('handR')
        const diagnostic = [attack, rider.phase, rider.phaseT.toFixed(3)].join(' ')
        assert.ok(grip.distanceTo(point('weapon')) < 1e-6, diagnostic + ' detached grip')
        assert.ok(tip.z < -0.18 && grip.z < -0.25, diagnostic + ' enters the near plane')
        assert.ok(tip.distanceTo(last) < 0.22, diagnostic + ' blade jumps ' + tip.distanceTo(last))
        assert.ok(grip.distanceTo(previous) < 0.082, diagnostic + ' wrist jumps ' + grip.distanceTo(previous))
        assert.ok(bone('weapon').localToWorld(new Vector3(0, -0.137, 0.012)).z < -0.13)
        if (rider.phase === 'windup' && rider.phaseT > 0.85 && attack !== 'rise') {
          const [x, y] = project(grip)
          assert.ok(x > 0.03 && x < 0.96 && y > 0.04 && y < 0.94, diagnostic + ' lost grip ' + [x, y])
        }
        last = tip
        previous = grip
        if (rider.action === 'idle') break
      }
      assert.ok(released, 'missing active frames for ' + attack)
      assert.equal(rider.action, 'idle')
    } finally { model.dispose() }
  }
})

test('held guard leaves a clear sightline, then catches the incoming edge at camera pitch', () => {
  const { rider, model, update, step, bone } = setup()
  const camera = new PerspectiveCamera(70, 16 / 9, 0.025, 550)
  camera.position.set(0, 1.61, -0.045)
  camera.rotation.x = -0.18
  camera.add(model.viewModel!)
  camera.updateMatrixWorld()
  try {
    rider.guard(true)
    for (let i = 0; i < 44; ++i) step()
    const weapon = bone('weapon')
    const blade = BLADE.rider
    for (let i = 0; i <= 24; i++) {
      const t = i / 24
      const local = new Vector3(0, BLADE_ROOT + t * (blade.length - BLADE_ROOT),
        blade.point * t ** 3 - blade.bend * Math.sin(Math.PI * t))
      const p = weapon.localToWorld(local).project(camera)
      assert.ok(Math.abs(p.x) > 0.07 || p.y < -0.11, 'held guard obscures the target')
    }
    for (const x of [-0.23, 0, 0.21]) {
      const target = new Vector3(x, 1.32 + 0.42 * x, -0.65)
      rider.guardIntercept = { ...target, attack: x > 0 ? 'backcut' : 'cut', timeToImpact: 0 }
      update(0.14)
      const p = weapon.worldToLocal(target)
      const t = (p.y - BLADE_ROOT) / (blade.length - BLADE_ROOT)
      const curve = blade.point * t ** 3 - blade.bend * Math.sin(Math.PI * t)
      assert.ok(t > 0 && t < 1)
      assert.ok(Math.hypot(p.x, p.z - curve) < 0.012, 'missed guard ' + x)
    }
  } finally { model.dispose() }
})

test('a block or parry holds the sampled release through hit-stop, then pushes the wrist back', () => {
  for (const parry of [false, true]) {
    const { rider, model, point, step, update } = setup()
    try {
      rider.strike('cut')
      rider.phase = 'active'
      rider.phaseT = 0.39
      const impact = update(0.2)
      const grip = point('handR')
      if (parry) rider.stagger(0.49)
      else rider.deflected = true
      rider.impulse(0, 0.9, parry ? 0.62 : 0.23)
      rider.bladeClash = { attack: 'cut', phaseT: 0.39 }
      for (let frame = 0; frame < 5; frame++) {
        assert.ok(update(0).distanceTo(impact) < 1e-6, 'contact drifts while frozen')
      }
      for (let i = 0; i < 11; i++) step()
      assert.ok(point('handR').z - grip.z > 0.048, 'missing recoil')
    } finally { model.dispose() }
  }
})

test('repeat attacks, guard feints and a charged backcut start at the previous grip', () => {
  const { rider, model, update, step, point } = setup()
  try {
    function continuousStart() {
      const grip = point('handR')
      const tip = model.viewTip!.getWorldPosition(new Vector3())
      update(0)
      assert.ok(grip.distanceTo(point('handR')) < 0.001, 'lost the previous wrist')
      assert.ok(model.viewTip!.getWorldPosition(new Vector3()).distanceTo(tip) < 0.001, 'tip snapped')
    }
    rider.strike('reverse')
    for (let i = 0; i < 60; i++) {
      step()
      if (rider.phase === 'recover' && rider.phaseT >= 0.46) break
    }
    assert.equal(rider.phase, 'recover')
    rider.strike('reverse')
    continuousStart()
    for (let i = 0; i < 8; i++) step()
    rider.guard(true)
    continuousStart()
    for (let i = 0; i < 19; i++) step()
    rider.strike('cut')
    continuousStart()
    for (let i = 0; i < 60; i++) {
      step()
      if (rider.phase === 'recover' && rider.phaseT >= 0.46) break
    }
    rider.strike('cut', { holdCut: true })
    assert.equal(rider.attack, 'backcut')
    continuousStart()
    let tip = model.viewTip!.getWorldPosition(new Vector3())
    for (let i = 0; i < 55; i++) {
      const next = step(true)
      assert.ok(tip.distanceTo(next) < 0.145, 'charged blade reversed too quickly')
      tip = next
    }
    assert.equal(rider.attack, 'heavy')
  } finally { model.dispose() }
})

test('sidesteps move the hands against travel without rotating the view', () => {
  const left = setup(), right = setup()
  try {
    for (const trial of [left, right]) {
      trial.rider.yaw = Math.PI / 2
      for (let i = 0; i < 45; ++i) trial.step(false, trial === right ? -4.25 : 4.25)
      assert.equal(trial.model.viewModel!.quaternion.w, 1)
    }
    for (const hand of ['handR', 'handL']) {
      const difference = left.point(hand).x - right.point(hand).x
      assert.ok(difference > 0.022 && difference < 0.055, hand + ' sideways travel ' + difference)
    }
  } finally {
    left.model.dispose()
    right.model.dispose()
  }
})
