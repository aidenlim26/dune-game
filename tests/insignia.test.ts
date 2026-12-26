import assert from 'node:assert/strict'
import test from 'node:test'
import { MeshStandardMaterial } from 'three'
import { arms } from '../src/fighters/arms.ts'
import { drape } from '../src/fighters/drape.ts'
import { headgear } from '../src/fighters/headgear.ts'
import { markRank } from '../src/fighters/insignia.ts'
import { dress, Tailor } from '../src/fighters/tailor.ts'
import { dressBody, kit } from '../src/fighters/wardrobe.ts'
import { dyeWing, type Wing } from '../src/fighters/wing-kit.ts'
import type { Kind } from '../src/shared.ts'

function pattern(kind: Kind) {
  const g = new Tailor()
  dressBody(g, kind)
  headgear(g, kind)
  arms(g, kind)
  drape(g, kind)
  return g.build().geometry
}

for (const kind of ['guard', 'heavy', 'captain', 'rider'] as const) {
  test(`${kind} keeps its line kit and gains a wider crest and second pauldron at champion`, () => {
    const base = pattern(kind)
    const material = new MeshStandardMaterial({ vertexColors: true })
    const sides: (Wing | undefined)[] = kind === 'rider' ? [undefined, -1, 1] : [undefined]
    for (const side of sides) {
      const line = dress(base.clone(), material)
      if (side) dyeWing(line, side)
      const original = line.mesh.geometry.getAttribute('color').array.slice()
      markRank(line, kind, 0)
      assert.deepEqual(line.mesh.geometry.getAttribute('color').array, original)

      let previous = 0
      for (const rank of [1, 2] as const) {
        const geometry = line.mesh.geometry.clone()
        const rig = dress(geometry, material)
        markRank(rig, kind, rank)
        assert.equal(rig.mesh.material, material)
        assert.equal(rig.mesh.geometry, geometry)
        assert.deepEqual(geometry.index!.array, base.index!.array)
        for (const [name, attribute] of Object.entries(base.attributes)) {
          if (name !== 'color') assert.deepEqual(geometry.getAttribute(name).array, attribute.array, name)
        }
        const { color, position, skinIndex, finish } = geometry.attributes
        const marked = { upperL: 0, upperR: 0, head: 0 }
        for (let i = 0; i < color.count; i++) {
          const delta = Math.max(Math.abs(color.getX(i) - original[i * 3]),
            Math.abs(color.getY(i) - original[i * 3 + 1]), Math.abs(color.getZ(i) - original[i * 3 + 2]))
          if (delta === 0) continue
          const part = rig.mesh.skeleton.bones[skinIndex.getX(i)].name
          assert.ok(part === 'head' || part === 'upperL' || part === 'upperR', part)
          if (part === 'head') {
            assert.ok(position.getY(i) > 0.035 && finish.getX(i) > 0.2, 'changed visor or face')
          } else assert.ok(finish.getX(i) < 0.76, 'changed team armband')
          if (delta > 0.05) marked[part]++
        }
        assert.ok(marked.upperL > 60 && (rank === 1 ? marked.upperR === 0 : marked.upperR > 60))
        assert.ok(marked.head > previous + 8, `crest lost contrast on side ${side}, rank ${rank}`)
        assert.ok(color.array.every(v => Number.isFinite(v) && v >= 0))
        previous = marked.head
      }
      assert.deepEqual(line.mesh.geometry.getAttribute('color').array, original)
    }
  })
}

test('pauldron dye retains the baked light and shadow of the original plate', () => {
  const cut = new Tailor()
  cut.at('upperL')
  cut.panel(kit.guard.shell, 1, 1, 0.1, 0.1, (u, v) => ({ x: u, y: v, z: 0, light: u ? 1 : 0.25 }))
  const { geometry } = cut.build()
  const color = geometry.getAttribute('color')
  const before = color.getX(1)
  markRank(dress(geometry, new MeshStandardMaterial()), 'guard', 1)
  assert.notEqual(color.getX(1), before)
  for (const channel of [0, 1, 2]) assert.equal(color.array[channel] * 4, color.array[channel + 3])
})
