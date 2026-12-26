import * as THREE from 'three'
import { createWorld, type WorldQuality } from '../../src/world/index.ts'

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(59, innerWidth / innerHeight, 0.05, 480)
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1
document.body.appendChild(renderer.domElement)
const world = createWorld(scene, renderer)
const focus = new THREE.Vector3()
const options = new URLSearchParams(location.search)
world.setQuality(options.has('low') ? 'low' : options.has('medium') ? 'medium' : 'high')
if (options.has('test')) {
  const body = new THREE.CapsuleGeometry(0.31, 1.21, 8, 12)
  for (let i = 0; i < 3; i++) {
    const proxy = new THREE.Mesh(body, new THREE.MeshStandardMaterial({
      color: [0x44372f, 0xd4c3ad, 0x755445][i],
      roughness: 0.63,
      metalness: 0.35,
    }))
    proxy.position.set((i - 1) * 1.8, 0.905, (i - 1) * 1.4)
    proxy.castShadow = proxy.receiveShadow = true
    scene.add(proxy)
  }
}

const shots = [
  [0, 2.10, 7.1, 0, -8, 60],
  [0, 1.24, 6.2, 0, 5, 45],
  [0, 1.62, 4.0, 94, 0, 66],
  [0, 1.75, 4.2, 180, -2, 58],
  [0, 2.2, -8.5, 270, -1, 56],
  [0, 1.25, 0, 25, -26, 70],
  [0, 1.25, -15, 0, 7, 66],
  [9, 2.1, 8, 312, 5, 54],
]
function shot(i = 0) {
  const [x, y, z, yaw, pitch, fov] = shots[i] ?? shots[0]
  camera.position.set(x, y, z)
  camera.fov = fov
  camera.updateProjectionMatrix()
  camera.rotation.set(pitch * Math.PI / 180, -yaw * Math.PI / 180, 0, 'YXZ')
}

function draw(dt: number) {
  world.update(dt, camera, focus)
  renderer.render(scene, camera)
}

function measure(quality: WorldQuality) {
  world.setQuality(quality)
  draw(0)
  const gl = renderer.getContext()
  const light = scene.getObjectByName('Low sun')
  if (!(light instanceof THREE.DirectionalLight)) throw Error('Missing sunlight')
  return { quality, shadow: light.shadow.map?.width, ...renderer.info.render, error: gl.getError() }
}

shot(Number(options.get('shot') ?? 0))
let paused = options.has('paused')
document.addEventListener('keydown', event => {
  if (/^[0-7]$/.test(event.key)) shot(Number(event.key))
  if (event.code === 'Space') paused = !paused
})
window.addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
})
let old = 0
const sampleTimes: number[] = []
renderer.setAnimationLoop(now => {
  draw(paused ? 0 : Math.min((now - old) / 1000, 0.1))
  old = now
  sampleTimes.push(now)
  if (sampleTimes.length > 300) sampleTimes.shift()
})

function testPause() {
  function sample(dt: number) {
    draw(dt)
    return renderer.domElement.toDataURL('image/jpeg')
  }
  const still = sample(0)
  return [still === sample(0), still !== sample(0.45)]
}

async function restore() {
  const gl = renderer.getContext()
  const ext = gl.getExtension('WEBGL_lose_context')
  if (!ext) return false
  const surface = renderer.domElement
  const once = (type: string) => new Promise<void>(done => {
    surface.addEventListener(type, () => done(), { once: true })
  })
  const lost = once('webglcontextlost')
  ext.loseContext()
  await lost
  await new Promise(resolve => requestAnimationFrame(resolve))
  const reset = once('webglcontextrestored')
  ext.restoreContext()
  await reset
  draw(0)
  return renderer.info.render.calls > 0 && gl.getError() === gl.NO_ERROR
}

const preview = { scene, world, camera, renderer, measure, sampleTimes, shot, draw, restore, testPause }
world.ready.then(() => { window.arenaStudy = preview })

declare global {
  interface Window { arenaStudy: typeof preview }
}
