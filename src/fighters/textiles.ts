import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping,
} from 'three'

const size = 512, mask = size - 1
const index = (x: number, y: number) => (x & mask) + (y & mask) * size
const tau = 2 * Math.PI

function tile(data: Uint8ClampedArray, name: string) {
  const t = new DataTexture(new Uint8Array(data.buffer), size, size)
  t.name = name
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 2
  return t
}

/** Both fields are linear data. Filter slopes and coverage instead of resolving
 * individual fibres or scratches at game distance. */
function bake() {
  let seed = 1947
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const grain = Float32Array.from({ length: size * size }, () => random() - 0.5)
  const at = (x: number, y: number) => grain[index(x, y)]
  // The lattice wraps at every octave. Stretch it independently along the yarn.
  function noise(x: number, y: number, dx: number, dy = dx) {
    const a = Math.floor(x) & -dx, b = Math.floor(y) & -dy
    const s = (x - a) / dx, t = (y - b) / dy
    const u = s * s * (3 - 2 * s), v = t * t * (3 - 2 * t)
    return (1 - v) * ((1 - u) * at(a, b) + u * at(a + dx, b))
      + v * ((1 - u) * at(a, b + dy) + u * at(a + dx, b + dy))
  }

  const wear = new Uint8ClampedArray(size * size * 4)
  const relief = new Uint8ClampedArray(wear.length)
  const yarn = new Float32Array(size * size)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const j = index(x, y), i = 4 * j
    const fine = grain[j]
    // Bend the lattice independently at two scales. The long wash runs down
    // the shell, across a much smaller pattern of compressed hide and pores.
    const drift = noise(x, y, 64), cross = noise(x + 53, y + 37, 64)
    const a = x + 22 * drift, b = y + 19 * cross
    const grain8 = noise(a, b, 8)
    const pores = noise(x, y, 2)
    const stain = noise(a + 23, b + 17, 128) + 0.72 * noise(a + 5 * grain8, b, 32)
    const wash = noise(x + 5 * drift + 1.3 * grain8, b, 8, 64)
    const deposit = noise(a + 47, b - 35, 64) + 0.72 * noise(a, b + 3 * grain8, 16)
    const roll = noise(a + 4 * grain8, b + 2 * pores, 32, 16)
    const crease = Math.max(0, 1 - 8 * Math.abs(roll + 0.09 * grain8 + 0.04 * fine))
    wear[i] = 128 + 114 * stain + 57 * wash + 61 * grain8 + 32 * pores + 23 * fine
    wear[i + 1] = Math.max(0, fine + grain8 * 0.16 + deposit * 0.14 - 0.558) * 2160
    wear[i + 2] = Math.min(182, 72 + 150 * deposit + 66 * wash + 42 * grain8 + 35 * fine)
    wear[i + 3] = 142 + 76 * grain8 + 68 * pores + 45 * fine + 58 * roll - 86 * crease

    // Two over, two under. Stagger the floats, let bundles of yarn tighten
    // together and add occasional thicker strands to break up the diagonal.
    const warp = x + 8.6 * drift + 0.8 * grain8
    const weft = y + 6.9 * cross + 0.31 * pores
    const top = 0.5 + 0.5 * Math.sin((warp + weft + 6 * grain8) * tau / 16)
    const u = Math.cos(warp * tau / 4), v = Math.cos(weft * tau / 4)
    const slub = noise(warp, y, 4, 32) + 0.68 * noise(x, weft, 16, 4)
    // Long gathers and shallow tension folds survive the mips that average
    // away individual threads. Keep their shadow on the same side as relief.
    const ribs = noise(warp, y, 8, 64)
    const pull = noise(a, b + 26 * drift + 2.4 * grain8, 64, 16)
    const tuck = Math.max(0, 1 - 5 * Math.abs(pull - 0.09)) * (0.53 + cross)
    const thread = top * u + (1 - top) * v
    yarn[j] = 0.62 * thread + 0.55 * slub + 0.74 * ribs + 0.4 * fine + 3.1 * pull - 1.4 * tuck
    relief[i + 2] = 133 + 31 * thread + 58 * slub + 45 * ribs + 38 * fine + 55 * pull - 50 * tuck

    // Thin, translucent growth bands. The long axis follows the blade, with
    // a wider meander crossing its bevels. On plates these long streaks
    // modulate the polish without affecting the dye or surface relief.
    const layer = x + 16 * noise(x, y + 59, 128) + 5 * noise(x, y, 32, 64)
    const vein = 0.5 + 0.5 * Math.cos(layer * tau / 16)
    relief[i + 3] = 141 + 134 * noise(layer, y, 16, 128)
      + 82 * noise(layer, y, 4, 64) - 57 * vein ** 6 + 21 * pores
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = 4 * index(x, y)
    relief[i] = 127.5 + 47 * (yarn[index(x - 1, y)] - yarn[index(x + 1, y)])
    relief[i + 1] = 127.5 + 47 * (yarn[index(x, y - 1)] - yarn[index(x, y + 1)])
  }

  // Paint fractional pixel coverage into the tile, including across its seams.
  // A dragged grain cuts one broader furrow with broken hairlines beside it.
  function dab(x: number, y: number, radius: number, strength: number, channel: number) {
    for (let b = Math.ceil(y - radius); b <= y + radius; b++) {
      for (let a = Math.ceil(x - radius); a <= x + radius; a++) {
        const r2 = ((a - x) ** 2 + (b - y) ** 2) / (radius * radius)
        const i = 4 * index(a, b) + channel
        wear[i] = Math.max(wear[i], strength * (1 - r2))
      }
    }
  }
  for (let group = 0; group < 89; group++) {
    const x = random() * size, y = random() * size
    const angle = random() * Math.PI, width = 0.45 + random() * 2.5
    const length = 5 + random() ** 3 * 67
    const cut = 1.1 + random() ** 3 * 2.5
    for (let k = 0; k < width; k++) {
      const offset = k * (1.8 + random() * 4.3)
      const dx = Math.cos(angle + k * 0.029), dy = Math.sin(angle + k * 0.029)
      const end = k ? length * (0.37 + 0.63 * random()) : length
      for (let l = 0; l < end; l++) {
        const shift = offset + 0.5 * random()
        const pressure = Math.sin(l / end * Math.PI) * (0.41 + 0.67 * random())
        dab(x + dx * l + dy * shift, y + dy * l - dx * shift,
          0.6 + (k ? 0.62 : cut) * pressure, pressure * (k ? 162 : 270), 1)
      }
    }
  }
  // Reserve the top of the deposition channel for beads and short trails.
  // In dry light these same small pockets catch a few grains of pale dust.
  for (let i = 0; i < 880; i++) {
    const x = size * random(), y = size * random()
    const radius = 1.86 + 2.53 * random() ** 3
    const tail = radius * 8 * random() ** 9
    for (let j = 1; j < tail; j++) {
      dab(x + 0.07 * j, y + j, radius * (1 - 0.54 * j / tail), 194 - 80 * j / tail, 2)
    }
    dab(x, y, radius, 279, 2)
  }
  return { map: tile(wear, 'Pigment, scuffs, sand, grain'), normalMap: tile(relief, 'Twill slopes, yarn, nacre') }
}

let fields: ReturnType<typeof bake> | undefined

/** Texture.clone shares the source. Each wardrobe still owns its own handles,
 * so disposing the last guard cannot retire the rider's textures. */
export function surfaceMaps() {
  fields ??= bake()
  return { map: fields.map.clone(), normalMap: fields.normalMap.clone() }
}
