import {
  Color, DoubleSide, ShaderMaterial, Vector2, WebGLRenderTarget,
  type Camera, type Object3D, type Scene, type WebGLRenderer,
} from 'three'

// This layer carries the actual body. The first-person hand model, spray,
// ground and background companies do not belong in the reflection pass.
const layer = 13
export function reflectBody(body: Object3D) {
  body.layers.enable(layer)
}

export function createPool() {
  const target = new WebGLRenderTarget(1, 1)
  target.texture.name = 'Black sand · fighter reflections'
  const size = new Vector2(), clear = new Color()
  const material = new ShaderMaterial({
    name: 'Reflected fabric and steel',
    vertexColors: true, toneMapped: false, side: DoubleSide,
    vertexShader: /* glsl */`
      #include <common>
      #include <skinning_pars_vertex>
      varying vec4 tint;
      void main() {
        #include <skinbase_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 world = modelMatrix * vec4(transformed, 1.0);
        tint = vec4(color, world.y);
        world.y = -world.y;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */`
      varying vec4 tint;
      void main() {
        if (tint.a < .002) discard;
        // In a rough pool only large light and dark areas survive. The
        // terrain shader warps and filters these with its live rain normals.
        gl_FragColor = vec4(.012 + min(tint.rgb, vec3(.75)) * vec3(.65,.8,.98), 1.);
      }
    `,
  })

  function draw(renderer: WebGLRenderer, scene: Scene, camera: Camera) {
    const { x, y } = renderer.getDrawingBufferSize(size)
    const scale = Math.min(1 / 3, 768 / Math.max(1, x), 432 / Math.max(1, y))
    target.setSize(Math.max(1, Math.round(x * scale)), Math.max(1, Math.round(y * scale)))
    const output = renderer.getRenderTarget(), face = renderer.getActiveCubeFace()
    const mip = renderer.getActiveMipmapLevel()
    const { autoUpdate, needsUpdate } = renderer.shadowMap
    const previous = scene.overrideMaterial
    const mask = camera.layers.mask
    renderer.getClearColor(clear)
    const alpha = renderer.getClearAlpha()
    try {
      renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false
      scene.overrideMaterial = material
      camera.layers.set(layer)
      renderer.setClearColor(0, 0)
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
    } finally {
      renderer.setRenderTarget(output, face, mip)
      renderer.setClearColor(clear, alpha)
      camera.layers.mask = mask
      scene.overrideMaterial = previous
      renderer.shadowMap.autoUpdate = autoUpdate
      renderer.shadowMap.needsUpdate = needsUpdate
    }
  }

  return {
    draw, texture: target.texture,
    dispose() {
      target.dispose()
      material.dispose()
    },
  }
}
