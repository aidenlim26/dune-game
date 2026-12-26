import assert from 'node:assert/strict'
import test from 'node:test'
import { Bone, Group, InstancedMesh, Matrix4, Scene, Vector3 } from 'three'
import { Fighter } from '../src/combat/fighter.ts'
import { createFighter } from '../src/fighters/index.ts'
import { ankleY } from '../src/fighters/kinematics.ts'
import { createGrounding } from '../src/play/grounding.ts'
import { STEP } from '../src/shared.ts'

function fixture() {
  const scene = new Scene(), contact = createGrounding(scene)
  const mesh = scene.getObjectByName('Contact shadows')
  assert.ok(mesh instanceof InstancedMesh)
  const frame = (...roots: Group[]) => {
    contact.begin()
    for (const root of roots) {
      root.updateMatrixWorld()
      contact.add({ root })
    }
    contact.flush()
    return Array.from({ length: mesh.count }, (_, i) => {
      const matrix = new Matrix4()
      mesh.getMatrixAt(i, matrix)
      assert.ok(matrix.elements.every(Number.isFinite) && matrix.determinant() > 0)
      const centre = new Vector3().setFromMatrixPosition(matrix)
      const long = new Vector3().setFromMatrixColumn(matrix, 2)
      const width = new Vector3().setFromMatrixColumn(matrix, 0).length()
      assert.ok(centre.y > 0 && centre.y <= .0051 && long.y === 0)
      const alpha = mesh.geometry.getAttribute('color')?.getW(i) ?? 1
      assert.ok(alpha > 0 && alpha <= 1)
      return { centre, long, width, alpha }
    })
  }
  return { scene, mesh, contact, frame }
}

function single(name: string) {
  const root = new Group(), joint = new Bone()
  joint.name = name
  root.add(joint)
  return { root, joint }
}

test('a planted tread stays aligned through a half-turn and follows a new step immediately', t => {
  const { frame, contact } = fixture()
  t.after(contact.dispose)
  const { root, joint } = single('footR')
  joint.position.y = ankleY
  joint.rotation.y = -0.41
  const [first] = frame(root)
  const tread = new Vector3(0, 0, -.075).applyMatrix4(joint.matrixWorld)
  assert.ok(Math.hypot(first.centre.x - tread.x, first.centre.z - tread.z) < .006)
  const along = new Vector3(0, 0, 1).transformDirection(joint.matrixWorld)
  assert.ok(Math.abs(first.long.clone().normalize().dot(along)) > .999)
  root.rotation.y = Math.PI
  joint.rotation.y -= Math.PI
  const [pivot] = frame(root)
  assert.ok(pivot.centre.distanceTo(first.centre) < 1e-5 && pivot.long.distanceTo(first.long) < 1e-5)
  root.position.set(-2, 0, 4)
  const [step] = frame(root)
  assert.ok(step.centre.distanceTo(first.centre.add(root.position)) < 1e-5)
})

test('weight transfers to the lower tread and the projection rounds off during inversion', t => {
  const { frame, contact } = fixture()
  t.after(contact.dispose)
  const { root, joint } = single('footL')
  joint.position.y = ankleY
  const [flat] = frame(root)
  for (const pitch of [-.65, .65]) {
    joint.rotation.x = pitch
    joint.position.y = ankleY * Math.cos(pitch) + (pitch < 0 ? -.221 : .077) * Math.sin(pitch)
    const [rock] = frame(root)
    const middle = new Vector3(0, -.03, -.075).applyMatrix4(joint.matrixWorld)
    assert.ok((rock.centre.z - middle.z) * Math.sign(pitch) > .025)
    assert.ok(rock.alpha < flat.alpha && rock.long.length() < flat.long.length())
  }
  joint.rotation.x = Math.PI / 2
  joint.position.y = ankleY
  const [up] = frame(root)
  assert.ok(Math.abs(up.long.length() - up.width) < .01)
})

test('lifting and burying the same boot fade opacity without a shrinking dark pinprick', t => {
  const { frame, contact } = fixture()
  t.after(contact.dispose)
  const { root, joint } = single('footR')
  joint.position.y = ankleY
  const [plant] = frame(root)
  for (const sign of [-1, 1]) {
    let prev = plant.alpha
    for (let n = 1; n <= 90; n++) {
      root.position.y = sign * n * .005
      const [patch] = frame(root)
      const alpha = patch?.alpha ?? 0
      assert.ok(alpha <= prev && prev - alpha < .13, 'abrupt change at ' + root.position.y)
      if (patch) assert.ok(patch.width >= plant.width * .95)
      prev = alpha
    }
    assert.equal(prev, 0)
  }
})

