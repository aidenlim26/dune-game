import * as T from 'three'
import { Assembly, weatheredMetal } from '../play/caravan.ts'
import { BACK, FRONT, GATE, HALL, REAR, THRONE, TOWER, WIDTH } from '../command.ts'
import { HALL_ENTRY } from '../combat/sortie.ts'

const graphite = 0x343536, iron = 0x4c4c49, stone = 0x67655f
const night = 0x080808, pewter = 0x93918a, silver = 0xcec9ba
const sides = [-1, 1]
const lintel = 12.88
const depth = FRONT - HALL_ENTRY
const axis = (FRONT + REAR) / 2

// Each course has a single battered face. Move just the top edge back so
// the lower retaining wall stays exactly on the simulation's footprint.
function course(frame: Assembly, color: number, x: number, y: number, z: number,
  w: number, h: number, d: number, inset: number) {
  const block = new T.BoxGeometry(w, h, d)
  const p = block.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) < 0) continue
    p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * inset)
    p.setZ(i, p.getZ(i) - Math.sign(p.getZ(i)) * inset)
  }
  block.computeVertexNormals()
  frame.add(block, color, x, y, z)
}

function exterior(frame: Assembly, lights: Assembly) {
  for (const side of sides) {
    const centre = side * (HALL + WIDTH) / 2
    frame.box(night, centre, 6, axis, WIDTH - HALL - 1.5, 12, FRONT - REAR - 1.5)
    frame.box(night, side * (GATE + HALL + .68) / 2, 6.5, FRONT - depth / 2, HALL - GATE - .68, 13, depth)
    // A few deep shadow cuts break up the long, low flanks.
    for (let tier = 0; tier < 4; tier++) {
      const y = 1.55 + tier * 3
      const span = WIDTH - GATE - 3
      frame.box(night, side * (WIDTH + GATE + 3) / 2, y, FRONT - .16, span, 3, .78)
      for (let bay = 0; bay < 5; bay++) {
        const x = side * (GATE + 3 + (bay + .5) * span / 5)
        const color = (tier + bay) % 3 ? iron : 0x565551
        course(frame, color, x, y, FRONT - .36, span / 5 - .04, 2.74, 1.72, .37)
        frame.box(night, x, y - 1.1, FRONT + .49, span / 5 - .07, .18, .15)
        frame.box(stone, x, y - 1.25, FRONT + .56, span / 5 - .14, .12, .16)
        if (bay === 0 || bay === 3) {
          frame.box(night, x, y, FRONT + .34, 2.66, 1.2, .25)
          for (let j = 0; j < 5; j++) {
            frame.box(iron, x, y + .206 * (j - 2), FRONT + .52, 2.59, .105, .27)
          }
          if (tier === 2) lights.box(0xffe1b4, x, y + .1, FRONT + .47, 2.4, .08, .04)
        }
      }
      frame.box(night, centre, y + 1.46, axis, WIDTH - HALL - 1.32, .21, FRONT - REAR - .96)
      for (let j = 0; j < 9; j++) {
        const z = FRONT - (j + .5) * 8
        frame.box(iron, side * (WIDTH - .3), y, z, .6, 2.71, 7.86)
        frame.box(graphite, side * (WIDTH - .09), y, z, .18, 2.14, 7.43)
      }
    }
    for (let j = 0; j < 2; j++) {
      const x = side * (GATE + 4.5 + j * 18.6)
      frame.box(night, x, 6, FRONT + .52, 2.63, 12, .32)
      for (let i = 0; i < 4; i++) {
        frame.box(i % 2 ? graphite : stone, x + side * (i - 1.5) * .64, 6, FRONT + .8, .53, 12, .37, 0, -side * .185)
      }
    }
    // The two jambs carry a split mass above a single movable door.
    for (let i = 0; i < 3; i++) {
      const x = side * (GATE + .81 + i * .88)
      frame.box(i === 0 ? stone : graphite, x, 7, FRONT - 3.5, .86, 14, 9.72 - i * .69)
      frame.box(night, x, 6.45, FRONT + 1.37 - i * .345, .83, 12.9, .08)
      if (i === 0) lights.box(0xffdeb1, x, 6.45, FRONT + 1.42, .136, 12.9, .058)
    }
    for (let j = 0; j < 4; j++) {
      const z = FRONT - 1 - j * 2
      frame.box(iron, side * (GATE + .14), 6.5, z, .28, 13, 1.9)
    }
    // Paired overhangs expose a small wedge of light at the centre.
    frame.box(night, side * 7.1, lintel + 1, FRONT - 3, 14.2, 2, 10)
    frame.box(iron, side * 7.65, 15.95, FRONT - 4, 13.3, 5.65, 12)
    frame.box(night, side * 7.65, 16, FRONT + 2.03, 13.3, 5.35, .08)
    for (let i = 0; i < 6; i++) {
      const x = side * (2.08 + i * 2.2)
      frame.box(i % 2 ? iron : graphite, x, 15.98, FRONT + 2.24, 2.12, 5.23, .6)
      for (let j = 0; j < 4; j++) {
        frame.box(night, x, 17.14 + j * .23, FRONT + 2.55, 1.78, .08, .08)
      }
    }
    for (let row = 0; row < 3; row++) {
      frame.box(night, side * 7.65, 14.18 + row * 1.55, FRONT + 2.55, 13.3, .11, .09)
    }
  }
  lights.box(0xffefd0, 0, 15.98, FRONT + 2.2, 1.26, 5.38, .1)
  lights.box(0xffe8bd, 0, lintel - .02, FRONT + 1.17, 2.03, .05, 1.57)
  frame.box(iron, 0, 7, REAR + 1, 2 * HALL, 14, 2)
  // No open roof at the rear corners when seen from the flanks.
  frame.box(graphite, 0, 12.3, REAR + 4, 2 * WIDTH - 1.5, 2.4, 8)

  // The upper hull narrows toward the sentry socket. Stagger the courses
  // so their lower lips project over a band of dark backing.
  const lengths = [72, 68, 61, 53, 43, 34, 25]
  for (let tier = 0; tier < lengths.length; tier++) {
    const width = 2 * WIDTH - tier * 9
    const length = lengths[tier]
    const y = 13.35 + tier * 2.48
    const z = axis + tier * 1.8
    frame.box(night, 0, y, z, width - 2, 2.54, length - 2)
    course(frame, tier % 3 ? iron : stone, 0, y, z, width, 2.12, length, 1.4)
    frame.box(0x80796b, 0, y + .98, z, width - 2.5, .18, length - 2.5)
  }
  for (const side of sides) {
    const x = side * 6.35
    frame.add(new T.BoxGeometry(6.6, 27.65, 2.7), graphite, x, 23, -29.9, -.99)
    for (let i = 0; i < 5; i++) {
      frame.add(new T.BoxGeometry(.76, 27.65, .38), stone, x + side * (i - 2) * 1.29, 24.2, -29.1, -.99)
    }
  }
  frame.box(graphite, 0, 29.7, TOWER.z, 17.54, 2, 17, .39)
  for (let j = 0; j < 3; j++) {
    frame.drum(j % 2 ? iron : graphite, 0, 30.8 + j * .36, TOWER.z, 8.44 - j * .37, .35)
  }
}

