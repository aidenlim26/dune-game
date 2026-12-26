import {
  DataTexture, InstancedMesh, MathUtils, MeshBasicMaterial, Object3D, PlaneGeometry, RGBAFormat,
  LinearFilter, Vector3,
} from 'three'
import type { Scene } from 'three'
import type { FighterView } from '../fighters/index.ts'

/** Local occlusion under boots, hips and shoulders complements the directional
 * shadow map, especially at grazing angles and as a fallen body settles. */
export function createGrounding(scene: Scene) {
  const n = 64, data = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = ((x + .5) * 2 / n - 1) ** 2 + ((y + .5) * 2 / n - 1) ** 2
    data.set([255, 255, 255, Math.round(220 * Math.max(0, 1 - r) ** 3)], 4 * (y * n + x))
  }
  const map = new DataTexture(data, n, n, RGBAFormat)
  map.minFilter = map.magFilter = LinearFilter
  map.needsUpdate = true
  const geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const material = new MeshBasicMaterial({
    color: 0x351b12, transparent: true, depthWrite: false, opacity: .58, map, polygonOffset: true, polygonOffsetFactor: -1,
  })
  const mesh = new InstancedMesh(geometry, material, 84)
  mesh.name = 'Contact shadows'
  mesh.frustumCulled = false
  mesh.renderOrder = -3
  scene.add(mesh)
  const node = new Object3D()
  const pos = new Vector3()

  function part(joint: Object3D | undefined, yaw: number, w: number, d: number, near: number, cutoff: number) {
    if (!joint || mesh.count >= mesh.instanceMatrix.count) return
    pos.setFromMatrixPosition(joint.matrixWorld)
    if (pos.y > cutoff || pos.y < -.06) return
    const size = 1 - MathUtils.smoothstep(pos.y, near, cutoff)
    node.position.set(pos.x - Math.sin(yaw) * .045, .005, pos.z - Math.cos(yaw) * .045)
    node.rotation.y = yaw
    node.scale.set(w * size, 1, d * size)
    node.updateMatrix()
    mesh.setMatrixAt(mesh.count++, node.matrix)
  }

  function add(rig: FighterView) {
    const { root } = rig
    const yaw = root.rotation.y
    part(root.getObjectByName('footL'), yaw, .44, .72, .10, .38)
    part(root.getObjectByName('footR'), yaw, .44, .72, .10, .38)
    part(root.getObjectByName('hips'), yaw, 1.19, 1.1, .22, 1.13)
    part(root.getObjectByName('chest'), yaw, 1.28, 1.15, .25, .86)
    part(root.getObjectByName('head'), yaw, .72, .72, .17, .61)
  }

  return {
    begin() { mesh.count = 0 },
    add,
    flush() { mesh.instanceMatrix.needsUpdate = true },
    dispose() {
      scene.remove(mesh)
      geometry.dispose()
      mesh.dispose()
      material.dispose()
      map.dispose()
    },
  }
}
