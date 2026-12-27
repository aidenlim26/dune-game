import {
  BufferGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, TorusGeometry, Vector3, type Material,
} from 'three'
import { smooth } from '../combat/geometry.ts'
import { RELOAD, rideHeight, wingPosition } from '../combat/basin.ts'
import { createFighter } from '../fighters/index.ts'
import type { Actor, Harvest } from '../shared.ts'
import { sequence } from '../world/field.ts'
import { Assembly } from './caravan.ts'

const half = Math.PI / 2

function launcher(material: Material) {
  const a = new Assembly()
  const shell = 0x786953, trim = 0xc9ae80, dark = 0x292725
  a.drum(shell,0,0,0,.113,1.42,half)
  a.drum(dark,0,0,.707,.145,.237,half,0,.182)
  a.drum(dark,0,0,-.666,.151,.245,half,0,.125)
  for (const z of [-.793,-.719,-.538,-.16,.115,.562,.77]) a.drum(trim,0,0,z,.149,.029,half)
  for (let i=0;i<9;i++) a.drum(dark,0,0,-.47+i*.034,.122,.019,half)
  a.drum(0x10100e,0,0,.835,.16,.022,half)
  a.box(dark,0,-.14,.24,.188,.077,.48,.021)
  a.box(dark,0,-.213,-.215,.083,.216,.102,.024,.12)
  a.box(shell,-.132,.052,-.22,.11,.118,.27,.018)
  a.drum(dark,-.192,.042,-.24,.056,.282,half)
  a.box(0xd5752d,0,.11,.28,.114,.023,.37)
  const tube = a.bake(material)
  const glass = new Mesh(new CylinderGeometry(.043,.043,.012,16),new MeshBasicMaterial({color:0xffbc51}))
  glass.rotation.x = half
  glass.position.set(-.193,.043,-.09)
  tube.add(glass)
  return tube
}

// A single ridged annulus is repeated along the moving spine. Its two ends
// overlap, so the scales stay joined on the tight bend back under the dune.
function segment() {
  const shape = new BufferGeometry()
  const xyz: number[] = [], rgb: number[] = [], faces: number[] = []
  const n = 72, random = sequence(593)
  const rings = [[-.62,.93,.29],[-.49,.994,.67],[-.446,1.023,1.17],[-.315,1,.82],
    [.36,.98,.74],[.408,1.014,1],[.45,.97,.47],[.57,.941,.21]]
  for (let i=0;i<n;i++) {
    const a = i*Math.PI*2/n
    const ridge = .017 * Math.sin(a*9)+.028*Math.cos(a*5) + .02*random()
    const fleck = .64 + .55*random()
    for (const [j,[z,r,k]] of rings.entries()) {
      const radius = r + ridge + random()*.008
      xyz.push(radius*Math.cos(a), radius*Math.sin(a), z+.065*Math.cos(a*5))
      const shade = new Color(i%4 ? 0x916b50 : 0x644b3a).multiplyScalar(fleck*k)
      rgb.push(shade.r,shade.g,shade.b)
      if (j) {
        const p = i*rings.length+j, q = ((i+1)%n)*rings.length+j
        faces.push(p-1,q-1,p, p,q-1,q)
      }
    }
  }
  shape.setAttribute('position',new Float32BufferAttribute(xyz,3))
  shape.setAttribute('color',new Float32BufferAttribute(rgb,3))
  shape.setIndex(faces)
  shape.computeVertexNormals()
  return shape
}

function maw() {
  const skin = new Assembly()
  skin.drum(0x1e100b,0,0,.23,.931,.36,half)
  for (let i=0;i<4;i++) {
    const r = 1-i*.149
    skin.add(new TorusGeometry(r,.092,9,64),i ? 0x44271e : 0x78523b,0,0,-.21+i*.084)
    for (let n=0;n<42;n++) {
      const a = (n+i*.63)*Math.PI/21
      const tooth = new ConeGeometry(.032,.234+.11*Math.sin(7*a)**2,5)
      tooth.rotateX(-.65).rotateZ(Math.PI+a)
      skin.add(tooth,i ? 0x825735 : 0xd6ac78,-Math.sin(a)*(r-.112),Math.cos(a)*(r-.112),-.266+i*.081)
    }
  }
  return skin.bake(new MeshStandardMaterial({vertexColors:true,roughness:.97}))
}

