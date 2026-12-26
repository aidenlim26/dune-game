import * as THREE from 'three'
import { createFilm } from '../../src/film/index.ts'
import { createBattlefield } from '../../src/battlefield/index.ts'
import { createWorld, groundHeight, SUN_DIR } from '../../src/world/index.ts'
import type { Army } from '../../src/shared.ts'

const params = new URLSearchParams(location.search)
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(59, innerWidth / innerHeight, 0.05, 480)
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.body.append(renderer.domElement)

const film = params.has('film') ? createFilm(renderer) : null
film?.resize()
const world = params.has('world') ? createWorld(scene, renderer) : null
if (world) {
  await world.ready
} else if (!params.has('benchmark')) {
  scene.background = new THREE.Color(0xffc99a)
  scene.fog = new THREE.FogExp2(0xf6c492, 0.0085)
  const floor = new THREE.PlaneGeometry(140, 140, 224, 224).rotateX(-Math.PI / 2)
  const points = floor.attributes.position
  for (let i = 0; i < points.count; i++) {
    points.setY(i, groundHeight(points.getX(i), points.getZ(i)))
  }
  floor.computeVertexNormals()
  const light = new THREE.DirectionalLight(0xffdeb1, 4)
  light.position.copy(SUN_DIR)
  scene.add(light, new THREE.HemisphereLight(0xd5e5ff, 0xe5ab79, 1.1),
    new THREE.Mesh(floor, new THREE.MeshLambertMaterial({ color: 0xd0a575 })))
}

if (params.has('benchmark')) scene.fog = new THREE.FogExp2(0xf6c492, 0.0085)
const battlefield = createBattlefield(scene, groundHeight)
const armies: (Army | undefined)[] = [undefined, 'guard', 'heavy', 'captain']
let army = armies.find(a => a === params.get('army'))
battlefield.setArmy(army)
const figures = scene.getObjectByName('The flanking companies') as THREE.Mesh<THREE.InstancedBufferGeometry>
const views = [
  [0, 2.13, 6.8, 0, -6, 59],
  [0, 1.62, 0, 90, 0, 62],
  [0, 1.62, 0, 180, 0, 62],
  [0, 1.62, 0, 270, 0, 62],
  [0, 1.64, -14, 0, 0, 64],
  [-1.4, 1.55, -19.6, 0, 0, 32],
  [2, 5.8, -5, 0, -9, 24],
  [0, 55, 0, 0, -89.99, 86],
  [0, 1.62, 0, 0, 0, 62],
  [-10, 1.72, -8, -32, -2, 56],
]
const gl = renderer.getContext() as WebGL2RenderingContext
const info = gl.getExtension('WEBGL_debug_renderer_info')
const gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
let yaw = 0, wave = 1, active = true, paused = params.has('paused')
let quality: 'low' | 'medium' | 'high' = 'high'
const focus = new THREE.Vector3()
function view(i: number) {
  const [x, y, z, direction, pitch, fov] = views[i]
  camera.position.set(x, y, z)
  camera.rotation.order = 'YXZ'
  camera.rotation.x = pitch * Math.PI / 180
  yaw = direction
  camera.fov = fov
  camera.updateProjectionMatrix()
}

let updateTime = 0
function draw(dt: number) {
  camera.rotation.y = -yaw * Math.PI / 180
  world?.update(dt, camera, focus)
  const start = performance.now()
  battlefield.update(dt, camera, wave)
  updateTime = performance.now() - start
  if (film) film.render(scene, camera, dt, null)
  else renderer.render(scene, camera)
}

function stats() {
  return { ...renderer.info.render, actors: figures.geometry.instanceCount, visible: figures.parent?.visible,
    quality, wave, army, updateTime, yaw, gpu }
}
view(Number(params.get('view') ?? 0))
draw(Number(params.get('t') ?? 0))
window.addEventListener('keydown', ({ key }) => {
  if (/^[0-9]$/.test(key)) view(Number(key))
  if (key === 'ArrowLeft') yaw -= 6
  if (key === 'ArrowRight') yaw += 6
  if (key === ' ') paused = !paused
  if (key === 'v') battlefield.setVisible(active = !active)
  if (key === 'w') wave = (wave + 1) % 5
  if (key === 'a') {
    army = armies[(armies.indexOf(army) + 1) % armies.length]
    battlefield.setArmy(army)
  }
  if (key === 'q') {
    quality = quality === 'high' ? 'low' : quality === 'low' ? 'medium' : 'high'
    battlefield.setQuality(quality)
  }
  draw(key === '.' ? 1 / 30 : 0)
})
let last = performance.now()
renderer.setAnimationLoop(now => {
  if (!paused) draw(Math.min((now - last) / 1000, 0.05))
  last = now
})
// Benchmark only the two battlefield batches. Query results arrive after the
// frame, so drain them asynchronously rather than stalling the GPU with finish().
async function benchmark() {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  const next = () => new Promise<number>(resolve => requestAnimationFrame(resolve))
  const queries: WebGLQuery[] = []
  const update: number[] = [], gpuTimes: number[] = [], gaps: number[] = []
  let disjoint = false, previous = 0, peak = 0
  for (let i = -24; i < 120; i++) {
    const stamp = await next()
    const query = i >= 0 && ext ? gl.createQuery() : null
    if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
    draw(1 / 60)
    if (query) {
      gl.endQuery(ext.TIME_ELAPSED_EXT)
      queries.push(query)
      disjoint ||= Boolean(gl.getParameter(ext.GPU_DISJOINT_EXT))
    }
    if (i >= 0) {
      update.push(updateTime)
      gaps.push(stamp - previous)
      peak = Math.max(peak, figures.geometry.instanceCount)
    }
    previous = stamp
  }
  for (let i = 0; i < 8; i++) {
    if (!queries.length || gl.getQueryParameter(queries.at(-1)!, gl.QUERY_RESULT_AVAILABLE)) break
    await next()
  }
  for (const query of queries) {
    if (!disjoint && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
      gpuTimes.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6)
    }
    gl.deleteQuery(query)
  }
  function metrics(values: number[]) {
    values.sort((a, b) => a - b)
    const quantile = (n: number) => values[Math.floor(n * values.length)]
    return { count: values.length, median: quantile(0.5), p95: quantile(0.95) }
  }
  return { ...stats(), peak, disjoint, updateMs: metrics(update), gpuMs: metrics(gpuTimes), frameMs: metrics(gaps) }
}
Object.assign(window, { study: { stats, draw, benchmark } })
