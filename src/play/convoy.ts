import { Group, type Camera, type Scene } from 'three'
import { smooth } from '../combat/geometry.ts'
import { createFighter } from '../fighters/index.ts'
import { CONVOY_SLOPE, type Match, type Raid } from '../shared.ts'
import { groundHeight } from '../world/index.ts'
import { landTrain, tethers, transmitter, weatheredMetal } from './caravan.ts'
import { retireBuffers } from './retire.ts'
import { pennant } from './standard.ts'

function build(scene: Scene) {
  const root = new Group()
  const alloy = weatheredMetal()
  const { train, drive } = landTrain(alloy)
  train.rotation.y = -Math.atan(CONVOY_SLOPE)
  const { column, dish, lens } = transmitter(alloy)
  const flag = pennant(true)
  flag.root.scale.setScalar(.72)
  flag.root.position.z = .15
  flag.root.rotation.y = Math.PI
  const rescue = new Group(), bonds = tethers(alloy)
  const prisoners = ([-1, 1] as const).map(side => {
    const fighter = createFighter('rider', { ally: side })
    fighter.root.position.set(side * .362, 0, -.28)
    fighter.root.rotation.y = Math.PI
    rescue.add(fighter.root)
    return fighter
  })
  rescue.add(flag.root, bonds)
  root.add(train, column, rescue)
  scene.add(root)
  return {
    root,
    draw(raid: Raid, waveTime: number, time: number, dt: number, camera: Camera) {
      const { x, z } = raid.convoy
      train.position.set(x, groundHeight(x, z) - .11, z)
      // Keep the camera clear when a rider backs all the way to the rim.
      const dx = camera.position.x - x
      train.visible = camera.position.z > z + dx * CONVOY_SLOPE + 2.19 || dx < -10 || dx > 5.7
      drive(x)
      const age = raid.phase === 'reinforcements' ? waveTime : raid.choice ? Infinity : 0
      const freed = raid.choice === 'riders'
      column.visible = age < (freed ? 1.15 : .75)
      if (column.visible) {
        const fall = smooth((age - (freed ? .42 : 0)) / .55)
        column.position.set(raid.relay.x, -(freed ? 2.5 : 1.1) * fall, raid.relay.z)
        column.rotation.z = freed ? 0 : fall * 1.43
        dish.rotation.y = time * 2.63
        lens.material.color.setRGB(4 + 3.5 * Math.sin(6 * time), 1.21, .16)
        lens.visible = age === 0 || freed
      }
      rescue.visible = age < (freed ? .56 : 1.14)
      if (rescue.visible) {
        const sink = smooth((age - (freed ? 0 : .41)) / (freed ? .44 : .71))
        rescue.position.set(raid.riders.x, -2.59 * sink, raid.riders.z)
        flag.flutter(time)
        flag.root.rotation.z = bonds.rotation.z = freed ? -1.37 * sink : 0
        for (const prisoner of prisoners) prisoner.kneel(dt, time)
      }
    },
    dispose() {
      for (const prisoner of prisoners) prisoner.dispose()
      retireBuffers([root], [])
      root.removeFromParent()
    },
  }
}

export function createConvoy(scene: Scene) {
  let kit: ReturnType<typeof build> | undefined
  function hide() { if (kit) kit.root.visible = false }
  return {
    hide,
    update(match: Match, dt: number, camera: Camera) {
      if (!match.raid) return hide()
      kit ??= build(scene)
      kit.root.visible = true
      kit.draw(match.raid, match.waveTime, match.time, dt, camera)
    },
    dispose() { kit?.dispose(); kit = undefined },
  }
}
