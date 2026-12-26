import assert from 'node:assert/strict'
import test from 'node:test'
import { DataTexture, Material, ShaderLib, type SkinnedMesh, type WebGLRenderer } from 'three'
import { createFighter } from '../src/fighters/index.ts'
import { costumeMaterial, wetSuit } from '../src/fighters/surface.ts'
import { createWear } from '../src/wear/index.ts'

function compile(material: Material) {
  const shader = { ...ShaderLib.standard, uniforms: {} } as Parameters<Material['onBeforeCompile']>[0]
  material.onBeforeCompile(shader, {} as WebGLRenderer)
  return shader
}

test('rain follows the worn suit and its arm rig across shader variants without wetting the portrait', t => {
  const rider = createFighter('rider')
  const body = rider.root.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh
  const hands = rider.viewModel!.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh
  const wardrobe = body.material
  assert.ok(wardrobe instanceof Material)
  const wear = createWear(body, hands)
  t.after(() => { wear.dispose(); rider.dispose() })
  const worn = body.material
  assert.ok(worn instanceof Material)
  assert.equal(worn, hands.material)
  const key = worn.customProgramCacheKey(), version = worn.version
  wetSuit(worn, true)
  const first = compile(worn), second = compile(worn)
  assert.equal(first.uniforms.suitRain.value, 1)
  assert.equal(first.uniforms.suitRain, second.uniforms.suitRain)
  assert.equal(compile(wardrobe).uniforms.suitRain.value, 0)
  assert.ok(first.fragmentShader.includes('textureGrad(wearMap'))
  wetSuit(worn, false)
  assert.equal(first.uniforms.suitRain.value, 0)
  assert.equal(worn.version, version)
  assert.equal(worn.customProgramCacheKey(), key)
})

test('both weather states keep the same four costume samples', t => {
  const material = costumeMaterial()
  t.after(() => { material.map?.dispose(); material.normalMap?.dispose(); material.dispose() })
  const dry = compile(material)
  wetSuit(material, true)
  const wet = compile(material)
  assert.equal(dry.fragmentShader, wet.fragmentShader)
  assert.equal(wet.fragmentShader.match(/\btexture(?:2D|Grad|Lod)?\s*\(/g)?.length, 4)
  assert.equal(wet.uniforms.suitRain.value, 1)
})

test('scuffs and relief survive minification while individual drops filter away', t => {
  const material = costumeMaterial()
  t.after(() => { material.map?.dispose(); material.normalMap?.dispose(); material.dispose() })
  assert.ok(material.map instanceof DataTexture)
  const { data, width, height } = material.map.image
  assert.ok(data instanceof Uint8Array)

  // An 8x8 footprint covers about 6 mm of shell at combat distance. Keep
  // broad value changes here instead of spending all the contrast on specks.
  const level = (channel: number, span: number) => {
    let sum = 0, squares = 0, peaks = 0
    const cells = width * height / (span * span)
    for (let y = 0; y < height; y += span) for (let x = 0; x < width; x += span) {
      let total = 0
      for (let j = y; j < y + span; j++) for (let i = x; i < x + span; i++) {
        total += data[4 * (j * width + i) + channel]
      }
      const sample = total / (span * span)
      if (sample > 192) peaks++
      sum += sample
      squares += sample * sample
    }
    return { contrast: Math.sqrt(squares / cells - (sum / cells) ** 2), peaks: peaks / cells }
  }
  for (const channel of [1, 3]) {
    const retained = level(channel, 8).contrast / level(channel, 1).contrast
    assert.ok(retained > 0.45 && retained < 0.9, `channel ${channel} retains ${retained} of its contrast`)
  }
  const drops = level(2, 1).peaks
  assert.ok(drops > 0 && drops < 0.05)
  assert.ok(level(2, 8).peaks < drops * 0.1)
})
