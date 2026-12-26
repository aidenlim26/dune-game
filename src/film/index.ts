import * as THREE from 'three'
import type { Army } from '../shared.ts'
import * as shader from './shaders.ts'

export type FilmQuality = 'low' | 'medium' | 'high'

// Limit extra multisample storage to 128 MiB (RGBA16F and 24-bit depth).
const sampleBudget = (128 * 1024 * 1024) / (8 + 4)
const defaultSharpness = 0.6

function hdrSamples(renderer: THREE.WebGLRenderer) {
  const gl = renderer.getContext()
  if (!('getInternalformatParameter' in gl)) return []
  const samples = (format: number): Int32Array | null =>
    gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES)
  const color = samples(gl.RGBA16F)
  const depth = samples(gl.DEPTH_COMPONENT24)
  return [4, 2].filter(n => color?.includes(n) && depth?.includes(n))
}

function buffer(name: string, format: THREE.PixelFormat = THREE.RGBAFormat) {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, format, depthBuffer: false,
  })
  target.texture.name = name
  return target
}

// Performance has no film buffers. Fold a small approximation into Three's
// existing linear-to-display matrix, after ACES and before the sRGB transfer.
// This also works on devices without float targets, in one scene draw.
function directOutput(grade: number) {
  const mono = grade === shader.grades.heavy
  const name = mono ? 'windscar-silver' : 'windscar-slate'
  const colors = THREE.ColorManagement
  if (!colors.spaces[name]) {
    const display = colors.spaces[THREE.SRGBColorSpace]
    const matrix = mono
      ? new THREE.Matrix3().set(
        .12, .68, .20,
        .12, .68, .20,
        .12, .68, .20,
      )
      : new THREE.Matrix3().set(
        .87, .050, .010,
        .01, .955, .025,
        .00, .065, .975,
      )
    // Give each output its own primaries array so Three also converts
    // CPU-side fog and clear colours. Keep the browser buffer in sRGB.
    colors.define({ [name]: {
      ...display, primaries: [...display.primaries], fromXYZ: matrix.multiply(display.fromXYZ),
    } })
  }
  return name
}

/** One world render, with all filtering in scene-linear light. The caller owns
 * the canvas, exposure, colour space, shadow policy and camera hierarchy. */
