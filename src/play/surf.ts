import { CylinderGeometry, Group, Mesh, MeshBasicMaterial, type Material } from 'three'
import { worm } from './worm.ts'
import { smooth } from '../combat/geometry.ts'
import { RELOAD, rideHeight, wingPosition } from '../combat/basin.ts'
import type { Actor, Harvest } from '../shared.ts'
import { Assembly } from './caravan.ts'

const half = Math.PI / 2

export function launcher(material: Material) {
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

export function sandCharge(metal: Material) {
  const root = new Group()
  const tube = launcher(metal)
  const mount = worm(false)
  root.add(mount.group,tube)
  const wings = ([-1,1] as const).map(side => {
    const body = worm(true)
    root.add(body.group)
    const lines = new Assembly()
    for (const hand of [-1, 1]) {
      lines.drum(0x3e291a, .175 + hand * .33, .56, -.74, .025, 1.71, .42, hand * .39)
      lines.drum(0x997556, .175 + hand * .33, .56, -.74, .009, 1.71, .44, hand * .4)
    }
    const reins = lines.bake(metal)
    root.add(reins)
    return { body, reins, side }
  })
  return {
    root,
    draw(h: Harvest, time: number, player: Actor, aim: number, pov: boolean) {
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
      const side = pov ? .36 : .243
      tube.position.set(player.x+Math.cos(yaw)*side-Math.sin(yaw)*forward,
        y + (pov ? 1.286 : 1.494) + Math.sin(aim)*forward, player.z-Math.sin(yaw)*side-Math.cos(yaw)*forward)
      tube.rotation.set(aim+.135*kick-.36*sink,yaw,0,'YXZ')
      tube.visible = elapsed < .24
      for (const { body, reins, side } of wings) {
        const { x, z, yaw, height } = wingPosition(player, time, side)
        body.group.position.set(x, -6.1*sink, z)
        body.group.rotation.y = yaw
        body.draw(time + side*.47, 3.88, height, side*2)
        reins.visible = h.phase === 'ride'
        reins.position.set(x, height, z)
        reins.rotation.y = yaw
      }
    },
  }
}
