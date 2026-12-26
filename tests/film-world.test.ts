import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { createFilm } from '../src/film/index.ts'

function fixture(hdr = true) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.025, 550)
  let target: THREE.WebGLRenderTarget | null = null
  let fail = false
  const draws: string[] = []
  let finish: THREE.ShaderMaterial | undefined
  const renderer = {
    domElement: new EventTarget(),
    capabilities: { maxTextureSize: 4096 },
    extensions: { has: () => hdr },
    info: { autoReset: true },
    outputColorSpace: THREE.SRGBColorSpace as string,
    toneMappingExposure: 1.17,
    getContext: () => ({}),
    getDrawingBufferSize: (v: THREE.Vector2) => v.set(1280, 720),
    getRenderTarget: () => target,
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    setRenderTarget(t: THREE.WebGLRenderTarget | null) { target = t },
    render(object: THREE.Object3D) {
      draws.push(this.outputColorSpace)
      if (object instanceof THREE.Mesh && object.material.toneMapped) finish = object.material
      if (fail) throw new Error('draw interrupted')
    },
  }
  const film = createFilm(renderer as unknown as THREE.WebGLRenderer)
  function draw(interrupt = false) {
    draws.length = 0
    fail = interrupt
    film.render(scene, camera, 1 / 60, null)
    return { spaces: [...draws], finish, grade: finish?.uniforms.filmGrade.value }
  }
  return { film, renderer, draw }
}

test('armies reuse the finish pass and return to the original desert grade', () => {
  const { film, draw, renderer } = fixture()
  const desert = draw()
  assert.ok(desert.finish)
  film.setArmy('heavy')
  const foundry = draw()
  film.setArmy('captain')
  const coast = draw()
  assert.equal(new Set([desert.grade, foundry.grade, coast.grade]).size, 3)
  for (const frame of [foundry, coast]) {
    assert.equal(frame.finish, desert.finish)
    assert.deepEqual(frame.spaces, desert.spaces)
  }
  film.setQuality('low')
  draw()
  film.setQuality('medium')
  renderer.domElement.dispatchEvent(new Event('webglcontextlost'))
  film.resize()
  assert.equal(draw().grade, coast.grade)
  film.setArmy('guard')
  assert.equal(draw().grade, desert.grade)
  film.setArmy('heavy')
  film.setArmy(undefined)
  assert.equal(draw().grade, desert.grade)
  assert.equal(renderer.toneMappingExposure, 1.17)
  film.dispose()
})

test('direct output keeps one draw, grades fog and materials alike, and restores the display on failure', () => {
  for (const hdr of [true, false]) {
    const { film, draw, renderer } = fixture(hdr)
    if (hdr) film.setQuality('low')
    const direct = () => {
      const { spaces } = draw()
      assert.equal(spaces.length, 1)
      assert.equal(renderer.outputColorSpace, THREE.SRGBColorSpace)
      assert.equal(renderer.toneMappingExposure, 1.17)
      return spaces[0]
    }
    assert.equal(direct(), THREE.SRGBColorSpace)
    film.setArmy('heavy')
    const mono = direct()
    for (const dye of [0x385e7c, 0xbd592e, 0x8c7e63]) {
      const { r, g, b } = new THREE.Color(dye).getRGB(new THREE.Color(), mono)
      assert.ok(Math.abs(r - g) + Math.abs(b - g) < 0.00001)
    }
    film.setArmy('captain')
    const coast = direct()
    const slate = new THREE.Color(0x777777).getRGB(new THREE.Color(), coast)
    const lacquer = new THREE.Color(0xc43b20).getRGB(new THREE.Color(), coast)
    assert.ok(slate.b > slate.g && slate.g > slate.r)
    assert.ok(lacquer.r > 2 * lacquer.g)
    assert.throws(() => draw(true), /draw interrupted/)
    assert.equal(renderer.outputColorSpace, THREE.SRGBColorSpace)
    const offscreen = new THREE.WebGLRenderTarget()
    renderer.setRenderTarget(offscreen)
    assert.equal(direct(), THREE.SRGBColorSpace)
    renderer.setRenderTarget(null)
    offscreen.dispose()
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    assert.deepEqual(draw().spaces, [THREE.LinearSRGBColorSpace])
    assert.equal(renderer.outputColorSpace, THREE.LinearSRGBColorSpace)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    film.setArmy('guard')
    assert.equal(direct(), THREE.SRGBColorSpace)
    film.setArmy('heavy')
    film.dispose()
    assert.equal(direct(), THREE.SRGBColorSpace)
  }
})
