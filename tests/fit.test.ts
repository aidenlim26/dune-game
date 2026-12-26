import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { createFighter } from '../src/fighters/index.ts'
import { ankleY, armRoot, lower, shin, thigh, upper } from '../src/fighters/kinematics.ts'
import type { Rig } from '../src/fighters/tailor.ts'

// Ratios on the supplied straight-on sheet are approximate. The widest part of
// the Enfeil hat is intentionally outside the cranial envelope.
for (const kind of ['rider', 'captain', 'heavy', 'guard'] as const) {
  test(kind + ' has a human silhouette under the armour in the neutral pose', t => {
    const figure = createFighter(kind)
    t.after(figure.dispose)
    const mesh = figure.root.children[0] as Rig['mesh']
    const joint = Object.fromEntries(mesh.skeleton.bones.map(b => [b.name, b])) as Rig['joint']
    const { position, skinIndex } = mesh.geometry.attributes
    const vertex = new Vector3()
    function bounds(part: string, low = -1, high = 1) {
      const limits = new Box3()
      const i = mesh.skeleton.bones.indexOf(joint[part as keyof typeof joint])
      for (let j = 0; j < position.count; j++) {
        if (skinIndex.getX(j) !== i) continue
        vertex.fromBufferAttribute(position, j)
        if (vertex.y >= low && vertex.y <= high) limits.expandByPoint(vertex)
      }
      assert.ok(!limits.isEmpty(), 'missing ' + part + ' geometry')
      return limits
    }
    const width = (p: string, lo?: number, hi?: number) => bounds(p, lo, hi).getSize(new Vector3()).x
    const shoulder = armRoot({ mesh, joint }, 1, new Vector3())
    const cranium = bounds('head', -0.112, kind === 'captain' ? 0.041 : 1)
    const crown = bounds('head').max.y
    const height = ankleY + shin + thigh + 0.131 + 0.621 + (kind === 'captain' ? 0.122 : crown)
    const measurements = {
      helmet: cranium.max.x - cranium.min.x,
      shoulders: 2 * shoulder.x + bounds('upperR').max.x - bounds('upperL').min.x,
      waist: width('chest', 0.035, 0.145),
      pelvis: width('hips', -0.023, 0.07),
      biceps: width('upperR', -0.22, -0.13),
      forearm: width('lowerR', -0.19, -0.04),
      thigh: width('thighR', -0.3, -0.16),
      calf: width('shinR', -0.32, -0.13),
      shoe: width('footR'),
    }
    t.diagnostic(JSON.stringify(Object.fromEntries(Object.entries({ height, ...measurements })
      .map(([name, value]) => [name, Math.round(value * 1000)]))))
    const check = (field: keyof typeof measurements, min: number, max: number) => {
      const n = measurements[field] / height
      assert.ok(n >= min && n <= max, kind + ' ' + field + ' is ' + (100 * n).toFixed(2)
        + '% of standing height, expected ' + (100 * min).toFixed(1) + '–' + (100 * max).toFixed(1) + '%')
    }
    check('helmet', .094, .124)
    check('shoulders', .273, .296)
    check('waist', .147, .187)
    check('pelvis', .155, .21)
    check('biceps', .05, .086)
    check('forearm', .047, .073)
    check('thigh', .078, .106)
    check('calf', .06, .087)
    check('shoe', .054, .073)
    assert.ok(Math.abs(height - 1.85) < .032, 'check the helmet crown and sole offset')
    assert.ok(Math.abs(upper + lower + .091 - height * .368) < .026, 'wrist falls outside hip height')
    if (kind === 'captain') assert.ok(width('head') > .419 && width('head') < .488, 'hat must shade the shoulders')
    else assert.ok(crown - bounds('head').min.y < .3, 'helm is crowding the neck')
  })
}
