import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, DataTexture, Float32BufferAttribute,
  Group, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  RepeatWrapping, SphereGeometry, TorusGeometry, type Material,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { sequence } from '../world/field.ts'

const metal = 0x544941, plate = 0x97816a, seam = 0x292727, glass = 0x1b242a
const ivory = 0xe1c7a1, rust = 0x923e21, brass = 0xe9a342, leather = 0x533022
const quarter = Math.PI / 2

// Texture repeats in metres, so a panel, its fasteners and the pressure
// vessel underneath it all have the same grain at blade distance.
export function weatheredMetal() {
  const n = 256, pixels = new Uint8Array(n * n * 4)
  const random = sequence(836)
  for (let y = 0; y < n; ++y) {
    const groove = random() < .06 ? 39 : 0
    for (let x = 0; x < n; ++x) {
      const v = Math.floor(207 + random() * 45 - groove * random() - (random() < .018 ? 112 : 0))
      pixels.set([v, v, v, 255], (y * n + x) * 4)
    }
  }
  const map = new DataTexture(pixels, n, n)
  map.wrapS = map.wrapT = RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = LinearMipmapLinearFilter
  map.magFilter = LinearFilter
  map.needsUpdate = true
  return new MeshStandardMaterial({
    vertexColors: true, map, bumpMap: map, bumpScale: .012, roughness: .64, metalness: .31,
  })
}

// Bake the fittings of each independently moving body into one draw.
export class Assembly {
  private parts: BufferGeometry[] = []

  add(source: BufferGeometry, color: number, x: number, y: number, z: number, rx = 0, rz = 0, ry = 0) {
    const g = source.index ? source.toNonIndexed() : source
    if (g !== source) source.dispose()
    g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z)
    const p = g.getAttribute('position'), uv = g.getAttribute('uv')
    const rgb = new Color(color)
    const colors = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      rgb.toArray(colors, i * 3)
      uv.setXY(i, p.getX(i) + .57 * p.getZ(i), p.getY(i) + .09 * p.getZ(i))
    }
    g.setAttribute('color', new Float32BufferAttribute(colors, 3))
    this.parts.push(g)
  }

  box(color: number, x: number, y: number, z: number, w: number, h: number, d: number, r = 0, tilt = 0) {
    this.add(r ? new RoundedBoxGeometry(w, h, d, 1, r) : new BoxGeometry(w, h, d), color, x, y, z, 0, tilt)
  }

  drum(color: number, x: number, y: number, z: number, r: number, h: number, rx = 0, rz = 0, top = r) {
    this.add(new CylinderGeometry(top, r, h, 16), color, x, y, z, rx, rz)
  }

  bake(material: Material) {
    const mesh = new Mesh(mergeGeometries(this.parts), material)
    mesh.castShadow = mesh.receiveShadow = true
    for (const g of this.parts) g.dispose()
    this.parts.length = 0
    return mesh
  }
}