function gateLeaf(frame: Assembly) {
  const w = 2 * GATE
  frame.box(night, 0, lintel / 2, FRONT - .43, w, lintel, .66)
  const rows = 8, h = lintel / rows
  for (let i = 0; i < rows; i++) {
    for (const side of sides) {
      const y = (i + .5) * h
      const x = side * GATE / 2
      frame.box(i % 3 ? graphite : iron, x, y, FRONT - .09, GATE - .12, h - .045, .24)
      frame.box(iron, x, y + .64, FRONT + .046, GATE - .17, .19, .064)
      frame.box(night, x, y - .46, FRONT + .041, GATE - .15, .135, .062)
      for (let k = 0; k < 3; k++) {
        const zx = side * (GATE - 1.6 + (k - 1) * .47)
        frame.box(stone, zx, y, FRONT + .09, .18, h - .09, .12)
      }
      const tab = side * (i % 2 ? 2.3 : 3.5)
      frame.box(night, tab, y, FRONT + .04, .64, h, .05)
      frame.box(iron, tab, y - .1, FRONT + .08, .4, h - .31, .06)
    }
  }
}

function chamber(frame: Assembly, lamps: Assembly) {
  const length = HALL_ENTRY - BACK
  const z = (HALL_ENTRY + BACK) / 2
  for (const side of sides) {
    // All low relief is behind the collision plane. Only the overhead
    // galleries project into the room.
    for (let i = 0; i < 12; i++) {
      const y = .58 + i * 1.16
      frame.box(i % 3 ? graphite : iron, side * (HALL + .47), y, z, .44, 1.12, length)
    }
    for (let i = 0; i < 7; i++) {
      const bay = HALL_ENTRY - 4 - 8 * i
      for (let j = 0; j < 3; j++) {
        const x = side * (HALL + .11)
        const seam = bay + 3 - j * .41
        frame.box(night, x, 5.8, seam, .21, 11.6, .37)
        frame.box(iron, x, 5.8, seam - .04, .22, 11.6, .17)
      }
      lamps.box(0xffe2b6, side * (HALL + .06), 8.35, bay + 3.14, .086, 4.55, .057)
      for (let i = 0; i < 5; i++) {
        const height = 1.7 + i * 1.85
        const colour = i % 2 ? graphite : iron
        frame.box(colour, side * (HALL + .12), height, bay - 1, .24, 1.8, 4.2)
        frame.box(night, side * (HALL + .1), height - .7, bay - 1, .2, .22, 4.28)
      }
      const w = HALL - 1.6
      frame.box(night, side * (HALL - w / 2), 12.52, bay, w, 1.5, 7.84)
      frame.box(iron, side * (HALL - w / 2), 13.64, bay, w, .77, 7.93)
      for (let j = 0; j < 3; j++) {
        frame.box(graphite, side * (HALL - w / 2), 11.78, bay + j * .55, w, .24, .35)
      }
    }
    for (let i = 0; i < 10; i++) {
      const width = HALL - 3.2 - i * 1.63
      const y = .32 + i * .64
      const front = BACK - .032 - i * .19
      const x = side * (3.2 + width / 2)
      frame.box(i % 2 ? iron : graphite, x, y, front - .58, width, .62, 1.16)
      frame.box(stone, x, y + .24, front, width, .06, .055)
      for (let k = 0; k < width - 1; k += 1.31) {
        frame.box(night, side * (3.85 + k), y, front + .008, .025, .37, .027)
      }
    }
  }
  for (let i = 0; i < 12; i++) {
    frame.box(i % 3 ? graphite : iron, 0, .58 + i * 1.16, BACK - 2.45, HALL * 2, 1.12, .45)
  }
  // Close the gaps between wall panels with a continuous inner liner.
  for (const side of sides) {
    frame.box(night, side * (HALL + .61), 7.2, z - 1.5, .17, 14.4, length + 3)
    frame.box(night, side * (HALL + .17), .18, z, .34, .38, length)
    frame.box(graphite, side * (HALL + .2), 7, BACK - 1.5, .4, 14, 3.1)
  }
  frame.box(night, 0, 7.2, BACK - 2.97, HALL * 2 + 1.2, 14.4, .22)
  frame.box(graphite, 0, 13.94, BACK - 1.4, HALL * 2, .4, 3.2)
  frame.box(night, 0, 14.55, z - 2.5, HALL * 2, .9, length + 5)
  lamps.box(0xffe6bb, 0, 13.97, z - 1.5, 3.18, .2, length + 3)
  throne(frame, lamps)
}