function worm() {
  const group = new Group()
  const shell = new InstancedMesh(segment(),new MeshStandardMaterial({vertexColors:true,roughness:.94}),36)
  shell.castShadow = shell.receiveShadow = true
  shell.frustumCulled = false
  const face = maw()
  group.add(face,shell)
  const joint = new Object3D()
  const along = new Vector3(), ahead = new Vector3()
  function draw(time: number, scale: number, high: number, bend: number) {
    const crest = high - scale
    const curve = (v: Vector3, d: number) => {
      const rise = .89 * Math.sin(time*3.5-d*.43) - .89*Math.sin(time*3.5)
      v.set(bend*d*d*.005, crest+rise*smooth(Math.abs(d)*.26)-Math.max(0,d-4)*.139, d)
    }
    for (let i=0;i<shell.count;i++) {
      const d = (i-5)*.862
      curve(along,d)
      curve(ahead,d+.05)
      joint.position.copy(along)
      joint.lookAt(ahead)
      const r = scale*(1-.27*smooth(d/25))
      joint.scale.set(r,r,.968)
      joint.rotateZ(.043*i)
      joint.updateMatrix()
      shell.setMatrixAt(i,joint.matrix)
      if (!i) {
        face.position.copy(along)
        face.quaternion.copy(joint.quaternion)
        face.scale.setScalar(scale)
      }
    }
    shell.instanceMatrix.needsUpdate = true
  }
  return { group, draw }
}

export function sandCharge(metal: Material) {
  const root = new Group()
  const tube = launcher(metal)
  const mount = worm()
  root.add(mount.group,tube)
  const wings = ([-1,1] as const).map(side => {
    const body = worm(), rider = createFighter('rider',{ally:side})
    root.add(body.group,rider.root)
    return { body, rider, side }
  })
  return {
    root,
    draw(h: Harvest, time: number, dt: number, player: Actor, aim: number, pov: boolean) {
      const elapsed = h.landedAt < 0 ? 0 : time - h.landedAt
      root.visible = elapsed < .91
      if (!root.visible) return
      const y = rideHeight(time,h.landedAt)
      const sink = smooth(elapsed/.8)
      mount.group.position.set(player.x,-4.5*sink,player.z)
      mount.group.rotation.y = -player.vx*.044
      mount.draw(time,3.1,y,-player.vx*.23)
      const kick = Math.max(0,1-(RELOAD-h.reload)/.32)**2
      const yaw = player.yaw
      const forward = .21 - kick*.14
      const side = pov ? .335 : .243
      tube.position.set(player.x+Math.cos(yaw)*side-Math.sin(yaw)*forward,
        y + (pov ? 1.307 : 1.494) + Math.sin(aim)*forward, player.z-Math.sin(yaw)*side-Math.cos(yaw)*forward)
      tube.rotation.set(aim+.135*kick-.36*sink,yaw,0,'YXZ')
      tube.visible = elapsed < .24
      for (const {body,rider,side} of wings) {
        const { t, x, z } = wingPosition(player, time, side)
        const high = 3.09 + Math.sin(t*2.45)*.79
        body.group.position.set(x,-6.1*sink,z)
        body.group.rotation.y = side*(.51 + .46*Math.sin(t*.8))
        body.draw(t,3.88,high,side*2)
        rider.root.position.set(x,high - 6.1*sink,z)
        rider.root.rotation.y = body.group.rotation.y
        rider.ride(player,dt,t,0,0,sink)
      }
    },
    dispose() { for (const wing of wings) wing.rider.dispose() },
  }
}
