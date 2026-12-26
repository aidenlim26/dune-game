import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { createFilm } from '../src/film/index.ts'

// Record the renderer boundary without opening Chrome in the normal test run.
// The browser companion in tools/film checks the actual pixels and GPU work.
function fixture(hdr = true, depthSamples = [4, 2]) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.025, 550)
  const size = new THREE.Vector2(1920, 1080)
  const destination = new THREE.WebGLCubeRenderTarget(16)
  const binding = { target: destination as THREE.WebGLRenderTarget, face: 3, mip: 1 }
  const draws: { scene: boolean, target: THREE.WebGLRenderTarget, output: boolean }[] = []
  let fail = 0
  let finish: THREE.ShaderMaterial | undefined
  const renderer = {
    domElement: new EventTarget(),
    extensions: { has: () => hdr },
    capabilities: { maxTextureSize: 8192 },
    shadowMap: { enabled: true, type: THREE.PCFShadowMap, autoUpdate: false, needsUpdate: false },
    info: { autoReset: true },
    autoClear: false, autoClearColor: false, autoClearDepth: false,
    getDrawingBufferSize: (out: THREE.Vector2) => out.copy(size),
    getContext: () => ({
      RGBA16F: 1, DEPTH_COMPONENT24: 2,
      getInternalformatParameter: (_type: number, format: number) => new Int32Array(format === 1 ? [4, 2] : depthSamples),
    }),
    getActiveCubeFace: () => binding.face,
    getActiveMipmapLevel: () => binding.mip,
    getRenderTarget: () => binding.target,
    setRenderTarget(target: THREE.WebGLRenderTarget, face = 0, mip = 0) {
      Object.assign(binding, { target, face, mip })
    },
    render(object: THREE.Object3D) {
      if (object instanceof THREE.Mesh && object.material.toneMapped) finish = object.material
      draws.push({ scene: object === scene, target: binding.target, output: object instanceof THREE.Mesh && object.material.toneMapped })
      if (draws.length === fail) throw new Error('interrupted draw')
    },
  }
  const film = createFilm(renderer as unknown as THREE.WebGLRenderer)
  function render(distance: number | null, failAt = 0) {
    fail = failAt
    draws.length = 0
    film.render(scene, camera, 1 / 60, distance)
    return draws
  }
  return { film, size, render, renderer, binding, destination, finish: () => finish }
}

test('sharpness changes only the finish uniform and survives quality changes, resize and context loss', () => {
  const { film, finish, render, renderer, size } = fixture()
  const draws = render(null)
  const passes = draws.length
  const frame = draws[0].target
  const material = finish()!
  const sharpness = material.uniforms.sharpness
  assert.equal(sharpness.value, 0.6)
  for (const [amount, expected] of [[-1, 0], [0.28, 0.28], [1.4, 1], [NaN, 0.6], [Infinity, 0.6]]) {
    film.setSharpness(amount)
    assert.equal(render(null).length, passes)
    assert.equal(draws[0].target, frame)
    assert.equal(finish(), material)
    assert.equal(sharpness.value, expected)
  }
  film.setQuality('low')
  film.setSharpness(0.72)
  assert.equal(render(null).length, 1)
  film.setQuality('medium')
  size.set(1279, 719)
  film.resize()
  render(1.84)
  assert.equal(finish()!.uniforms.sharpness.value, 0.72)
  assert.equal(finish()!.uniforms.edgeAA.value, true)

  let releases = 0
  frame.addEventListener('dispose', () => { ++releases })
  renderer.domElement.dispatchEvent(new Event('webglcontextlost'))
  assert.equal(releases, 1)
  film.resize()
  assert.equal(render(null).length, passes)
  assert.equal(finish()!.uniforms.sharpness.value, 0.72)
  film.dispose()
  film.dispose()
  renderer.domElement.dispatchEvent(new Event('webglcontextlost'))
  assert.equal(releases, 2)
})

test('success and interrupted scene or filter draws restore the caller’s target, clear flags and shadow settings', () => {
  const { binding, film, render, renderer } = fixture()
  const original = { ...binding }
  const shadows = { ...renderer.shadowMap }
  const stages = render(1.84).length
  for (let failAt = 1; failAt <= stages; ++failAt) {
    assert.throws(() => render(1.84, failAt), /interrupted draw/)
    assert.deepEqual(binding, original)
    assert.deepEqual(renderer.shadowMap, shadows)
    assert.equal(renderer.info.autoReset, true)
    assert.equal(renderer.autoClear, false)
    assert.equal(renderer.autoClearColor, false)
    assert.equal(renderer.autoClearDepth, false)
  }
  renderer.info.autoReset = false
  const recovered = render(null)
  assert.equal(recovered.filter(d => d.scene).length, 1)
  assert.equal(recovered.filter(d => d.output).length, 1)
  assert.equal(recovered.at(-1)?.target, original.target)
  assert.equal(renderer.info.autoReset, false)
  film.dispose()
})

test('low quality, missing HDR and invalid buffer sizes route directly to the caller', () => {
  for (const hdr of [true, false]) {
    const { film, size, render, destination } = fixture(hdr)
    film.setQuality(hdr ? 'low' : 'high')
    assert.deepEqual(render(1.84), [{ scene: true, target: destination, output: false }])
    film.setQuality('high')
    size.set(0, 0)
    film.resize()
    assert.equal(render(null).length, 1)
    size.set(1919, 1079)
    film.resize()
    assert.equal(render(null).length > 1, hdr)
    film.dispose()
  }
})

test('quality and resize select supported HDR samples, including a single-sample fallback', () => {
  for (const supported of [[4, 2], [2], []]) {
    const { film, size, render } = fixture(true, supported)
    const frame = render(null)[0].target
    assert.equal(frame.samples, supported[0] ?? 0)
    assert.equal(frame.texture.type, THREE.HalfFloatType)
    assert.ok(frame.depthTexture instanceof THREE.DepthTexture)
    const gameDraws = render(null).length
    for (const value of [NaN, -1, Infinity, 0]) assert.equal(render(value).length, gameDraws)
    film.setQuality('medium')
    assert.equal(render(null)[0].target.samples, 0)
    film.setQuality('high')
    size.set(2732, 1536)
    film.resize()
    assert.equal(render(null)[0].target.samples, supported.includes(2) ? 2 : 0)
    size.set(3840, 2160)
    film.resize()
    assert.equal(render(null)[0].target.samples, 0)
    assert.equal(frame.width, size.x)
    assert.equal(frame.height, size.y)
    film.dispose()
  }
})
