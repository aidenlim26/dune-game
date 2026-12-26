import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BufferGeometry, MeshStandardMaterial, Vector3 } from 'three'
import { DrapeMotion } from '../src/fighters/drape.ts'
import { lengths } from '../src/fighters/mantle.ts'
import { dress, type Rig } from '../src/fighters/tailor.ts'
import { STEP, type Army } from '../src/shared.ts'

function mantle() {
  const rig = dress(new BufferGeometry(), new MeshStandardMaterial())
  rig.joint.chest.position.y = 1.02
  rig.joint.hips.position.y = 0.89
  return { rig, motion: new DrapeMotion() }
}

function tips({ joint }: Rig) {
  return [joint.cloth5, joint.tail5].map((bone, i) =>
    new Vector3(0, -(i ? lengths.tail : lengths.cloth), 0).applyQuaternion(bone.quaternion).add(bone.position))
}

function sample(army: Army | undefined, heading: number, speed = 0) {
  const { rig, motion } = mantle()
  const frames = []
  for (let i = 0; i <= 12 * 60; ++i) {
    motion.setWeather(army, heading)
    motion.update(rig, i / 60, i ? 1 / 60 : 0, speed, 0, 0, 0)
    if (i >= 60) frames.push(tips(rig))
  }
  return frames
}

const mean = (a: number[]) => a.reduce((sum, x) => sum + x, 0) / a.length

test('both free ends follow the foundry flue gas and ash in world -X as the rider turns', () => {
  const desert = sample(undefined, 0)
  assert.deepEqual(sample('guard', 1.2), desert)
  const up = new Vector3(0, 1, 0)
  for (const angle of [0, Math.PI, -Math.PI / 2]) {
    const ash = sample('heavy', angle)
    for (const j of [0, 1]) {
      const drift = ash.map((pair, i) => pair[j].sub(desert[i][j]).applyAxisAngle(up, angle).x)
      assert.ok(mean(drift) < -.09, 'wind turned with the rig')
      assert.ok(Math.max(...drift) - Math.min(...drift) > .07, 'constant lean in place of gusts')
    }
  }
})

test('soaked layers hang lower at speed but still catch distinct gusts at rest', () => {
  const wet = sample('captain', 0), sprint = sample('captain', 0, 7.15), dry = sample('guard', 0, 7.15)
  for (const j of [0, 1]) {
    const height = sprint.map((pair, i) => dry[i][j].y - pair[j].y)
    assert.ok(mean(height) > .055, 'wet panel floats at sprint height')
    const x = wet.map(pair => pair[j].x), z = wet.map(pair => pair[j].z)
    assert.ok(Math.max(...x) - Math.min(...x) > .12, 'gust never takes the hem')
    const crest = wet[z.indexOf(Math.max(...z))][j]
    assert.ok(crest.z > Math.min(...z) + .1 && crest.x < Math.max(...x) - .08,
      'the -X gust must also lift the panel away from the back')
    assert.ok(Math.max(...x.slice(1).map((v, i) => Math.abs(v - x[i]))) < .016, 'hem snaps between frames')
  }
})

test('a wrapped turn is stable across display rates, hit-stop and knockdown', () => {
  function turn(army: Army, stride: number) {
    const { rig, motion } = mantle()
    const path = []
    for (let i = 0; i <= 240; i += stride) {
      const time = i * STEP
      const yaw = 2.8 + Math.min(time, .6) * 16
      motion.setWeather(army, Math.atan2(Math.sin(yaw), Math.cos(yaw)))
      motion.update(rig, time, i ? stride * STEP : 0, 3, 1, time <= .6 ? 16 : 0, i > 180 ? 1 : 0)
      if (i % 4 === 0) path.push(...tips(rig))
      if (i === 120) {
        const before = tips(rig)
        motion.setWeather(army, -2)
        motion.update(rig, time, 0, 0, 0, 0, 1)
        assert.deepEqual(tips(rig), before)
      }
    }
    return path
  }
  for (const army of ['heavy', 'captain'] as const) {
    const reference = turn(army, 1)
    for (const stride of [2, 4]) turn(army, stride).forEach((p, i) => {
      assert.ok(p.distanceTo(reference[i]) < .003, army + ' diverged at sample ' + i)
    })
    assert.deepEqual(reference.slice(-2), turn('guard', 1).slice(-2))
  }
})
