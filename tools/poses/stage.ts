import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createFighter } from '../../src/fighters/index.ts'
import { bake } from './bake.ts'
import { strikes, type Take } from './timeline.ts'

export const views = ['angle', 'front', 'side', 'back', 'top', 'armor'] as const
export type View = (typeof views)[number]
export type Light = 'studio' | 'sun' | 'silhouette'

function floor() {
  const geometry = new T.PlaneGeometry(50, 50, 120, 120)
  geometry.rotateX(-Math.PI / 2)
  const points = geometry.attributes.position
  const colors = []
  const inner = new T.Color(0x9e978b), outer = new T.Color(0x555653)
  const c = new T.Color()
  for (let i = 0; i < points.count; i++) {
    const radius = Math.hypot(points.getX(i), points.getZ(i))
    c.lerpColors(inner, outer, T.MathUtils.smoothstep(radius, 0, 6))
    colors.push(c.r, c.g, c.b)
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const ground = new T.Mesh(geometry, new T.MeshStandardMaterial({ vertexColors: true }))
  ground.receiveShadow = true
  return ground
}

// Half-metre rings follow the actor. Grid lines remain still to show foot slip.
function compass() {
  const points: number[] = []
  function mark(angle: number, radius: number) {
    points.push(Math.sin(angle) * radius, 0.004, -Math.cos(angle) * radius)
  }
  const step = Math.PI / 90
  for (let i = 0; i < 180; i++) {
    const a = i * step
    for (const r of [0.5, 1, 1.5]) {
      mark(a, r)
      mark(a + step, r)
    }
    mark(a, 1)
    mark(a, i % 15 === 0 ? 1.095 : i % 5 === 0 ? 1.05 : 1.022)
  }
  points.push(-0.065, 0.004, -1.14, 0, 0.004, -1.24, 0, 0.004, -1.24, 0.065, 0.004, -1.14)
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  return new T.LineSegments(geom, new T.LineBasicMaterial({
    color: 0x372f23, transparent: true, opacity: 0.32, depthWrite: false,
  }))
}

function guides() {
  const group = new T.Group()
  const cyan = 0x42f8ee, amber = 0xff9d29
  function marker(color: number, size: number) {
    const mesh = new T.Mesh(new T.SphereGeometry(size, 16, 10),
      new T.MeshBasicMaterial({ color, toneMapped: false }))
    group.add(mesh)
    return mesh
  }
  const tip = marker(cyan, 0.025), base = marker(cyan, 0.015), contact = marker(amber, 0.035)
  const ray = new T.Mesh(new T.CylinderGeometry(0.009, 0.009, 1, 8), contact.material)
  ray.geometry.rotateX(Math.PI / 2).translate(0, 0, -0.5)
  const path = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({
    color: cyan, toneMapped: false, transparent: true, opacity: 0.92,
  }))
  const ticks = new T.Points(path.geometry, new T.PointsMaterial({
    color: cyan, toneMapped: false, size: 3, sizeAttenuation: false,
  }))
  const grip = new T.Line(new T.BufferGeometry(), new T.LineBasicMaterial({
    color: cyan, toneMapped: false, transparent: true, opacity: 0.46,
  }))
  const cue = new T.Mesh(new T.RingGeometry(0.036, 0.052, 4), contact.material)
  const stem = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]),
    new T.LineDashedMaterial({ color: cyan, gapSize: 0.024, dashSize: 0.038, toneMapped: false }))
  stem.frustumCulled = false
  stem.computeLineDistances()
  group.add(ray, stem, path, ticks, grip, cue)

  let arcs: ReturnType<typeof strikes>
  function trace(take: Take, motion: ReturnType<typeof bake>) {
    arcs = strikes(take).filter(s => s.attack !== 'kick')
    path.geometry.dispose()
    grip.geometry.dispose()
    ticks.geometry = path.geometry = new T.BufferGeometry().setFromPoints(motion.tips)
    grip.geometry = new T.BufferGeometry().setFromPoints(motion.bases)
  }
  function update(take: Take, motion: ReturnType<typeof bake>, i: number) {
    const actor = take.frames[i], point = motion.tips[i], sweep = take.rays[i]
    const arc = arcs.find(s => i >= s.start && i < s.end)
    path.visible = ticks.visible = grip.visible = cue.visible = !!arc
    if (arc) {
      path.geometry.setDrawRange(arc.active, arc.recover - arc.active)
      grip.geometry.setDrawRange(arc.active, arc.recover - arc.active)
      cue.position.copy(motion.tips[arc.contact])
    }
    tip.position.copy(point)
    base.position.copy(motion.bases[i])
    const attr = stem.geometry.attributes.position
    attr.setXYZ(0, point.x, point.y, point.z)
    attr.setXYZ(1, point.x, 0.01, point.z)
    attr.needsUpdate = true
    const distance = stem.geometry.attributes.lineDistance
    distance.setX(1, Math.abs(point.y - 0.01))
    distance.needsUpdate = true
    ray.visible = contact.visible = !!sweep
    if (!sweep) return
    ray.position.set(actor.x, 0.012, actor.z)
    ray.rotation.y = sweep.angle
    ray.scale.z = sweep.reach
    contact.position.set(actor.x + sweep.x, 0.018, actor.z + sweep.z)
  }
  return { group, trace, update, cue, get arcs() { return arcs } }
}

