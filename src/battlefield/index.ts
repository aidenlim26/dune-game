import * as THREE from 'three'
import { createDust } from './dust.ts'
import { joint, makeFigure } from './figure.ts'
import { warriorMaterial } from './material.ts'
import { arrangeFronts, movePair, type Warrior } from './motion.ts'
import { Poses, type Height } from './pose.ts'

const levels = { low: 1, medium: 2, high: 3 }

/** Cosmetic only. Positions, poses and dust never enter the combat simulation. */
export function createBattlefield(scene: THREE.Scene, height: Height) {
  const fronts = arrangeFronts()
  const capacity = 2 * fronts.reduce((n, band) => n + band.length, 0)
  const poses = new Poses(capacity, height)
  const bones = new THREE.DataTexture(poses.data, joint.count * 3, capacity, THREE.RGBAFormat, THREE.FloatType)
  bones.name = 'Skirmisher poses'
  const geometry = makeFigure()
  function instances(name: string) {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(4 * capacity), 4)
    geometry.setAttribute(name, a.setUsage(THREE.DynamicDrawUsage))
    return a
  }
  const anchor = instances('anchor')
  const facing = instances('facing')
  const cloth = instances('cloth')
  geometry.instanceCount = 0
  const figures = new THREE.Mesh(geometry, warriorMaterial(bones))
  figures.name = 'The flanking companies'
  figures.frustumCulled = false
  const dust = createDust(capacity, height)
  const group = new THREE.Group()
  group.name = 'Distant battlefield'
  group.visible = false
  group.add(figures, dust.mesh)
  scene.add(group)

  const frustum = new THREE.Frustum()
  const projection = new THREE.Matrix4()
  const bounds = new THREE.Sphere(new THREE.Vector3(), 3.1)
  let enabled = true, active = false, disposed = false, level = levels.high
  let time = 0, count = 0

  function add(w: Warrior, ground: number, otherGround: number) {
    bounds.center.set(w.x, ground + 0.93, w.z)
    if (!frustum.intersectsSphere(bounds)) return
    anchor.setXYZW(count, w.x, ground, w.z, w.scale)
    facing.setXYZW(count, w.fx, w.fz, Number(w.pale), w.tint)
    cloth.setXYZW(count, w.seed, w.cape, w.run, Math.max(w.cut, w.parry))
    poses.write(count, w, ground, otherGround, time)
    dust.add(w, ground, time, level + 1)
    count++
  }

  function update(dt: number, camera: THREE.Camera, wave: number) {
    if (disposed) return
    active = wave > 0
    group.visible = enabled && active
    if (!group.visible) return
    // An escalation changes the pace without jumping to a new choreography.
    time += Math.max(0, dt) * (1 + Math.min(wave - 1, 4) * 0.044)
    camera.updateWorldMatrix(true, false)
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(projection, camera.coordinateSystem)
    count = 0
    for (let i = 0; i < level; i++) {
      for (const pair of fronts[i]) {
        movePair(pair, time)
        const a = height(pair.a.x, pair.a.z)
        const b = height(pair.b.x, pair.b.z)
        add(pair.a, a, b)
        add(pair.b, b, a)
      }
    }
    geometry.instanceCount = count
    if (count) {
      anchor.needsUpdate = facing.needsUpdate = cloth.needsUpdate = true
      bones.needsUpdate = true
      figures.material.uniforms.clock.value = time
    }
    dust.flush()
  }

  return {
    update,
    setVisible(visible: boolean) {
      enabled = visible
      group.visible = enabled && active && !disposed
    },
    setQuality(q: keyof typeof levels) { level = levels[q] },
    dispose() {
      if (disposed) return
      disposed = true
      group.removeFromParent()
      geometry.dispose()
      figures.material.dispose()
      bones.dispose()
      dust.mesh.geometry.dispose()
      dust.mesh.material.dispose()
    },
  }
}
