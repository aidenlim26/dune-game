import * as THREE from 'three'
import { createFilm, type FilmQuality } from '../../src/film/index.ts'
import type { Actor } from '../../src/shared.ts'

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
document.body.appendChild(renderer.domElement)
const gl = renderer.getContext() as WebGL2RenderingContext
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.025, 550)
const film = createFilm(renderer)
const focus = 1.84
const scene = new THREE.Scene()

// Identical resolution targets at different depths, a neutral strip, and a
// point of high radiance on a dark field. No game assets needed for this test.
function chart(sharpness = 0.6) {
  film.setSharpness(sharpness)
  const target = new THREE.Scene()
  const depths = [0.19, focus, 2.5, 3.2, 15]
  const material = new THREE.ShaderMaterial({
    uniforms: { size: { value: renderer.getDrawingBufferSize(new THREE.Vector2()) } },
    vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: /* glsl */ `
      uniform vec2 size;
      void main() {
        vec2 p = gl_FragCoord.xy;
        float y = mix(0.033, 0.53, step(0.5, fract(p.x / 8.0)));
        if (p.y > size.y * 0.7) y = 0.18;
        // A shallow step, fine stripes, and a six-pixel wave sliding a
        // quarter pixel per row. The last band tests sub-pixel phase changes.
        if (p.y > size.y * 0.85) y = mix(0.16, 0.20, step(size.x * 0.5, p.x));
        if (p.y > size.y * 0.90) y = mix(0.16, 0.20, step(1.0, mod(p.x, 2.0)));
        if (p.y > size.y * 0.95) y = 0.18 + 0.02 * sin((p.x + 0.25 * p.y) * 1.04719755);
        if (p.y < size.y * 0.3) y = distance(p, size * vec2(0.5, 0.15)) < 12.0 ? 16.0 : 0.04;
        gl_FragColor = vec4(vec3(y), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const plane = new THREE.PlaneGeometry()
  depths.forEach((z, i) => {
    const swatch = new THREE.Mesh(plane, material)
    const height = 2 * z * Math.tan(camera.fov * Math.PI / 360)
    const width = height * camera.aspect
    swatch.scale.set(width / depths.length, height, 1)
    swatch.position.set(width * ((i + 0.5) / depths.length - 0.5), 0, -z)
    target.add(swatch)
  })
  // A slanting foreground highlight against a uniform far plane. Its direct
  // reflection and glow should be identical with and without portrait focus.
  const unit = 2 * focus * Math.tan(camera.fov * Math.PI / 360) / gl.drawingBufferHeight
  const blade = new THREE.Mesh(new THREE.PlaneGeometry(12 * unit, 160 * unit),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(12, 8, 3) }))
  blade.position.set(0.375 * gl.drawingBufferWidth * unit, 0.3 * gl.drawingBufferHeight * unit, -focus)
  blade.rotation.z = -0.47
  target.add(blade)
  let reference: Uint8Array | undefined
  function read(quality: FilmQuality, distance: number | null, direct = false) {
    film.setQuality(quality)
    if (direct) renderer.render(target, camera)
    else film.render(target, camera, 1 / 60, distance)
    function row(y: number) {
      const data = new Uint8Array(gl.drawingBufferWidth * 4)
      gl.readPixels(0, Math.floor(gl.drawingBufferHeight * y), data.length / 4, 1, gl.RGBA, gl.UNSIGNED_BYTE, data)
      return data
    }
    const mid = row(0.5)
    const gray = row(0.8)
    const glint = row(0.15)
    const center = Math.floor(gl.drawingBufferWidth / 2)
    const strip = (y: number) => row(y).slice((center - 8) * 4, (center + 8) * 4)
    const wave = Array.from({ length: 4 }, (_, phase) => {
      const pixels = row(0.97 + phase / gl.drawingBufferHeight)
      let sum = 0
      for (let x = center - 60; x < center + 60; ++x) {
        sum += (pixels[x * 4] - pixels[(x + 3) * 4]) ** 2
      }
      return Math.sqrt(sum / 120)
    })
    const patch = new Uint8Array(100 * 100 * 4)
    gl.readPixels(gl.drawingBufferWidth * 0.875 - 50, gl.drawingBufferHeight * 0.8 - 50,
      100, 100, gl.RGBA, gl.UNSIGNED_BYTE, patch)
    let leak = 0
    if (quality === 'high') {
      if (distance === null) reference = patch
      if (reference) {
        for (let i = 0; i < patch.length; i += 4) leak = Math.max(leak, Math.abs(patch[i] - reference[i]))
      }
    }
    const contrast = depths.map((_, i) => {
      const x = Math.floor(gl.drawingBufferWidth * (i + 0.5) / depths.length)
      let sum = 0
      for (let p = x - 64; p < x + 64; ++p) sum += Math.abs(mid[p * 4] - mid[(p + 4) * 4])
      return sum / 128
    })
    return {
      contrast, gray: gray[center * 4], halo: [0, 14, 24, 62].map(x => glint[(center + x) * 4]),
      wave, step: [...strip(0.875)], stripes: [...strip(0.925)],
      calls: renderer.info.render.calls, error: gl.getError(), leak,
    }
  }
  const results = {
    direct: read('low', null, true), low: read('low', focus),
    sharp: read('high', null), portrait: read('high', focus), refocus: read('high', 16),
    game: read('high', null), medium: read('medium', focus),
  }
  material.dispose()
  plane.dispose()
  blade.material.dispose()
  blade.geometry.dispose()
  return results
}

// Render a fixed pose and lighting without loading the game, HUD or controls.
async function desert() {
  const { createWorld } = await import('../../src/world/index.ts')
  const { createFighter } = await import('../../src/fighters/index.ts')
  const world = createWorld(scene, renderer)
  scene.add(camera)
  const rider = createFighter('rider')
  const actor: Actor = {
    id: 0, kind: 'rider', x: 0, z: 5, vx: 0, vz: 0, yaw: Math.PI - 0.47,
    hp: 100, maxHp: 100, stamina: 100, maxStamina: 100, action: 'idle', elapsed: 1,
    progress: 0, attack: null, phase: 'none', phaseT: 0, moveYaw: 0, hitYaw: 0,
    hitAge: 10, hitPower: 0, sprinting: false, sandCooldown: 0, riposte: 0,
  }
  rider.root.position.set(actor.x, -0.035, actor.z)
  rider.root.rotation.y = actor.yaw
  scene.add(rider.root)
  if (rider.viewModel) camera.add(rider.viewModel)
  for (let i = 1; i <= 60; ++i) rider.update(actor, 1 / 60, i / 60)
  preview.view = (first: boolean) => {
    camera.fov = first ? 67 : 40
    camera.position.set(first ? 0 : -0.49, first ? 1.61 : 1.2, first ? 5 : 5 + focus)
    camera.rotation.set(first ? -0.06 : 0.024, 0, 0, 'YXZ')
    camera.updateProjectionMatrix()
    rider.root.visible = !first
    if (rider.viewModel) rider.viewModel.visible = first
  }
  preview.view(false)
  await world.ready
  world.update(1 / 60, camera, new THREE.Vector3(0, 1.245, 5))
}

function draw(q: FilmQuality, portrait: boolean) {
  film.setQuality(q)
  film.render(scene, camera, 1 / 60, portrait ? focus : null)
}

async function measure(q: FilmQuality, portrait: boolean) {
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  const queries: WebGLQuery[] = []
  const samples: number[] = []
  let disjoint = false
  for (let i = -12; i < 48; ++i) {
    await frame()
    camera.rotation.y = 0.018 * Math.sin(i * 0.14)
    const query = timer && i >= 0 ? gl.createQuery() : null
    if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query)
    draw(q, portrait)
    if (query) {
      gl.endQuery(timer.TIME_ELAPSED_EXT)
      queries.push(query)
    }
  }
  for (let i = 0; i < 60 && queries.length; ++i) {
    await frame()
    if (gl.getParameter(timer.GPU_DISJOINT_EXT)) disjoint = true
    while (queries.length && gl.getQueryParameter(queries[0], gl.QUERY_RESULT_AVAILABLE)) {
      const query = queries.shift()!
      samples.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6)
      gl.deleteQuery(query)
    }
  }
  for (const query of queries) gl.deleteQuery(query)
  if (disjoint) samples.length = 0
  samples.sort((a, b) => a - b)
  camera.rotation.y = 0
  draw(q, portrait)
  return {
    calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
    gpuMs: { n: samples.length, p50: samples[Math.floor(samples.length * 0.5)], p95: samples[Math.floor(samples.length * 0.95)] },
    error: gl.getError(), disjoint,
  }
}

function settings() {
  const { enabled, autoUpdate, type, needsUpdate } = renderer.shadowMap
  return {
    enabled, autoUpdate, type, needsUpdate, autoReset: renderer.info.autoReset,
    target: renderer.getRenderTarget()?.texture.name ?? null,
    clear: [renderer.autoClear, renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil],
    viewport: renderer.getViewport(new THREE.Vector4()).toArray(),
    scissor: renderer.getScissor(new THREE.Vector4()).toArray(), scissorTest: renderer.getScissorTest(),
    output: [renderer.toneMapping, renderer.toneMappingExposure, renderer.outputColorSpace],
  }
}

const preview = {
  renderer, camera, film, gl, chart, desert, draw, measure, settings,
  view(_first: boolean): void { throw new Error('Load the desert before switching views') },
}
declare global {
  interface Window { filmPreview: typeof preview }
}
window.filmPreview = preview
if (!location.search.includes('test')) {
  const params = new URLSearchParams(location.search)
  await desert()
  preview.view(params.has('first'))
  if (params.has('sharpness')) film.setSharpness(Number(params.get('sharpness')))
  draw(params.has('low') ? 'low' : params.has('medium') ? 'medium' : 'high', !params.has('first') && !params.has('sharp'))
}