export function createStage(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap

  const scene = new T.Scene()
  function reflections() {
    const room = new RoomEnvironment()
    const pmrem = new T.PMREMGenerator(renderer)
    const target = pmrem.fromScene(room, 0.04)
    pmrem.dispose()
    room.dispose()
    return target
  }
  let environment = reflections()
  scene.environment = environment.texture
  scene.environmentIntensity = 0.37
  const sky = new T.Color(0x96958f)
  scene.background = sky
  scene.fog = new T.Fog(sky, 7, 16)

  const key = new T.DirectionalLight()
  key.castShadow = true
  key.shadow.mapSize.set(1536, 1536)
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 19 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.normalBias = 0.005
  key.shadow.bias = -0.00014
  key.shadow.radius = 2
  const fill = new T.HemisphereLight(0xddeaff, 0xffdbb5, 1)
  const rim = new T.DirectionalLight(0xffe3c1, 2.45)
  rim.position.set(4, 2, 3.6)
  const stage = new T.Group()
  const dial = compass()
  const grid = new T.GridHelper(42, 84, 0x473d33, 0x473d33)
  grid.position.y = 0.002
  Object.assign(grid.material, { transparent: true, opacity: 0.09, depthWrite: false })
  const ground = floor()
  stage.add(ground, dial, key, key.target)
  const guide = guides()
  const body = new T.Group()
  scene.add(stage, grid, fill, rim, guide.group, body)

  const camera = new T.PerspectiveCamera(32, 1, 0.02, 90)
  const eye = new T.PerspectiveCamera(70, 1, 0.01, 90)
  scene.add(eye)
  const controls = new OrbitControls(camera, canvas)
  controls.minDistance = 0.4
  controls.maxDistance = 10
  controls.maxPolarAngle = Math.PI * 0.499
  controls.zoomSpeed = 1.2
  controls.rotateSpeed = 0.7
  let dirty = true
  let activeView: View | undefined
  controls.addEventListener('start', () => { activeView = undefined })
  controls.addEventListener('change', () => { dirty = true })
  const silhouette = new T.MeshBasicMaterial({ color: 0x171a1c, side: T.DoubleSide })
  const materials = new Map<T.Mesh, T.Material | T.Material[]>()
  let light: Light = 'studio'
  let first = false, guidesOn = false
  let model: ReturnType<typeof createFighter> | undefined
  let motion: ReturnType<typeof bake>
  let take: Take
  let index = 0

  function lighting(next: Light) {
    light = next
    const sun = light === 'sun'
    sky.setHex(sun ? 0xe7b387 : 0x96958f)
    scene.fog!.color.copy(sky)
    if (sun) key.position.set(-6, 3.3, -2)
    else key.position.set(-1.75, 5.35, -5.3)
    key.color.setHex(sun ? 0xffd297 : 0xfff4e6)
    key.intensity = sun ? 5.05 : 3.5
    rim.intensity = sun ? 0.35 : 1.9
    fill.intensity = sun ? 0.86 : 1.1
    for (const [mesh, material] of materials) mesh.material = light === 'silhouette' ? silhouette : material
    dirty = true
  }

  function release() {
    for (const [mesh, material] of materials) mesh.material = material
    materials.clear()
    model?.root.removeFromParent()
    model?.viewModel?.removeFromParent()
    model?.dispose()
    model = undefined
  }

  function load(next: Take) {
    // Acquire the new instance before disposal so a shared wardrobe stays warm.
    const nextModel = createFighter(next.frames[0].kind)
    release()
    take = next
    model = nextModel
    body.add(model.root)
    if (model.viewModel) {
      model.viewModel.visible = true
      eye.add(model.viewModel)
    }
    for (const container of [body, eye]) {
      container.traverse(o => { if (o instanceof T.Mesh) materials.set(o, o.material) })
    }
    motion = bake(model, take)
    guide.trace(take, motion)
    lighting(light)
    if (activeView) view(activeView)
    firstPerson(first)
    return !!model.viewModel
  }

  function firstPerson(enabled: boolean) {
    first = enabled && !!model?.viewModel
    eye.visible = first
    body.visible = controls.enabled = !first
    guide.group.visible = guidesOn && !first
    dirty = true
    return first
  }

  function view(preset: View, fitPath = guidesOn) {
    activeView = preset
    const detail = preset === 'armor'
    const tall = take.frames.some(f => f.attack === 'overhead')
    const fall = take.frames.at(-1)?.action === 'dead'
    controls.target.copy(stage.position)
    controls.target.y = detail ? 1.44 : take.underground ? 0.35 : tall ? 1.13 : 0.91
    switch (preset) {
      case 'front': camera.position.set(0, 0.08, -1); break
      case 'side': camera.position.set(1, 0.07, 0); break
      case 'back': camera.position.set(0, 0.09, 1); break
      case 'top': camera.position.set(0, 1, 0.0001); break
      case 'armor': camera.position.set(0.58, 0.08, -1); break
      case 'angle': camera.position.set(0.91, 0.26, -1); break
    }
    // Frame the whole sweep once. The camera never pumps during playback.
    let distance = detail ? 1.84 : fall ? 5.45 : 4.55
    if (!detail) {
      camera.lookAt(0, 0, 0)
      const inverse = camera.quaternion.clone().invert()
      const extent = Math.tan(camera.fov * Math.PI / 360) * 0.94
      const v = new T.Vector3()
      function include(x: number, y: number, z: number) {
        v.set(x, y - controls.target.y, z).applyQuaternion(inverse)
        distance = Math.max(distance, v.z + Math.max(Math.abs(v.y), Math.abs(v.x) / 1.27) / extent)
      }
      for (const [i, a] of take.frames.entries()) {
        const tip = motion.tips[i]
        include(tip.x - a.x, tip.y, tip.z - a.z)
        const ray = take.rays[i]
        if (ray) include(ray.x, 0, ray.z)
      }
      // The camera follows the root but the traced release stays in world
      // space. Fit the full path from both ends of the committed stride.
      if (fitPath) for (const s of guide.arcs) {
        for (const root of [take.frames[s.start], take.frames[s.end - 1]]) {
          for (let i = s.active; i < s.recover; i++) {
            const tip = motion.tips[i], base = motion.bases[i]
            include(tip.x - root.x, tip.y, tip.z - root.z)
            include(base.x - root.x, base.y, base.z - root.z)
          }
        }
      }
    }
    camera.position.setLength(distance).add(controls.target)
    controls.update()
    dirty = true
  }

  const delta = new T.Vector3()
  function seek(i: number) {
    motion.show(i)
    index = i
    const a = take.frames[i]
    delta.set(a.x, 0, a.z).sub(stage.position)
    controls.target.add(delta)
    camera.position.add(delta)
    stage.position.set(a.x, 0, a.z)
    dial.rotation.y = a.yaw
    eye.position.set(a.x, 1.61, a.z)
    eye.rotation.set(-0.1, a.yaw, 0, 'YXZ')
    if (guide.group.visible) guide.update(take, motion, i)
    dirty = true
    return motion.measure(i)
  }

  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight)
    renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio))
    renderer.setSize(w, h, false)
    eye.aspect = camera.aspect = w / h
    camera.zoom = Math.min(1, camera.aspect / 1.27)
    eye.zoom = Math.min(1, eye.aspect / 1.5)
    camera.updateProjectionMatrix()
    eye.updateProjectionMatrix()
    dirty = true
    draw()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  function draw() {
    if (!dirty || !model) return
    if (guide.group.visible) guide.cue.quaternion.copy(camera.quaternion)
    renderer.render(scene, first ? eye : camera)
    dirty = false
  }

  // Clear the old GPU resources while their context is still the owner.
  function freeResources() {
    release()
    scene.traverse(o => {
      if (o instanceof T.Mesh || o instanceof T.Line) {
        o.geometry.dispose()
        o.material.dispose()
      }
      if (o instanceof T.Points) o.material.dispose() // Geometry shared with the tip path.
    })
    key.dispose()
    silhouette.dispose()
    environment.dispose()
  }
  function restore() {
    environment = reflections()
    scene.environment = environment.texture
    if (take) {
      load(take)
      seek(index)
    }
  }
  canvas.addEventListener('webglcontextlost', freeResources)
  canvas.addEventListener('webglcontextrestored', restore)

  function dispose() {
    renderer.setAnimationLoop(null)
    canvas.removeEventListener('webglcontextlost', freeResources)
    canvas.removeEventListener('webglcontextrestored', restore)
    observer.disconnect()
    controls.dispose()
    freeResources()
    renderer.dispose()
  }
  return {
    renderer, load, seek, draw, view, lighting, firstPerson, dispose,
    get first() { return first },
    get preset() { return activeView },
    get index() { return index },
    guides(on: boolean) {
      guidesOn = on
      guide.group.visible = on && !first
      if (guide.group.visible && take.frames[index]) {
        guide.update(take, motion, index)
      }
      dirty = true
    },
    cutaway(on: boolean) {
      const m = ground.material
      if (m.transparent === on) return
      m.transparent = on
      m.depthWrite = !on
      m.opacity = on ? 0.24 : 1
      m.needsUpdate = true
      dirty = true
    },
    grid(on: boolean) {
      grid.visible = dial.visible = on
      dirty = true
    },
  }
}
