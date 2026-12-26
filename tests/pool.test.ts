import assert from 'node:assert/strict'
import test from 'node:test'
import { Color, MeshBasicMaterial, PerspectiveCamera, Scene, Vector2, WebGLRenderTarget, type WebGLRenderer } from 'three'
import { createPool, reflectBody } from '../src/world/pool.ts'

test('a broken reflection draw cannot change the live pass, clear alpha, light map or camera mask', () => {
  const scene = new Scene()
  const lens = new PerspectiveCamera()
  lens.layers.enable(5)
  const body = new PerspectiveCamera(), hand = new PerspectiveCamera()
  reflectBody(body)
  const originalMask = lens.layers.mask
  const original = new MeshBasicMaterial()
  scene.overrideMaterial = original
  const pool = createPool()
  const main = new WebGLRenderTarget(2, 2)
  let target: WebGLRenderTarget | null = main
  let alpha = .95
  const tint = new Color(0x336699)
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget(value: WebGLRenderTarget | null) { target = value },
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    getClearColor: (out: Color) => out.copy(tint),
    getClearAlpha: () => alpha,
    setClearColor(color: Color | number, opacity: number) { tint.set(color); alpha = opacity },
    autoClear: true,
    shadowMap: { autoUpdate: true, needsUpdate: true },
    getDrawingBufferSize: (out: Vector2) => out.set(3840,2160),
    render() {
      assert.ok(target && target.width <= 768 && target.height <= 432)
      assert.ok(lens.layers.test(body.layers) && !lens.layers.test(hand.layers))
      assert.notEqual(scene.overrideMaterial, original)
      assert.ok(!this.shadowMap.autoUpdate && !this.shadowMap.needsUpdate)
      assert.equal(alpha, 0)
      throw new Error('test interruption')
    },
  }
  assert.throws(() => pool.draw(renderer as unknown as WebGLRenderer, scene, lens), /test interruption/)
  assert.equal(scene.overrideMaterial, original)
  assert.equal(lens.layers.mask, originalMask)
  assert.ok(lens.layers.test(body.layers))
  assert.equal(target, main)
  assert.equal(alpha, .95)
  assert.equal(tint.getHex(), 0x336699)
  assert.ok(renderer.shadowMap.autoUpdate && renderer.shadowMap.needsUpdate)
  pool.dispose()
  main.dispose()
  original.dispose()
})