test('bindings belong to each root and only the first frame needs a rig search', t => {
  const { frame, contact, scene, mesh } = fixture()
  const a = single('footR'), b = single('footR')
  a.joint.position.set(1, ankleY, 0)
  b.joint.position.set(-1, ankleY, 0)
  frame(a.root)
  const search = t.mock.method(a.root, 'getObjectByName')
  const walk = t.mock.method(a.root, 'traverse')
  const [left, right] = frame(b.root, a.root)
  assert.ok(left.centre.x < -.99 && right.centre.x > .99)
  assert.equal(search.mock.callCount() + walk.mock.callCount(), 0)
  assert.equal(scene.children.length, 1)
  assert.equal(frame().length, 0)
  assert.equal(mesh.count, 0)
  contact.dispose()
  assert.equal(scene.children.length, 0)
})

test('a sprint and sharp reversal keep the darkest patches on the current planted soles', t => {
  const { frame, contact } = fixture()
  const actor = new Fighter(0, 'rider', 0, 0, 0, 'veteran', () => {})
  const view = createFighter('rider')
  t.after(() => { view.dispose(); contact.dispose() })
  const feet = ['footL', 'footR'].map(name => view.root.getObjectByName(name)!)
  let plants = 0, airborne = 0
  for (let i = 0; i < 90; i++) {
    const dt = 1 / 60
    actor.yaw = i < 45 ? 0 : Math.PI
    actor.sprinting = true
    actor.vz = i < 45 ? -7.15 : 7.15
    actor.z += actor.vz * dt
    view.root.position.z = actor.z
    view.root.rotation.y = actor.yaw
    view.update(actor, dt, i * dt)
    const shadows = frame(view.root)
    for (const foot of feet) {
      const sole = new Vector3(0, -ankleY, -.075).applyMatrix4(foot.matrixWorld)
      const near = shadows.filter(s => Math.hypot(s.centre.x - sole.x, s.centre.z - sole.z) < .01)
      if (Math.abs(sole.y) < 1e-5) {
        plants++
        assert.ok(near.some(s => s.alpha > .85), 'missed plant at frame ' + i)
      } else if (sole.y > .23) {
        airborne++
        assert.ok(near.every(s => s.alpha < .5), 'dark airborne patch at frame ' + i)
      }
    }
  }
  assert.ok(plants > 20 && airborne > 20)
})

test('a real roll transfers support to the upper body, then a fallen chest rests between hips and head', t => {
  const { frame, contact } = fixture()
  const actor = new Fighter(0, 'rider', 0, 0, 0, 'veteran', () => {})
  const view = createFighter('rider')
  t.after(() => { view.dispose(); contact.dispose() })
  let time = 0
  function step() {
    actor.begin(STEP, false, true)
    actor.integrate(STEP)
    actor.measure(STEP)
    view.root.position.set(actor.x, 0, actor.z)
    view.root.rotation.y = actor.yaw
    time += STEP
    view.update(actor, STEP, time)
    return frame(view.root)
  }
  step()
  actor.roll(1.2)
  const head = view.root.getObjectByName('head')!
  let inverted = 0
  for (let i = 0; i < 93; i++) {
    const patches = step()
    assert.ok(patches.length > 0, 'lost contact on roll frame ' + i)
    const p = new Vector3().setFromMatrixPosition(head.matrixWorld)
    if (p.y < .22) {
      inverted++
      assert.ok(patches.some(s => Math.hypot(s.centre.x - p.x, s.centre.z - p.z) < .01))
    }
  }
  assert.ok(inverted > 0)
  actor.impulse(-.9, 0, .95)
  actor.die()
  for (let i = 0; i < 245; i++) step()
  const patches = step()
  const chest = view.root.getObjectByName('chest')!
  const torso = new Vector3(0, .238, 0).applyMatrix4(chest.matrixWorld)
  assert.ok(patches.some(p => p.width > .65 && Math.hypot(p.centre.x - torso.x, p.centre.z - torso.z) < .07))
  assert.ok(patches.length > 5, 'missing low limb contacts')
  view.root.position.y = -.86
  assert.equal(frame(view.root).length, 0)
})
