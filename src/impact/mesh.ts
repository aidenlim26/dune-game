import * as THREE from 'three'

export const sun = /* glsl */'const vec3 sun = vec3(0.43, 0.265, -0.863);'
export const display = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`

/** Positions are in world space. Culling the unit quad at the origin would lose batches. */
export function batch<G extends THREE.BufferGeometry>(
  name: string, order: number, geometry: G, options: THREE.ShaderMaterialParameters,
) {
  const material = new THREE.ShaderMaterial({
    name, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    ...options,
  })
  material.forceSinglePass = true
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  mesh.renderOrder = order
  mesh.frustumCulled = false
  mesh.visible = false
  return mesh
}

export function quad() {
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0,
  ], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.instanceCount = 0
  return g
}

export function instances(count: number, size: number) {
  return new THREE.InstancedBufferAttribute(new Float32Array(count * size), size)
    .setUsage(THREE.DynamicDrawUsage)
}
