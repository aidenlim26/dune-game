import { InstancedMesh, Mesh, Points, ShaderMaterial, SkinnedMesh, Texture } from 'three'
import type { Material, Object3D } from 'three'

/**
 * A lost GL context must release its own objects before Three binds new
 * ones. Keep all CPU arrays, materials, poses and active particles alive.
 * The next render uploads them into the restored context.
 */
export function retireBuffers(roots: Object3D[], hidden: Material[]) {
  const materials = new Set<Material>(hidden)
  const maps = new Set<Texture>()
  for (const root of roots) root.traverse(obj => {
    if (!(obj instanceof Mesh || obj instanceof Points)) return
    obj.geometry.dispose()
    if (obj instanceof SkinnedMesh) obj.skeleton.dispose()
    if (obj instanceof InstancedMesh) obj.dispose()
    if (Array.isArray(obj.material)) {
      for (const material of obj.material) materials.add(material)
    } else materials.add(obj.material)
  })
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof Texture) maps.add(value)
    if (material instanceof ShaderMaterial) {
      for (const { value } of Object.values(material.uniforms)) if (value instanceof Texture) maps.add(value)
    }
    material.dispose()
  }
  for (const texture of maps) texture.dispose()
}