function throne(frame: Assembly, lamps: Assembly) {
  // Keep all steps and the projecting seat behind the back wall's collision
  // line. The ruler and the two capture paths occupy the flat foreground.
  const z = BACK - 1.24
  for (let i = 0; i < 7; i++) {
    const front = BACK - i * .125
    frame.box(iron, 0, .12 + i * .24, front - 1, 6.4, .234, 2)
    frame.box(pewter, 0, .22 + i * .24, front - .02, 6.4, .031, .04)
  }
  frame.box(stone, 0, 1.98, z, 3.2, .62, .92)
  frame.box(silver, 0, 2.3, z, 2.36, .088, .93)
  for (const side of sides) {
    frame.box(pewter, side * 1.4, 2.73, z, .44, .92, .91, .038)
    for (let i = 0; i < 4; i++) {
      const height = 5.2 - i * .74
      const x = side * (.39 + i * .79)
      frame.box(i ? pewter : silver, x, 1.68 + height / 2, z - .65, .75, height, .44, .04)
      frame.box(silver, x, 1.68 + height, z - .64, .76, .08, .48)
    }
    for (let i = 0; i < 4; i++) {
      frame.box(graphite, side * (3.55 + i * .81), 5.42 - i * .42, z - .58, .77, 3.09, .63)
    }
  }
  for (let i = 0; i < 9; i++) {
    const y = 7.3 + i * .74
    lamps.box(0xffedcf, 0, y, BACK - 2.12, 1.56, .66, .06)
    frame.box(stone, 0, y + .35, BACK - 2, 1.58, .047, .22)
  }
}

