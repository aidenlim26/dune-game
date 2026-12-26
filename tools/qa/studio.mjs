// An orthographic fitting room. These are the game's meshes, skin buffers,
// material and joint centres. The same lighting is used for every pattern.
import {
  ACESFilmicToneMapping, CanvasTexture, DirectionalLight, HemisphereLight, Mesh,
  OrthographicCamera, PCFShadowMap, PlaneGeometry, PMREMGenerator, ShadowMaterial, SRGBColorSpace,
  Scene, Vector3, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createFighter } from '../../src/fighters/index'
import { ankleY, armRoot, hipRoot, lower, shin, thigh, upper } from '../../src/fighters/kinematics'
import { DrapeMotion } from '../../src/fighters/drape'
import { Tailor } from '../../src/fighters/tailor'
import { weapon } from '../../src/fighters/weapon'
import { Fighter } from '../../src/combat/fighter'

const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = PCFShadowMap
renderer.toneMapping = ACESFilmicToneMapping
renderer.toneMappingExposure = .97
const scene = new Scene()
const room = new RoomEnvironment()
const probe = new PMREMGenerator(renderer)
scene.environment = probe.fromScene(room, .025).texture
scene.environmentIntensity = .51
room.dispose()
probe.dispose()
const backdrop = document.createElement('canvas')
backdrop.width = 32
backdrop.height = 1200
const ink = backdrop.getContext('2d')
const wash = ink.createLinearGradient(0, 0, 0, backdrop.height)
wash.addColorStop(0, '#858786')
wash.addColorStop(.45, '#acacab')
wash.addColorStop(.78, '#c9c8c5')
wash.addColorStop(1, '#b3b3b1')
ink.fillStyle = wash
ink.fillRect(0, 0, backdrop.width, backdrop.height)
scene.background = new CanvasTexture(backdrop)
scene.background.colorSpace = SRGBColorSpace
const camera = new OrthographicCamera(-2, 2, 1, -1, .1, 20)
const floor = new Mesh(new PlaneGeometry(150, 150), new ShadowMaterial({ color: 0x292a31, opacity: .28 }))
floor.rotation.x = -Math.PI / 2
scene.add(floor)
floor.receiveShadow = true
const key = new DirectionalLight(0xfff3e7, 2.37)
key.position.set(3, 5.5, -3.8)
key.castShadow = true
key.shadow.mapSize.set(4096, 4096)
Object.assign(key.shadow.camera, { left: -3, right: 3, bottom: -2.5, top: 2.5, near: .5, far: 14 })
key.shadow.camera.updateProjectionMatrix()
key.shadow.bias = -.0001
key.shadow.normalBias = .0021
key.shadow.radius = 3.5
const rim = new DirectionalLight(0xddebff, 3.29)
rim.position.set(-2, 3, 3.1)
scene.add(key, rim, new HemisphereLight(0xf3f7ff, 0xd0c8b8, .45))

function figure(kind) {
  const fighter = createFighter(kind)
  fighter.update(new Fighter(1, kind, 0, 0, 0, 'veteran', () => {}), 1 / 120, 2)
  const mesh = fighter.root.children[0]
  const joint = Object.fromEntries(mesh.skeleton.bones.map(b => [b.name, b]))
  const rig = { mesh, joint }
  const { hips, chest, head } = joint
  for (const b of mesh.skeleton.bones) if (b.parent === mesh) {
    b.rotation.set(0, 0, 0)
    b.scale.setScalar(1)
  }
  const step = (from, length, angle) => new Vector3(0, -length, 0).applyQuaternion(angle).add(from)
  const spread = .059
  hips.position.set(0, ankleY + (shin + thigh) * Math.cos(spread), 0)
  chest.position.set(0, hips.position.y + .131, 0)
  head.position.set(0, chest.position.y + .621, -.026)
  for (const s of [-1, 1]) {
    const name = p => joint[p + (s > 0 ? 'R' : 'L')]
    const leg = name('thigh'), calf = name('shin'), foot = name('foot')
    hipRoot(rig, s, leg.position)
    leg.rotation.z = calf.rotation.z = spread * s
    calf.position.copy(step(leg.position, thigh, leg.quaternion))
    foot.position.copy(step(calf.position, shin, calf.quaternion))
    foot.rotation.y = -.135 * s
    const arm = name('upper'), elbow = name('lower'), wrist = name('wrist'), hand = name('hand')
    armRoot(rig, s, arm.position)
    arm.rotation.set(-.098, 0, s * .15)
    elbow.position.copy(step(arm.position, upper, arm.quaternion))
    elbow.rotation.set(s > 0 ? .421 : .246, 0, s * .056)
    wrist.position.copy(step(elbow.position, lower, elbow.quaternion))
    wrist.rotation.set(s > 0 ? .425 : .25, 0, -.057 * s)
    hand.position.copy(step(wrist.position, s > 0 ? .063 : .04, wrist.quaternion))
    if (s > 0) hand.rotation.set(-1.989, 1.023, .051, 'YXZ')
    else hand.rotation.set(-1.25, -.043, -1.26, 'YXZ')
  }
  joint.weapon.position.copy(joint.handR.position)
  joint.weapon.quaternion.copy(joint.handR.quaternion)
  new DrapeMotion(kind).update(rig, 0, 0, 0, 0, 0, 0)
  scene.add(fighter.root)
  return fighter
}
const types = ['rider', 'captain', 'heavy', 'guard']
const cast = types.map(figure)
const blades = types.map((kind, i) => {
  const g = new Tailor()
  weapon(g,kind)
  const mesh = new Mesh(g.build().geometry,cast[i].root.children[0].material)
  mesh.rotation.set(0,1.297,Math.PI/2,'ZYX')
  mesh.position.set(.218, 1.235 - i*.156, -.05)
  mesh.castShadow = true
  scene.add(mesh)
  return mesh
})
const faces = { front: 0, quarter: -.54, side: 1.571, back: Math.PI, detail: -.43, masks: 0, rear: Math.PI }
document.body.append(renderer.domElement)
window.capture = (id, size) => {
  const blade = id === 'weapons'
  const crop = ['masks', 'detail', 'rear'].includes(id)
  const scale = blade ? .679 : crop ? .74 : 2
  const gap = blade ? .28 : crop ? .675 : id === 'side' ? .976 : .89
  const ratio = gap * 4 / scale
  const y = blade ? 1.009 : crop ? 1.574 : .95
  const angle = faces[id] ?? 0
  blades.forEach(mesh => { mesh.visible = blade })
  floor.visible = !blade
  cast.forEach(({ root }, i) => {
    root.visible = !blade
    root.position.x = (1.5 - i) * gap + (id === 'side' ? .173 : 0)
    root.rotation.y = angle
    const skeleton = root.children[0].skeleton
    const fist = skeleton.getBoneByName('handR')
    fist.rotation.y = id === 'side' ? .831 : id === 'back' ? .565 : 1.23
    skeleton.getBoneByName('weapon').quaternion.copy(fist.quaternion)
  })
  renderer.setSize(Math.round(size * ratio), size)
  camera.top = scale / 2
  camera.bottom = -scale / 2
  camera.left = -gap * 2
  camera.right = gap * 2
  camera.position.set(0, y + (blade ? 0 : crop ? .17 : .525), -6)
  camera.lookAt(0, y, 0)
  camera.updateProjectionMatrix()
  renderer.render(scene, camera)
  return renderer.domElement.toDataURL('image/jpeg', .97)
}
