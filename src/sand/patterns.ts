import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three'

const SIZE = 256
const HALF = SIZE / 2
const sat = (n: number) => Math.max(0, Math.min(1, n))

function texture(name: string, rgba: Uint8Array) {
  const map = new DataTexture(rgba, SIZE, SIZE)
  map.name = name
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

/** One tileable field at four scales, from suspended fines to coarse grit. */
function turbulence() {
  let state = 14838
  const grid = Float32Array.from({ length: SIZE * SIZE }, () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  })
  function sample(x: number, y: number, period: number) {
    const u = x * period / SIZE, v = y * period / SIZE
    const i = u | 0, j = v | 0
    const a = u - i, b = v - j
    const f = a * a * (3 - 2 * a), g = b * b * (3 - 2 * b)
    const k = (i + 1) % period, t = j * SIZE, s = ((j + 1) % period) * SIZE
    return (1 - g) * (grid[t + i] * (1 - f) + grid[t + k] * f)
      + g * (grid[s + i] * (1 - f) + grid[s + k] * f)
  }
  const pixels = new Uint8Array(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; ++y) {
    for (let x = 0; x < SIZE; ++x) {
      const i = y * SIZE + x
      const fine = sample(x, y, 64) * 0.69 + sample(x, y, 128) * 0.31
      const mid = sample(x, y, 16) * 0.45 + sample(x, y, 32) * 0.37 + fine * 0.18
      pixels[i * 4] = (sample(x, y, 8) * 0.6 + mid * 0.4) * 255
      pixels[i * 4 + 1] = mid * 255
      pixels[i * 4 + 2] = fine * 255
      pixels[i * 4 + 3] = grid[i] * 255
    }
  }
  return pixels
}

// Stamp coordinates run from -1 to +1. Positive v points toward the toe.
// Sculpt a height field once, storing slopes so the low sun stays world fixed.
function relief(noise: Uint8Array) {
  const data = new Uint8Array(SIZE * SIZE * 4)
  const height = new Float32Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; ++y) {
    for (let x = 0; x < SIZE; ++x) {
      const i = y * SIZE + x
      const u = ((x % HALF) + 0.5) * 2 / HALF - 1
      const v = ((y % HALF) + 0.5) * 2 / HALF - 1
      const roll = noise[4 * i] / 255 - 0.5, clod = noise[4 * i + 1] / 255 - 0.5
      const grit = noise[4 * i + 2] / 255 - 0.5, fleck = noise[4 * i + 3] / 255 - 0.5
      const rough = 0.14 * roll + 0.12 * clod + 0.08 * grit + 0.04 * fleck
      const edge = sat(7 * (0.94 - Math.max(Math.abs(u), Math.abs(v))))
      let d: number, floor = 1, rim = 1, width = 0.12
      if (y < HALF && x < HALF) {
        // 14 x 30 cm worn sole. Separate the heel, curve the instep and
        // leave a few shallow transverse ribs where sand survived compression.
        const arch = Math.exp(-55 * (v + 0.12) ** 2)
        const a = (u + arch * 0.054 - 0.04 * v) / (0.426 - arch * 0.079)
        d = (Math.pow(Math.abs(a) ** 2.8 + Math.abs(v * 1.68) ** 2.8, 1 / 2.8) - 1) * 0.46
        d += rough * 0.56
        floor = 0.93 - 0.19 * arch - 0.48 * Math.exp(-620 * (v + 0.19) ** 2)
          - 0.16 * Math.max(0, Math.cos((v + Math.abs(u) * 0.19) * 48))
        rim = 0.69 + 0.28 * v
        width = 0.08
      } else if (y < HALF) {
        // Sliding shoulders and hips drag streaks along the direction of travel.
        d = Math.sqrt(u * u + v * v * 0.68) - 0.47 + rough * 2.2
        floor = 0.65 + 0.23 * Math.sin(31 * u + 1.3 * v + clod)
      } else if (x < HALF) {
        // A buried wake rolls two banks out of the trench.
        d = Math.abs(u + roll * 0.07) - 0.4 + rough * 1.25
        rim = 1.15
        width = 0.17
        floor = 0.56 + 0.19 * Math.cos(14 * u + 4 * roll)
      } else {
        // Breach and entry have a broken lip, torn into radial fingers.
        const angle = Math.atan2(u, v)
        const finger = Math.sin(angle * 11 + 1.3) * Math.sin(angle * 7)
        d = Math.sqrt(u * u + v * v) - 0.49 + rough * 1.9 + 0.072 * finger
        rim = 1.2 + finger * 0.55
        width = 0.16
      }
      const wall = sat(0.5 - d / (width * 1.6))
      const lip = Math.exp(-(((d - width * 0.57) / width) ** 2))
      const flakes = sat(1 - Math.abs(d - width) / (width * 3))
        * sat(4 * (grit + fleck * 0.39 - 0.24))
      const print = wall * floor
      height[i] = edge * (lip * rim * (0.65 + 1.45 * clod) + flakes * 0.61
        - print * (1 + 0.18 * grit) + (wall + lip) * 0.06 * fleck)
      data[4 * i + 2] = 255 * sat(edge * (0.72 * print + 0.27 * flakes))
      data[4 * i + 3] = 255 * sat(edge * (lip + wall + flakes))
    }
  }
  for (let i = SIZE; i < height.length - SIZE; ++i) {
    data[4 * i] = 255 * sat(0.502 + (height[i - 1] - height[i + 1]) * 0.91)
    data[4 * i + 1] = 255 * sat(0.502 + (height[i - SIZE] - height[i + SIZE]) * 0.91)
  }
  const map = texture('Sole, scuff, furrow and breach', data)
  map.anisotropy = 4
  return map
}

export function sandPatterns() {
  const pixels = turbulence()
  const noise = texture('Suspended grit', pixels)
  noise.wrapS = noise.wrapT = RepeatWrapping
  return { noise, stamps: relief(pixels) }
}