// One overhead slit, with a wider pool over the sovereign.
function lightShafts() {
  const vertices: number[] = [], uv: number[] = []
  for (const z of [-32, -48, -64, THRONE.z]) {
    const width = z === THRONE.z ? 5 : 2.4
    const left = [-1.57, 14, z], right = [1.57, 14, z]
    const low = [-width, .03, z + 1], high = [width, .03, z + 1]
    vertices.push(...left, ...right, ...low, ...right, ...high, ...low)
    uv.push(0,1, 1,1, 0,0, 1,1, 1,0, 0,0)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  const mat = new T.ShaderMaterial({
    blending: T.AdditiveBlending, side: T.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 coord;
      void main(){
        coord=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 coord;
      void main(){
        float width=abs(coord.x-.5);
        float a=(1.-smoothstep(.08,.5,width))*smoothstep(0.,.84,coord.y);
        gl_FragColor=vec4(1.,.8,.55,.11*a);
      }`,
  })
  return new T.Mesh(geo, mat)
}

function stoneFloor(metal: T.MeshStandardMaterial) {
  const mat = metal.clone()
  mat.color.setHex(0x302f2e)
  mat.vertexColors = false
  mat.roughness = .67
  mat.metalness = .32
  mat.onBeforeCompile = s => {
    s.vertexShader = 'varying vec2 floorUV;\n' + s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfloorUV=position.xy;')
    s.fragmentShader = 'varying vec2 floorUV;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
      // Offset courses with square tongues. Fade narrow joints into the
      // distance as each pixel covers more than the width of a seam.
      vec2 p = floorUV / vec2(1.62, 1.1);
      p.x += .5 * mod(floor(p.y), 2.);
      float tab = step(.25, fract(p.y)) * step(fract(p.y), .75);
      float end = min(abs(fract(p.y) - .25), abs(fract(p.y) - .75));
      float side = abs(fract(p.x + .12) - .06);
      p.x += .12 * tab;
      vec2 d = abs(fract(p + .5) - .5);
      vec2 fw = max(fwidth(floorUV / vec2(1.62, 1.1)), vec2(.001));
      vec2 joints = 1. - smoothstep(vec2(.002), .009 + fw, d);
      float seam = max(joints.x * min(1., .014/fw.x), joints.y * min(1., .014/fw.y));
      seam = max(seam, (1. - smoothstep(.002, .009 + fw.y, end))
                  * (1. - smoothstep(.06, .06 + fw.x, side)) * min(1., .014/fw.y));
      float aisle = 1. - smoothstep(1.48, 1.65, abs(floorUV.x));
      float pool = exp(-.13 * abs(floorUV.y - 19.) - .24 * abs(floorUV.x));
      vec3 warmth = vec3(.94, .76, .52);
      outgoingLight = (1. - seam*.77) * (.052*outgoingLight + vec3(.025) + warmth*(.11*aisle + .34*pool));
      #include <opaque_fragment>`)
  }
  const floor = new T.Mesh(new T.PlaneGeometry(HALL * 2, FRONT - BACK), mat)
  floor.position.set(0, .014, (FRONT + BACK) / 2)
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  return floor
}

export function palace(metal: T.MeshStandardMaterial) {
  const root = new T.Group()
  const frame = new Assembly(), lamps = new Assembly(), door = new Assembly(), inside = new Assembly()
  exterior(frame, lamps)
  chamber(inside, lamps)
  gateLeaf(door)
  const structure = frame.bake(metal)
  const trim = weatheredMetal()
  // The sun shadow map covers an outdoor skirmish, so apply baked
  // occlusion inside the roofed bays even on low shadow settings.
  trim.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 hallPoint;\n' + s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nhallPoint=position;')
    s.fragmentShader = 'varying vec3 hallPoint;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
      float aisle = 1. - smoothstep(2., 11., abs(hallPoint.x));
      float throne = 1. - smoothstep(-81., -68., hallPoint.z);
      float lit = aisle * throne;
      outgoingLight *= .082 + .68*lit;
      outgoingLight += vec3(.019,.017,.015) * (.2 + 1.9 * diffuseColor.r + lit);
      #include <opaque_fragment>`)
  }
  trim.color.setHex(0xa2a7ab)
  trim.roughness = .61
  trim.metalness = .5
  const inner = inside.bake(trim)
  const bright = lamps.bake(new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(2.6, 2.4, 2.1) }))
  bright.castShadow = bright.receiveShadow = false
  const gate = door.bake(metal)
  const sunWell = new T.PointLight(0xffe0ad, 216, 31, 1.73)
  sunWell.position.set(0, 8.83, THRONE.z + 2)
  const rim = new T.PointLight(0xffe1c1, 96, 39, 1.74)
  rim.position.set(0, 11, -43)
  root.add(structure, inner, bright, gate, stoneFloor(trim), lightShafts(), sunWell, rim)
  return { root, gate }
}
