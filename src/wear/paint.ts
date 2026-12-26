import type { BufferGeometry } from 'three'
import type { Attack } from '../shared.ts'
import { belt, blade, chest, helmet, shoulder, size } from './surface.ts'

// Trace the actual cutting edge once per shared weapon, including the bow
// and taper. Each forged cross section has a common Y and a -Z cutting edge.
const profiles = new WeakMap<BufferGeometry, number[]>()
export function edgeProfile(geometry: BufferGeometry, weapon: number) {
  const known = profiles.get(geometry)
  if (known) return known
  const position = geometry.getAttribute('position'), joint = geometry.getAttribute('skinIndex')
  const rows = new Map<number, number>()
  for (let i = 0; i < position.count; i++) {
    if (joint.getX(i) !== weapon || position.getY(i) < blade.start) continue
    const x = Math.round((position.getY(i) - blade.start) * blade.scale)
    const y = blade.middle + position.getZ(i) * blade.across
    rows.set(x, Math.min(rows.get(x) ?? Infinity, y))
  }
  const edge: number[] = []
  let previous = 0
  for (const [x, y] of [...rows].sort(([a], [b]) => a - b)) {
    const from = edge[previous] ?? y
    for (let i = previous; i < x; i++) edge[i] = from + (y - from) * (i - previous) / (x - previous)
    edge[x] = y
    previous = x
  }
  profiles.set(geometry, edge)
  return edge
}

const groove = 0, lip = 1, red = 2, dust = 3

