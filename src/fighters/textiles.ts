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
    const drift = noise(x, y, 64)
    const grain8 = noise(x + 6 * drift, y, 8)
    const pores = noise(x, y, 2)
    const stain = noise(x + 23, y + 17, 128) + 0.75 * noise(x + 13 * drift, y, 32)
    const deposit = noise(x + 17, y - 21, 64) + 0.76 * noise(x, y + 3 * grain8, 16)
    const crease = Math.max(0, 1 - 10 * Math.abs(grain8 + 0.32 * pores))
    wear[i] = 128 + 107 * stain + 68 * grain8 + 45 * pores + 42 * fine
    wear[i + 1] = Math.max(0, fine + grain8 * 0.18 - 0.507) * 3050
    wear[i + 2] = 88 + 181 * deposit + 78 * grain8 + 66 * fine
    wear[i + 3] = 151 + 72 * grain8 + 79 * pores + 66 * fine - 79 * crease

    // Two over, two under. Stagger the floats, let bundles of yarn tighten
    // together and add occasional thicker strands to break up the diagonal.
    const warp = x + 3.8 * drift + 0.35 * grain8
    const weft = y + 3.4 * noise(x, y + 33, 64) + 0.38 * pores
    const top = 0.5 + 0.5 * Math.sin((warp + weft) * tau / 16)
    const u = Math.cos(warp * tau / 4), v = Math.cos(weft * tau / 4)
    const slub = noise(warp, y, 4, 64) + 0.68 * noise(x, weft, 32, 4)
    const ribs = noise(warp, y, 8, 128)
    const thread = top * u + (1 - top) * v
    yarn[j] = thread + 0.45 * slub + 0.71 * ribs + 0.73 * fine
    relief[i + 2] = 128 + 50 * thread + 82 * slub + 54 * ribs + 52 * fine

    // Thin, translucent growth bands. The long axis follows the blade, with
    // a wider meander crossing its bevels. The other finishes ignore alpha.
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

  // Scuffs have a common direction within a cluster and taper at both ends.
  for (let group = 0; group < 145; group++) {
    const x = random() * size, y = random() * size
    const angle = random() * Math.PI, width = 1 + random() * 3
    const length = 4 + random() ** 3 * 55
    for (let k = 0; k < width; k++) {
      const offset = k * (random() * 5.1)
      const dx = Math.cos(angle + k * 0.016), dy = Math.sin(angle + k * 0.016)
      for (let l = 0; l < length; l++) {
        const a = Math.round(x + dx * l + dy * offset)
        const b = Math.round(y + dy * l - dx * offset)
        const i = 4 * index(a, b) + 1
        const mark = Math.sin(l / length * Math.PI) * (96 + random() * 159)
        wear[i] = Math.max(wear[i], mark)
      }
    }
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