export function landTrain(material: Material) {
  const frame = new Assembly(), lights = new Assembly(), belt = new Assembly(), hubs = new Assembly()
  const train = new Group()
  // Rotate one shared hub pattern for every road wheel.
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3
    hubs.drum(metal, .173 * Math.sin(a), .173 * Math.cos(a), 0, .038, .021, quarter)
    hubs.drum(plate, .086 * Math.sin(a), .086 * Math.cos(a), .027, .015, .038, quarter)
  }
  hubs.drum(seam, 0, 0, .041, .059, .036, quarter)
  const hub = hubs.bake(material)
  const wheels: number[] = []
  for (const x of [-6.1, 1.55]) {
    frame.box(seam, x, 1.04, 0, 6.66, .52, 2.83, .15)
    frame.box(metal, x, 1.31, 0, 6.9, .21, 3.26, .065)
    for (const side of [-1, 1]) {
      for (const dx of [-1.73, 1.73]) {
        const axle = x + dx
        frame.box(seam, axle, .58, side * 1.36, 3.21, 1.2, .77, .33)
        frame.box(metal, axle, .58, side * 1.742, 3.02, .89, .05, .024)
        for (let i = -2; i <= 2; i++) {
          const px = axle + i * .57
          frame.drum(seam, px, .53, side * 1.78, .286, .09, quarter)
          frame.drum(0x77695a, px, .53, side * 1.836, .229, .051, quarter)
          frame.drum(metal, px, .53, side * 1.865, .131, .067, quarter)
          if (side > 0) wheels.push(px)
        }
        frame.box(plate, axle, 1.17, 1.59 * side, 3.35, .34, .71, .085)
        for (let i = -7; i <= 7; i++) {
          frame.box(0x453e38, axle + i * .197, .949, 1.792 * side, .161, .094, .107)
        }
        for (const end of [-1, 1]) {
          for (let i = -3; i <= 3; i++) {
            const a = i * .35
            frame.box(metal, axle + end * (1.113 + .475 * Math.cos(a)), .545 + .465 * Math.sin(a),
              1.374 * side, .113, .141, .881, 0, end * a)
          }
          frame.box(seam, axle + end * .98, 1.11, side * 1.957, .46, .085, .045)
          frame.drum(0x675343, axle + end * .68, .723, side * 1.932, .056, .813, 0, end * .731)
        }
        for (let i = -6; i <= 6; i++) {
          belt.box(metal, axle + i * .212, .122, 1.37 * side, .156, .125, .905)
        }
        for (const n of [-1, 1]) {
          frame.box(rust, axle + n * 1.32, 1.17, 1.95 * side, .17, .29, .03, 0, -.35)
          lights.box(ivory, axle + n * 1.52, 1.17, 1.955 * side, .133, .091, .05)
        }
      }
    }
  }
  for (const x of [-8.2, -6.96, -5.22, -4.05]) {
    frame.drum(0x836f57, x, 2.45, 0, 1.197, .044, 0, quarter)
    frame.drum(0xb5a07c, x + .032, 2.45, 0, 1.197, .015, 0, quarter)
  }
  frame.drum(seam, -2.275, 1.04, 0, .23, 1.3, 0, quarter)
  // Articulated tanker. Recess the cylinder caps behind the end guards.
  frame.drum(plate, -6.1, 2.45, 0, 1.188, 6.08, 0, quarter)
  for (const x of [-9.07, -7.77, -6.1, -4.43, -3.13]) {
    frame.drum(metal, x, 2.45, 0, 1.239, .115, 0, quarter)
    frame.drum(ivory, x, 2.45, 0, 1.247, .025, 0, quarter)
  }
  for (const x of [-8.58, -3.62]) frame.drum(rust, x, 2.45, 0, 1.192, .286, 0, quarter)
  for (const x of [-7.3, -5]) {
    frame.drum(seam, x, 3.62, 0, .39, .21)
    frame.drum(plate, x, 3.75, 0, .47, .08)
  }
  for (const s of [-1, 1]) {
    for (const y of [1.64, 1.84]) frame.drum(metal, -6.1, y, 1.28 * s, .073, 6.32, 0, quarter)
    for (const x of [-9.16, -7.78, -4.42, -3.04]) {
      frame.box(metal, x, 2.04, 1.292 * s, .113, 1.29, .211)
    }
    for (const x of [-6.46, -5.74]) frame.drum(metal, x, 2.71, 1.44 * s, .046, 2.81)
    for (let i = 0; i < 10; ++i) frame.drum(ivory, -6.1, 1.54 + .27 * i, 1.44 * s, .025, .72, 0, quarter)
  }
  // Forward cab with short brow, smoked glazing and angled blast plates.
  frame.box(metal, 1.54, 1.94, 0, 6.27, 1.16, 2.93, .225)
  frame.box(plate, -.25, 2.55, 0, 2.99, 2.01, 3.18, .21)
  frame.box(plate, 2.84, 2.62, 0, 3.24, 1.33, 3.04, .185)
  frame.box(glass, 2.78, 3.36, 0, 3.14, .64, 2.93, .11)
  frame.box(plate, 2.56, 3.75, 0, 3.67, .28, 3.21, .109)
  frame.box(metal, 4.38, 2.27, 0, .55, 1.62, 3.17, .14, .37)
  frame.box(seam, 4.99, 1.51, 0, .54, .47, 3.48, .14)
  for (const s of [-1, 1]) {
    for (const x of [1.41, 2.38, 3.35, 4.16]) frame.box(metal, x, 3.4, s * 1.482, .104, .75, .106, 0, .22)
    for (const x of [-.9, .44, 1.97, 3.55]) {
      frame.box(seam, x, 2.26, s * 1.601, 1.25, 1.46, .05, .024)
      frame.box(plate, x, 2.26, s * 1.63, 1.195, 1.391, .076, .036)
      for (const dx of [-.49, .49]) for (const y of [1.68, 2.84]) {
        frame.drum(metal, x + dx, y, s * 1.68, .034, .032, quarter)
      }
    }
    for (let i = 0; i < 7; i++) {
      for (const x of [-.9, .44]) frame.box(metal, x, 1.86 + i * .132, 1.684 * s, 1, .07, .087)
    }
    for (let i = 0; i < 3; i++) frame.box(rust, 3.13 + i * .312, 2.27, s * 1.68, .18, 1.27, .026, 0, -.27)
    frame.box(rust, 1.97, 2.23, s * 1.68, .61, .61, .03, 0, Math.PI / 4)
    frame.box(ivory, 1.97, 2.23, s * 1.70, .31, .31, .03, 0, Math.PI / 4)
    frame.drum(metal, -1.81, 3.12, 1.23 * s, .126, 2.66)
    frame.drum(seam, -1.81, 4.26, 1.23 * s, .147, .47)
    lights.box(ivory, 4.58, 2.53, s * 1.42, .3, .139, .45)
    lights.box(rust, -9.42, 1.42, s * 1.45, .076, .137, .29)
  }
  frame.drum(seam, .1, 3.61, 0, .63, .24)
  frame.drum(plate, .1, 3.89, 0, .52, .35, 0, 0, .32)
  frame.drum(metal, .1, 4.83, 0, .073, 1.84, 0, 0, .043)
  frame.drum(brass, .1, 5.48, 0, .093, .16)
  lights.drum(brass, .1, 5.69, 0, .085, .22)
  // Sill, rain gutters and protective bars along the cab.
  for (const side of [-1, 1]) {
    frame.drum(metal, 2.77, 3.075, 1.582 * side, .05, 3.32, 0, quarter)
    frame.drum(ivory, 2.81, 3.655, 1.582 * side, .026, 3.51, 0, quarter)
    frame.box(metal, 1.97, 2.8, 1.728 * side, .568, .09, .073)
    for (const x of [1.455, 2.5]) {
      for (const y of [1.95, 2.36, 2.67]) frame.box(metal, x, y, 1.713 * side, .095, .232, .09, .023)
    }
    for (let i = 0; i < 5; i++) {
      frame.box(metal, -1.26 + i * .521, 3.252, 1.591 * side, .416, .184, .051)
      frame.box(seam, -1.26 + i * .521, 3.252, 1.633 * side, .358, .076, .052)
    }
    for (const x of [-8.85, -7, -5.5, -3.4]) frame.drum(metal, x, 3.784, .676 * side, .026, .821)
    frame.drum(metal, -6.114, 4.18, .678 * side, .028, 5.53, 0, quarter)
  }
  const treads = belt.bake(material)
  train.add(frame.bake(material), treads, lights.bake(new MeshBasicMaterial({ vertexColors: true })))
  // A shared wheel batch keeps the moving parts independent of the hull.
  const rollers = new InstancedMesh(hub.geometry, material, wheels.length)
  rollers.castShadow = rollers.receiveShadow = true
  train.add(rollers)
  let position = NaN
  function drive(x: number) {
    if (position === x) return
    position = x
    treads.position.x = -(x % .212)
    wheels.forEach((px, i) => {
      hub.position.set(px, .53, 1.87)
      hub.rotation.z = -x / .286 + .146 * i
      hub.updateMatrix()
      rollers.setMatrixAt(i, hub.matrix)
    })
    rollers.instanceMatrix.needsUpdate = true
  }
  return { train, drive }
}