/** Rasterise on contact only. The channels hold coverage, never lit colour. */
export function brush(pixels: Uint8Array, seed: number, blood: boolean) {
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  let bottom = 0, top = 0, left = 0, right = size
  let wrap = size

  function dab(x: number, y: number, radius: number, channel: number, strength: number) {
    const end = Math.min(top, y + radius + 0.5)
    for (let j = Math.max(bottom, Math.ceil(y - radius - 0.5)); j <= end; j++) {
      const dy = j - y
      for (let i = Math.ceil(x - radius - 0.5); i <= x + radius + 0.5; i++) {
        const d = (i - x) ** 2 + dy * dy
        const alpha = (radius * radius + radius - d) / (2 * radius)
        if (alpha <= 0) continue
        if (!wrap && (i < left || i >= right)) continue
        const column = wrap ? left + ((i - left) & (wrap - 1)) : i
        const idx = 4 * (j * size + column) + channel
        const value = Math.max(pixels[idx], strength * Math.min(1, alpha))
        pixels[idx] = value
        // A small wrap gutter keeps the helmet's rear seam continuous
        // under filtering without painting either independent shoulder.
        if (wrap === helmet.width) {
          if (column < left + 4) pixels[idx + 4 * wrap] = value
          if (column >= left + wrap - 4) pixels[idx - 4 * wrap] = value
        }
      }
    }
  }

  function streak(x: number, y: number, angle: number, length: number, width: number,
    channel: number, strength: number) {
    const dx = Math.cos(angle), dy = Math.sin(angle)
    for (let i = 0; i < length; i++) {
      const t = i / length, d = i - length * .5
      const radius = width * (4 * t * (1 - t)) * (.74 + .5 * random())
      if (radius > .1) dab(x + d * dx, y + d * dy, radius, channel, strength * (.7 + random() * .3))
    }
  }

  // Deposits break into an irregular main bead and a trail of smaller spots.
  function speckle(x: number, y: number, angle: number, radius: number) {
    const dx = Math.cos(angle), dy = Math.sin(angle)
    streak(x, y, angle, radius * (2.4 + random()), radius, red, 255)
    for (let i = 0; i < 12; i++) {
      const q = random() ** 2
      const t = radius * (.4 + q * 6), w = (random() - .5) * radius * (2 + 5 * q)
      dab(x + dx * t - dy * w, y + dy * t + dx * w, (.12 + random() * .49) * radius * (1 - q * .66),
        red, 146 + random() * 108)
    }
  }

  function armour(part: typeof chest, x: number, y: number, angle: number, length: number, force: number, attack: Attack) {
    bottom = part.bottom
    top = part.top
    wrap = part === helmet ? helmet.width : size
    left = (size - wrap) / 2
    // Keep the same physical width in the shorter belt strip.
    if (part === belt) force *= .74
    if (part === helmet) {
      length *= .52
      force *= .8
    }
    cut(x, y, angle, length, force, attack, part === helmet)
  }

  function cut(x: number, y: number, angle: number, length: number, force: number, attack: Attack, dry: boolean) {
    const kick = attack === 'kick'
    const dx = Math.cos(angle), dy = Math.sin(angle)
    // Stagger the broken chips and expose a fine bright lip along one side.
    for (let i = 0; i < (dry ? 12 : 27); i++) {
      const t = (random() - .5) * length, w = (random() - .5) * (kick ? 43 : 21) * force
      const channel = kick || i % 3 === 0 ? dust : i % 2 ? groove : lip
      streak(x + t * dx - w * dy, y + t * dy + w * dx, angle + random() * .24 - .12,
        length * (.035 + random() ** 2 * .39), (channel === dust ? 2.2 : .5) + random() ** 3 * force,
        channel, 50 + random() * 125)
    }
    if (kick) return
    function score(offset: number, span: number, width: number) {
      const u = x + dx * offset, v = y + dy * offset
      streak(u, v, angle, span, 4.7 * width, dust, 162)
      streak(u + dy * 2 * width, v - dx * 2 * width, angle, span * .98, 1.12 * width, lip, 255)
      streak(u, v, angle, span, 1.62 * width, groove, 255)
    }
    // The edge skips, briefly catches, then lifts away. Keep the main
    // bevel on the measured contact and the second nick much shallower.
    const partial = attack === 'reverse' || dry
    if (partial) {
      score(-.092 * length, .76 * length, force)
      score(.399 * length, .184 * length, .6 * force)
    } else score(0, length, force)
    if (!blood || dry) return
    // Keep the following pauldron scuff independent of the blood setting.
    const nextSeed = seed
    if (partial) length *= .63
    if (attack === 'collar' || partial) force *= .75
    const centre = (random() - .5) * length * .48
    const startX = x + centre * dx, startY = y + centre * dy
    streak(startX, startY, angle, length * .52, 1.86 * force, red, 229)
    for (let i = 0; i < (partial ? 5 : 12); i++) {
      const t = (random() - .5) * length * .75
      const w = (random() - .46) * (i < 3 ? 12 : 63) * force
      const r = (i < 3 ? 2.3 + random() * 2.4 : .9 + random() * 1.8) * force
      speckle(startX + t * dx - w * dy, startY + t * dy + w * dx, angle + random() - .5, r)
    }
    seed = nextSeed
  }

  function pauldron(side: number, z: number, y: number, angle: number, level: boolean) {
    bottom = 390
    top = 507
    wrap = 0
    left = side - 56
    right = side + 56
    const span = level ? 64 : 23 + 17 * random()
    cut(side + z * shoulder.across, shoulder.middle + y * shoulder.scale, angle, span, level ? 1 : .72, 'cut', true)
  }

  function weapon(edge: number[], centre: number, force: number, attack: Attack) {
    bottom = 262
    top = 378
    wrap = 0
    const spread = attack === 'sweep' ? 1.34 : attack === 'reverse' ? .61 : attack === 'collar' ? .86 : 1
    const span = (52 + 41 * random()) * force * spread
    const start = Math.max(8, Math.round(centre - span))
    const end = Math.min(Math.round(centre + span), edge.length)
    const chips = 3 + Math.floor(6 * random())
    for (let i = 0; i < chips; i++) {
      const x = Math.floor(start + random() * (end - start))
      const angle = (attack === 'reverse' ? 1.81 : .54) + random() * .9, length = 5 + random() ** 2 * 14
      streak(x, edge[x] + 2, angle, length, 1.1, groove, 199)
      streak(x + 1, edge[x] + 2, angle, length, .81, lip, 255)
    }
    if (!blood) return
    // Fresh contact wipes some of the old film off the edge. A long
    // gauntlet never turns the entire flat into a solid red stripe.
    for (let i = bottom * size * 4 + red; i < (top + 1) * size * 4; i += 4) pixels[i] *= .84
    const phase = 9 * random()
    for (let x = start; x < end; x++) {
      const falloff = 1 - ((x - centre) / span) ** 2
      const edgeY = edge[x]
      const broken = .65 + .3 * Math.sin(x * .117 + phase) + .26 * Math.sin(x * .34) + .31 * random()
      const wet = Math.max(0, falloff * broken)
      if (wet > .16) dab(x, edgeY + 1.3, 1 + 6.8 * wet, red, 155 + 98 * Math.min(1, wet))
      if (random() < .078) {
        speckle(x, edgeY + 2 + 16 * random() ** 2, 1.9 + random(), 1.1 + 3.3 * random())
      }
      if (random() < .05) streak(x, edgeY + 5, 1.9 + random(), random() * 23, 1.5, red, 195)
    }
  }

  return { random, armour, pauldron, weapon }
}