export function createFilm(renderer: THREE.WebGLRenderer) {
  const hdr = renderer.extensions.has('EXT_color_buffer_float') && !renderer.capabilities.logarithmicDepthBuffer
  const samples = hdr ? hdrSamples(renderer) : []
  const size = new THREE.Vector2()
  let quality: FilmQuality = 'high'
  let direct = false
  let disposed = false

  const sceneColor = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
    storeMultisampledColorBuffer: false,
    storeMultisampledDepthBuffer: false,
  })
  sceneColor.texture.name = 'Film HDR'
  const glow = buffer('Film highlights', THREE.RedFormat)
  const scratch = buffer('Film scatter', THREE.RedFormat)
  const far = buffer('Film far layer')
  const soft = buffer('Film aperture')
  const targets = [sceneColor, glow, scratch, far, soft]

  const source = {
    frame: { value: sceneColor.texture },
    texel: { value: new THREE.Vector2() },
    depthMap: { value: sceneColor.depthTexture },
    inverseClip: { value: new THREE.Vector2() },
    sharpEnd: { value: 0 },
  }
  const blur = { value: null as THREE.Texture | null }
  const edgeAA = { value: false }
  const sharpness = { value: defaultSharpness }
  const filmGrade: THREE.IUniform<number> = { value: shader.grades.guard }
  const aperture = { value: new THREE.Vector2() }
  const axis = { value: new THREE.Vector2() }
  const radiance = { value: glow.texture }

  function pass(name: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, toneMapped = false) {
    return new THREE.ShaderMaterial({
      name, uniforms, vertexShader: shader.vertex, fragmentShader, toneMapped,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    })
  }
  const extract = pass('Film highlights', shader.highlights, source)
  const scatter = pass('Film scatter', shader.scatter, { radiance, axis })
  const separate = pass('Film far layer', shader.farLayer, source)
  const lens = pass('Film defocus', shader.defocus, { backgroundLayer: { value: far.texture }, aperture })
  const finish = pass('Film finish', shader.finish, {
    ...source, glow: { value: glow.texture }, soft: blur, edgeAA, sharpness, filmGrade,
  }, true)
  const screen = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const triangle = new THREE.Mesh(geometry, finish)
  triangle.frustumCulled = false

  function resize() {
    const { x: w, y: h } = renderer.getDrawingBufferSize(size)
    direct = !hdr || quality === 'low' || w < 1 || h < 1 || Math.max(w, h) > renderer.capabilities.maxTextureSize
    if (direct) {
      for (const target of targets) target.dispose()
      return
    }

    // Bound MSAA storage on dense displays. The shader has an edge filter
    // for medium quality and devices without a matching colour/depth pair.
    const count = quality === 'high' ? samples.find(n => w * h * n <= sampleBudget) ?? 0 : 0
    if (count !== sceneColor.samples) {
      sceneColor.dispose()
      sceneColor.samples = count
    }
    edgeAA.value = count === 0
    sceneColor.setSize(w, h)
    glow.setSize(Math.ceil(w / 4), Math.ceil(h / 4))
    scratch.setSize(glow.width, glow.height)
    far.setSize(Math.ceil(w / 2), Math.ceil(h / 2))
    soft.setSize(far.width, far.height)
    source.texel.value.set(1 / w, 1 / h)
    const radius = Math.min(h * 0.0095, 13)
    aperture.value.set(radius / w, radius / h)
  }

  function setQuality(q: FilmQuality) {
    if (quality === q) return
    quality = q
    resize()
  }

  function setArmy(army: Army | undefined) {
    filmGrade.value = shader.grades[army ?? 'guard']
  }

  /** 0 retains AA with no detail boost, 1 gives the strongest filtering. */
  function setSharpness(amount: number) {
    sharpness.value = Number.isFinite(amount) ? THREE.MathUtils.clamp(amount, 0, 1) : defaultSharpness
  }

  function draw(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget) {
    triangle.material = material
    renderer.setRenderTarget(target)
    renderer.render(triangle, screen)
  }

  function capture(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const { autoClear, autoClearColor, autoClearDepth } = renderer
    try {
      renderer.autoClear = renderer.autoClearColor = renderer.autoClearDepth = true
      renderer.setRenderTarget(sceneColor)
      renderer.render(scene, camera)
    } finally {
      renderer.autoClear = autoClear
      renderer.autoClearColor = autoClearColor
      renderer.autoClearDepth = autoClearDepth
    }
  }

  function render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, _dt: number, focusDistance: number | null) {
    if (direct || disposed) {
      const display = renderer.outputColorSpace
      if (disposed || filmGrade.value === shader.grades.guard || display !== THREE.SRGBColorSpace || renderer.getRenderTarget()) {
        renderer.render(scene, camera)
        return
      }
      try {
        renderer.outputColorSpace = directOutput(filmGrade.value)
        renderer.render(scene, camera)
      } finally {
        renderer.outputColorSpace = display
      }
      return
    }

    const output = renderer.getRenderTarget()
    const face = renderer.getActiveCubeFace()
    const mip = renderer.getActiveMipmapLevel()
    const autoReset = renderer.info.autoReset
    const portrait = focusDistance !== null && Number.isFinite(focusDistance) && focusDistance > 0
    // Reserve depth behind the face for the rider's shoulders and equipment.
    source.sharpEnd.value = portrait ? focusDistance + Math.max(0.75, focusDistance * 0.12) : 0
    const reversed = renderer.capabilities.reversedDepthBuffer
    source.inverseClip.value.set(1 / (reversed ? camera.far : camera.near), 1 / (reversed ? camera.near : camera.far))

    try {
      capture(scene, camera)
      // The remaining draws have no lights. Keep the scene's shadow update and
      // draw counts intact; never rerender the world or toggle its shadow map.
      renderer.info.autoReset = false
      draw(extract, glow)
      radiance.value = glow.texture
      axis.value.set(1 / glow.width, 0)
      draw(scatter, scratch)
      radiance.value = scratch.texture
      axis.value.set(0, 1 / glow.height)
      draw(scatter, glow)

      blur.value = portrait ? soft.texture : null
      if (portrait) {
        draw(separate, far)
        draw(lens, soft)
      }
      // Three skips tone mapping and output encoding on linear render targets.
      // Only this draw to the original destination has an output transform.
      renderer.setRenderTarget(output, face, mip)
      triangle.material = finish
      renderer.render(triangle, screen)
    } finally {
      renderer.info.autoReset = autoReset
      if (renderer.getRenderTarget() !== output) renderer.setRenderTarget(output, face, mip)
    }
  }

  // Detach Three's old WebGL handles before it builds a new context. The
  // same targets, geometry and materials can be uploaded on the next draw.
  function release() {
    for (const target of targets) target.dispose()
    for (const material of [extract, scatter, separate, lens, finish]) material.dispose()
    geometry.dispose()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    renderer.domElement.removeEventListener('webglcontextlost', release)
    release()
  }

  renderer.domElement.addEventListener('webglcontextlost', release)
  resize()
  return { render, resize, setQuality, setSharpness, setArmy, dispose }
}
