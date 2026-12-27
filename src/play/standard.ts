import {
  CylinderGeometry, DataTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, PlaneGeometry,
  RingGeometry, SRGBColorSpace, type Scene,
} from 'three'
import type { Match } from '../shared.ts'

// Keep the fine stitching independent of the coarser cloth simulation.
function weave(turquoise: boolean) {
  const width = 512, height = 256
  const pixels = new Uint8Array(width * height * 4)
  const silk = turquoise ? [21, 127, 112] : [141, 37, 26]
  const trim = turquoise ? [182, 246, 231] : [240, 192, 113]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x + .5) / width, v = Math.abs((y + .5) / height - .5)
      const border = Math.min(2 * u, 2 * (1 - u), .5 - v)
      const diamond = Math.abs(u - .3) * 1.92 + v
      const gilt = border < .018 || (border > .038 && border < .049) ||
        (diamond < .339 && diamond > .32) || (diamond < .268 && diamond > .208) ||
        diamond < .056 || (v < .008 && u > .47 && u < .882)
      const dye = gilt ? trim : silk
      const grain = ((x ^ y) & 1) * .075 + ((x * 7 + y * 3) % 11) * .009
      const thread = (1 - grain) * (!gilt && border < .08 ? .65 : 1)
      const i = (y * width + x) * 4
      for (let k = 0; k < 3; k++) pixels[i + k] = dye[k] * thread
      pixels[i + 3] = 255
    }
  }
  const map = new DataTexture(pixels, width, height)
  map.generateMipmaps = true
  map.minFilter = LinearMipmapLinearFilter
  map.magFilter = LinearFilter
  map.colorSpace = SRGBColorSpace
  map.needsUpdate = true
  return map
}

/** A fixed mast marks the far lip of the capture area. In an escort the
 * smaller turquoise pennant travels with the rider carrying it. */
export function pennant(turquoise: boolean) {
  const root = new Group()
  const bronze = new MeshStandardMaterial({ color: 0xa9773c, metalness: .62, roughness: .34 })
  const shaft = new Mesh(new CylinderGeometry(.016, .03, 3.25, 8), bronze)
  shaft.position.y = 1.625
  const finial = new Mesh(new OctahedronGeometry(.084), bronze)
  finial.scale.y = 2.2
  finial.position.y = 3.32
  const fabric = new PlaneGeometry(1, 1, 32, 14)
  const uv = fabric.getAttribute('uv')
  const positions = fabric.getAttribute('position')
  const cloth = new Mesh(fabric, new MeshStandardMaterial({
    map: weave(turquoise), side: DoubleSide, roughness: .94, emissive: turquoise ? 0x052421 : 0x300f04,
  }))
  cloth.castShadow = shaft.castShadow = true
  root.add(shaft, finial, cloth)
  if (turquoise) root.scale.set(.52, .49, .52)
  function flutter(time: number) {
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), v = uv.getY(i) - .5
      const edge = Math.max(0, 1 - Math.abs(v) * 2) * u ** 4
      const x = u * 1.36 - .37 * edge
      const wave = Math.sin(x * 7 - time * 5.3 + v * 1.6)
      positions.setXYZ(i, x, 2.81 + v * .7 - u * (.18 - wave * .045), x * (.135 * wave + .03))
    }
    positions.needsUpdate = true
    fabric.computeVertexNormals()
  }
  return { root, flutter }
}

export function createStandard(scene: Scene) {
  const root = new Group()
  const flag = pennant(false), sash = pennant(true)
  const circle = new Mesh(new RingGeometry(.979, 1, 96), new MeshBasicMaterial({
    color: 0xffce71, side: DoubleSide, transparent: true, opacity: .88, depthWrite: false,
  }))
  const arc = new Mesh(new RingGeometry(.942, .971, 96), new MeshBasicMaterial({
    color: 0x8fffeb, side: DoubleSide, transparent: true, opacity: .94, depthWrite: false,
  }))
  circle.rotation.x = arc.rotation.x = -Math.PI / 2
  root.add(circle, arc, flag.root, sash.root)
  root.visible = false
  scene.add(root)
  return {
    hide() { root.visible = false },
    update(match: Match, time: number) {
      const goal = match.objective
      root.visible = !!goal && !goal.eliminationOnly
      if (!goal || goal.eliminationOnly) return
      const { x, z, radius } = goal.zone
      circle.position.set(x, .045, z)
      arc.position.copy(circle.position)
      circle.scale.setScalar(radius)
      arc.scale.copy(circle.scale)
      arc.geometry.setDrawRange(0, Math.round(goal.progress * 96) * 6)
      flag.root.position.set(x, 0, z - radius)
      flag.flutter(time)
      const bearer = goal.escort === undefined ? null : match.actors[goal.escort]
      sash.root.visible = !!bearer && bearer.hp > 0
      if (!sash.root.visible || !bearer) return
      const c = Math.cos(bearer.yaw), s = Math.sin(bearer.yaw)
      sash.root.position.set(bearer.x + s * .22 - c * .13, 1.04, bearer.z + c * .22 + s * .13)
      sash.flutter(time + .27)
    },
    dispose() {
      root.removeFromParent()
      const materials = new Set()
      root.traverse(part => {
        if (part instanceof Mesh) {
          part.geometry.dispose()
          if (!materials.has(part.material)) {
            part.material.map?.dispose()
            part.material.dispose()
          }
          materials.add(part.material)
        }
      })
    },
  }
}
