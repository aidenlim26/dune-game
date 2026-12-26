import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, MeshStandardMaterial, Quaternion, Vector3, type SkinnedMesh } from 'three'
import { createFighter } from '../../src/fighters/index.ts'
import { STEP } from '../../src/shared.ts'
import { record } from '../poses/timeline.ts'
import { drape, DrapeMotion } from '../../src/fighters/drape.ts'
import { lengths } from '../../src/fighters/mantle.ts'
import { dress, Tailor } from '../../src/fighters/tailor.ts'

function pattern(kind: Parameters<typeof drape>[1]) {
  const g = new Tailor()
  drape(g, kind)
  return g.build()
}

test('mantles stay on their own six-joint chains, out of the first-person arms', () => {
  for (const kind of ['rider', 'captain', 'guard', 'heavy'] as const) {
    const { geometry, armIndices } = pattern(kind)
    assert.equal(armIndices.length, 0)
    if (kind === 'guard' || kind === 'captain') {
      assert.equal(geometry.index!.count, 0)
      continue
    }
    const rig = dress(geometry, new MeshStandardMaterial())
    const { position, skinIndex, skinWeight } = geometry.attributes
    for (const attr of Object.values(geometry.attributes)) assert.ok(attr.array.every(Number.isFinite))
    for (let i = 0; i < position.count; i++) {
      const name = rig.mesh.skeleton.bones[skinIndex.getX(i)].name
      assert.match(name, /^(cloth|tail)[0-5]$/)
      const w = skinWeight.getY(i)
      assert.ok(w >= 0 && w <= 1 && Math.abs(w + skinWeight.getX(i) - 1) < 1e-6)
      if (w > 0) {
        const next = rig.mesh.skeleton.bones[skinIndex.getY(i)].name
        assert.equal(name.slice(0, -1), next.slice(0, -1))
        assert.equal(skinIndex.getY(i), skinIndex.getX(i) + 1)
      }
    }
  }
})

test('both attachment rows follow the chest through running, turning and tucking', () => {
  const { geometry } = pattern('rider')
  const { joint, mesh } = dress(geometry, new MeshStandardMaterial())
  const fabric = new DrapeMotion()
  const base = [joint.cloth0, joint.tail0]
  fabric.update({ joint, mesh }, 0, 0, 0, 0, 0, 0)
  const rest = base.map(bone => bone.position.clone())
  const inverse = new Quaternion()
  const point = new Vector3()
  for (let i = 1; i <= 120; i++) {
    const t = i / 120
    const tuck = Math.max(0, Math.sin((t - 0.5) * 2 * Math.PI))
    joint.chest.rotation.set(-0.14 - tuck, 1.44 * Math.sin(t * 10), t * 0.25, 'YXZ')
    joint.chest.position.set(t * 0.09, 1 - tuck * 0.55, 0.03)
    fabric.update({ joint, mesh }, t, 1 / 120, t < 0.45 ? 7.2 : 0, t < 0.25 ? -6 : 4, 9, tuck)
    inverse.copy(joint.chest.quaternion).invert()
    for (const [j, bone] of base.entries()) {
      point.copy(bone.position).sub(joint.chest.position).applyQuaternion(inverse)
      assert.ok(point.distanceTo(rest[j]) < 1e-6)
      assert.ok(bone.quaternion.angleTo(joint.chest.quaternion) < 1e-6, bone.name + ' lost the chest rotation')
    }
    for (const bone of mesh.skeleton.bones) {
      assert.ok(Number.isFinite(bone.position.lengthSq()) && Math.abs(bone.quaternion.lengthSq() - 1) < 1e-6)
    }
  }
})

test('the cloak clears the ribs and belt, curls on evasion and recovers without snapping', () => {
  const fighter = createFighter('rider')
  const mesh = fighter.root.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh
  const { position, skinIndex } = mesh.geometry.attributes
  const chest = mesh.skeleton.getBoneByName('chest')!
  const hips = mesh.skeleton.getBoneByName('hips')!
  const hem = mesh.skeleton.getBoneByName('cloth5')!
  const wrap = mesh.skeleton.getBoneByName('tail5')!
  const previous = new Vector3()
  const chestFrame = new Matrix4(), hipFrame = new Matrix4()
  const cloth = []
  for (let i = 0; i < position.count; i++) {
    if (/^(cloth|tail)/.test(mesh.skeleton.bones[skinIndex.getX(i)].name)) cloth.push(i)
  }
  assert.ok(cloth.length > 0)
  const p = new Vector3(), q = new Vector3()
  try {
    let tick = 0
    for (const clip of ['cut', 'backcut', 'roll', 'emerge', 'flurry', 'charge'] as const) {
      const { frames } = record('rider', clip)
      for (const [frame, actor] of frames.entries()) {
        fighter.update(actor, STEP, tick++ * STEP)
        p.set(0, -lengths.cloth, 0).applyQuaternion(hem.quaternion).add(hem.position)
        if (frame && actor.phase === 'recover') {
          assert.ok(p.distanceTo(previous) < 0.05, clip + ' hem snapped during recovery at ' + frame)
        }
        previous.copy(p)
        if ((actor.action === 'roll' || actor.action === 'burrow') && actor.progress > 0.3 && actor.progress < 0.7) {
          q.set(0, -lengths.tail, 0).applyQuaternion(wrap.quaternion).add(wrap.position)
          assert.ok(p.z - hips.position.z < 0.32 && q.z - hips.position.z < 0.32,
            clip + ' left a straight panel sticking out behind the hips at ' + frame)
        }
        if (frame % 6) continue
        fighter.root.updateMatrixWorld()
        chestFrame.copy(chest.matrixWorld).invert().multiply(mesh.matrixWorld)
        hipFrame.copy(hips.matrixWorld).invert().multiply(mesh.matrixWorld)
        // Conservative ellipses inside the torso and belt, sampled at 20 Hz.
        for (const i of cloth) {
          mesh.applyBoneTransform(i, p.fromBufferAttribute(position, i))
          q.copy(p).applyMatrix4(chestFrame)
          if (q.y < 0.35 && q.y > 0.05 && (q.x / 0.184) ** 2 + (q.z / 0.134) ** 2 < 1) {
            assert.fail(clip + ' frame ' + frame + ' enters the rib cage')
          }
          q.copy(p).applyMatrix4(hipFrame)
          if (q.y < 0.125 && q.y > -0.032 && (q.x / 0.212) ** 2 + (q.z / 0.164) ** 2 < 1) {
            assert.fail(clip + ' frame ' + frame + ' enters the belt')
          }
        }
      }
    }
  } finally {
    fighter.dispose()
  }
})