export function transmitter(material: Material) {
  const tower = new Assembly(), fins = new Assembly()
  for (let i = 0; i < 4; i++) {
    const a = i * quarter
    const x = Math.cos(a), z = Math.sin(a)
    tower.add(new BoxGeometry(.109, .92, .117), metal, .293 * x, .401, .293 * z, 0, .319, -a)
    tower.add(new BoxGeometry(.176, .134, .159), brass, .414 * x, .069, .414 * z, 0, .319, -a)
    tower.add(new BoxGeometry(.102, .82, .095), plate, .302 * x, .97, .302 * z)
  }
  tower.drum(seam, 0, .849, 0, .279, 1.308)
  for (const y of [.52, .69, 1.21, 1.38]) tower.drum(plate, 0, y, 0, .365, .117)
  for (const y of [.81, .914, 1.018, 1.122]) tower.drum(brass, 0, y, 0, .305, .024)
  tower.drum(metal, 0, 1.503, 0, .316, .207, 0, 0, .131)
  tower.drum(seam, 0, 1.88, 0, .071, .7)
  fins.drum(brass, 0, 0, 0, .103, .23, quarter)
  fins.add(new TorusGeometry(.348, .028, 7, 32), brass, 0, 0, 0)
  fins.add(new TorusGeometry(.304, .015, 6, 32), plate, 0, 0, 0)
  for (let i = 0; i < 4; i++) fins.box(metal, 0, 0, 0, .67, .027, .029, 0, i * Math.PI / 4)
  const dish = fins.bake(material)
  dish.position.y = 1.942
  const lens = new Mesh(new SphereGeometry(.092, 16, 10), new MeshBasicMaterial({ color: 0xffc264 }))
  lens.position.z = .12
  dish.add(lens)
  const column = tower.bake(material)
  column.add(dish)
  return { column, dish, lens }
}

export function tethers(material: Material) {
  const post = new Assembly()
  post.drum(seam, 0, .818, .15, .08, 1.64, 0, 0, .062)
  for (const y of [.18, .46, 1.21, 1.41, 1.62]) post.drum(brass, 0, y, .15, .104, .071)
  for (let i = 0; i < 9; ++i) post.drum(i % 2 ? ivory : leather, 0, .75 + .046 * i, .15, .104, .045)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; ++i) {
      post.add(new TorusGeometry(.116, .014, 6, 24), leather, s * .362, .552, .123 - .032 * i, 0, 0)
      post.drum(i === 1 ? ivory : leather, .192 * s, .682 + i * .028, .13 - i * .016, .017, .449, 0, s * .84)
    }
  }
  return post.bake(material)
}
