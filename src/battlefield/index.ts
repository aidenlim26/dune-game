import * as THREE from 'three'
import type { Army } from '../shared.ts'
import { arrangeArmy, maximum, moveFile } from './army.ts'
import { createDust } from './dust.ts'
import { joint, makeFigure } from './figure.ts'
import { selectCompany, warriorMaterial } from './material.ts'
import { arrangeFronts, closeDistance, movePair, type Warrior } from './motion.ts'
import { Poses, type Height } from './pose.ts'

const levels = { low: 1, medium: 2, high: 3 }

/** Cosmetic only. Positions, poses and dust never enter the combat simulation. */
export function createBattlefield(scene: THREE.Scene, height: Height) {
  const fronts = arrangeFronts()
  const capacity = Math.max(maximum, 2 * fronts.reduce((n, band) => n + band.length, 0))
  let army: Army | undefined
  let files: ReturnType<typeof arrangeArmy> = []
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
  const state = instances('state')
  geometry.instanceCount = 0
  const figures = new THREE.Mesh(geometry, warriorMaterial(bones))
  figures.name = 'The flanking companies'
  figures.frustumCulled = false
  // The same uniform changes the light on the soldiers and on their trail.
  const dust = createDust(capacity, height, figures.material.uniforms.company)
  const group = new THREE.Group()
  group.name = 'Distant battlefield'
  group.visible = false
  group.add(figures, dust.mesh)
  scene.add(group)

  const frustum = new THREE.Frustum()
  const projection = new THREE.Matrix4()
  const bounds = new THREE.Sphere(new THREE.Vector3(), 3.1)
  const company = new THREE.Sphere()
  let enabled = true, active = false, disposed = false, level = levels.high
  let time = 0, count = 0

  function setArmy(next: Army | undefined) {
    if (disposed || next === army) return
    army = next
    files = next ? arrangeArmy(next) : []
    selectCompany(figures.material, next)
    time = 0
    geometry.instanceCount = 0
    dust.reset()
  }

  function add(w: Warrior, ground: number, otherGround: number) {
    bounds.center.set(w.x, ground + 0.93, w.z)
    if (!frustum.intersectsSphere(bounds)) return
    const feet = w.presence > 0 ? poses.write(count, w, ground, otherGround, time) : undefined
    dust.add(w, ground, time, level, feet)
    if (!feet) return
    anchor.setXYZW(count, w.x, ground, w.z, w.scale)
    facing.setXYZW(count, w.fx, w.fz, Number(w.pale), w.tint)
    cloth.setXYZW(count, w.seed, w.cape, w.run, Math.max(w.cut, w.parry))
    state.setXYZW(count, w.fall, w.presence, Number(w.seed % 2 > 1), 0)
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
    for (const file of files) {
      if (file.quality > level) continue
      company.center.set(file.x, 2.3, file.z)
      company.radius = file.length + 3.5
      if (!frustum.intersectsSphere(company)) continue
      moveFile(file, time)
      for (let j = 0; j < file.count; j++) {
        const w = file.line[j]
        if (w.presence <= 0 && !w.plume) continue
        const ground = height(w.x, w.z)
        const other = w.cut || w.parry ? height(w.x + closeDistance * w.fx, w.z + closeDistance * w.fz) : ground
        add(w, ground, other)
      }
    }
    for (let i = 0; !army && i < level; i++) {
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
      anchor.needsUpdate = facing.needsUpdate = cloth.needsUpdate = state.needsUpdate = true
      bones.needsUpdate = true
      figures.material.uniforms.clock.value = time
    }
    dust.flush()
  }

  return {
    update, setArmy,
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
