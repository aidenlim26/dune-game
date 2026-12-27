import type { Scene } from 'three'
import { CONVOY_SLOPE, type Actor, type Army } from '../shared.ts'
import { SandBatch } from './batch.ts'
import { sandPatterns } from './patterns.ts'
import { grains, impressions, plumes, stoneFraction, terrain } from './shaders.ts'

const BOOT = 0, SCUFF = 1, FURROW = 2, BREACH = 3
const SEED = 0x178a42

// Each segment cuts two banks, even for the lightest allied spray.
const banks = {
  roll: { sheets: 1, count: 9, radius: 0.072 },
  solo: { sheets: 2, count: 26, radius: 0.127 },
  lead: { sheets: 1, count: 17, radius: 0.127 },
  wing: { sheets: 0, count: 6, radius: 0.107 },
  troop: { sheets: 0, count: 4, radius: 0.107 },
}

const isTroop = (a: Actor) => a.rank !== undefined && a.id !== 0
const compact = (a: Actor, distanceSq: number) => isTroop(a) && distanceSq >= 3 ** 2

export class Spray {
  private readonly maps = sandPatterns()
  private readonly seconds = { value: 0 }
  private readonly substrate = { value: terrain.guard }
  private readonly marks: SandBatch
  private readonly dust: SandBatch
  private readonly grit: SandBatch
  private seed = SEED
  density = 1

  constructor(scene: Scene) {
    const uniforms = {
      seconds: this.seconds, substrate: this.substrate,
      field: { value: this.maps.noise }, stamps: { value: this.maps.stamps },
    }
    this.marks = new SandBatch(scene, 'Sand impressions', -4, 224, { ...impressions, uniforms })
    this.dust = new SandBatch(scene, 'Sand plumes', 3, 320, { ...plumes, uniforms }, true)
    this.grit = new SandBatch(scene, 'Ejected grains', 3.1, 4096, { ...grains, uniforms })
  }

  setArmy(army: Army | undefined) {
    const next = terrain[army ?? 'guard']
    if (this.substrate.value === next) return false
    this.substrate.value = next
    return true
  }

  private get wet() { return this.substrate.value === terrain.captain }
  private get ash() { return this.substrate.value === terrain.heavy }

  private quietTrack(style: keyof typeof banks) {
    return this.substrate.value !== terrain.guard && (style === 'wing' || style === 'troop')
  }

  private random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  private signed() {
    return 2 * this.random() - 1
  }

  private stamp(kind: number, x: number, z: number, yaw: number, t: number,
    width: number, length: number, weight: number, life: number, side = 1) {
    if (this.wet) life *= 0.54
    this.marks.put(x, z, t, life, Math.cos(yaw), Math.sin(yaw), width / 2, length / 2,
      kind, side, weight, this.random())
  }

  private cloud(x: number, z: number, t: number, vx: number, up: number, vz: number,
    radius: number, opacity: number, life: number, drag = 3.3) {
    // Rain strips the mist out of the air. Fly ash instead loses momentum
    // quickly and spreads into a thin, wind-borne veil above the clinker.
    if (this.wet) {
      radius *= 0.69
      life *= 0.52
      opacity *= 0.46
    } else if (this.ash) {
      drag *= 1.32
      opacity *= 0.72
    }
    this.dust.put(x, z, t, life, vx, up, vz, radius, this.random(), opacity, 0, drag)
  }

  // Replace one cloud with a horizontal wavefront in the same octagon.
  private ripple(x: number, z: number, t: number, radius: number, opacity: number) {
    this.dust.put(x, z, t, 0.42 + radius * 0.39, 0, 0, 0, radius, this.random(), opacity, 2, 0)
  }

  /** Break a mass into a few cohesive sheets and a spray of smaller clods.
   * Their shared launch velocity gives each jet a legible trajectory. */
  private jet(x: number, z: number, t: number, vx: number, up: number, vz: number,
    spread: number, radius: number, sheets: number, count: number) {
    const dense = Math.round(this.density * sheets)
    const n = dense + Math.round(this.density * count)
    const wet = this.wet, ash = this.ash
    for (let i = 0; i < n; ++i) {
      const group = i < dense
      const energy = group ? 0.45 + 0.62 * this.random() : 0.29 + 0.86 * this.random()
      const jitter = spread * (group ? 0.43 : 1)
      const launch = t + this.random() * Math.min(0.053, up * 0.014)
      const ox = x + radius * this.signed(), oz = z + radius * this.signed()
      const dx = vx * (0.46 + energy * 0.54) + this.signed() * jitter
      const dz = vz * (0.46 + energy * 0.54) + this.signed() * jitter
      const dy = up * energy
      const air = 2 * dy / 9.81
      if (group) {
        const life = air * (0.53 + 0.34 * this.random())
        const width = radius * (1.18 + this.random())
        this.dust.put(ox, oz, launch, wet ? life * 0.65 : life,
          dx, dy, dz, width, this.random(), ash ? 0.75 : 0.96, 1, ash ? 0.44 : 0.27)
      } else {
        let bounce = 0.055 + this.random() * 0.15
        let size = 0.0019 + this.random() ** 3 * Math.min(0.009, 0.002 + radius * 0.042)
        const seed = this.random()
        let drag = 0.19 + this.random() * 0.21
        if (wet) {
          // Heavy fragments of the bed travel through the finer spray.
          // Both fractions disappear into the water without a second hop.
          bounce = 0
          const stone = seed < stoneFraction
          size *= stone ? 1.32 : 0.94
          drag *= stone ? 0.76 : 1.52
        } else if (ash) {
          bounce *= 0.43
          size *= 0.86
          drag *= 1.8
        }
        this.grit.put(ox, oz, launch, air * (1 + bounce), dx, dy, dz, size, seed, 0.98, bounce, drag)
      }
    }
  }

  foot(x: number, z: number, t: number, yaw: number, side: number,
    a: Actor, speed: number, distanceSq: number) {
    const scale = a.kind === 'heavy' ? 1.1 : 1
    const drive = Math.min(1, speed / 6)
    // A running line can plant nearly a hundred boots a second. Let those
    // marks fade before the next rank starts to erase the player's trail.
    const pressure = isTroop(a) && this.substrate.value !== terrain.guard ? 0.49 : 0.71
    this.stamp(BOOT, x, z, yaw + this.signed() * 0.031, t,
      scale * 0.34, scale * 0.52, pressure + this.random() * 0.18,
      isTroop(a) ? 1.4 + this.random() * 0.4 : 11 + this.random() * 4, side)
    const distant = compact(a, distanceSq)
    if (distanceSq >= (distant ? 7 : 13) ** 2 || drive < 0.13) return
    // Load the front of the sole, then throw sand back from the release.
    const dx = a.vx / speed, dz = a.vz / speed
    const push = 0.49 + drive * 1.49
    const radius = scale * (0.125 + drive * 0.311)
    const lift = t + Math.min(0.19, 0.78 / speed)
    if (distant) {
      if (this.wet) this.ripple(x, z, t, radius, 0.2)
      else this.cloud(x, z, t, -dx * push, 0.42 + drive, -dz * push, radius * 0.84, 0.38, 0.48, 4.3)
      this.jet(x, z, lift, -dx * push, 0.65 + drive * 1.57, -dz * push,
        0.34 + drive, 0.052, 0, 3 + drive * 8)
      return
    }
    const count = Math.ceil((1 + drive * 2.6) * this.density)
    if (this.wet) {
      // Split the original boot spray between the pressure front and the
      // later release. Keep one cloud slot for the wave at the planted sole.
      this.ripple(x, z, t, 0.18 + radius, 0.34 + drive * 0.2)
      this.jet(x, z, t, -dx * 0.26, 0.83 + drive * 0.89, -dz * 0.26,
        1.28 + drive * 0.66, 0.094, 0, 1 + drive * 7)
      for (let i = 1; i < count; ++i) {
        const lateral = (i % 2 ? side : -side) * (0.82 + 0.59 * drive)
        this.dust.put(x, z, t + i * 0.011, 0.12 + drive * 0.09,
          dz * lateral - dx * 0.52, 0.74 + drive * 0.71, -dx * lateral - dz * 0.52,
          0.078 + 0.039 * drive, this.random(), 0.72, 1, 0.37)
      }
    } else {
      for (let i = 0; i < count; ++i) {
        const vx = -dx * push + this.signed() * 0.73
        const vz = -dz * push + this.signed() * 0.73
        this.cloud(x, z, t + i * 0.032, vx, (0.36 + drive * 1.28) * (0.38 + this.random() * 0.68), vz,
          radius * (0.7 + this.random() * 0.6), 0.32 + 0.25 * drive, 0.33 + drive * 0.51, 4.3)
      }
    }
    this.jet(x, z, lift, -dx * push, 0.65 + drive * 1.57, -dz * push,
      0.34 + drive, 0.052, drive > 0.5 ? 2 : 0, this.wet ? 2 + drive * 13 : 5 + drive * 21)
    if (drive > 0.7) {
      this.cloud(x, z, lift, -dx * push * 1.28, 1.39, -dz * push * 1.28,
        0.43 * scale, 0.57, 0.72)
    }
  }

  /** Lay these at distance intervals. The same pattern works along any yaw. */
  trail(x: number, z: number, yaw: number, t: number, style: keyof typeof banks, turn?: number) {
    const { sheets, count, radius } = banks[style]
    const buried = style !== 'roll'
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const breadth = 1 + this.signed() * 0.14
    if (buried) {
      const quiet = this.quietTrack(style)
      this.stamp(FURROW, x, z, yaw, t, 1.29 * breadth, 0.43, quiet ? 0.43 : 0.74, quiet ? 4.6 : 8.3)
    } else {
      this.stamp(SCUFF, x, z, yaw, t, 0.79 * breadth, 0.65, 0.53, 9)
    }
    for (let side = -1; side <= 1; side += 2) {
      const shift = side * (buried ? 0.21 : 0.16) * breadth
      const bow = buried ? 0.36 + this.random() * 0.24 : 0
      const ox = x + shift * c - bow * s, oz = z - shift * s - bow * c
      const load = 1 + (turn ?? 0) * side * .38
      const lateral = (buried ? 2.35 : 1.25) * side * load
      const forward = buried ? 0.92 : -0.87
      const vx = lateral * c - s * forward, vz = -lateral * s - c * forward
      const up = (buried ? 3.55 : 1.47) * (1 + this.signed() * 0.28) * load
      this.jet(ox, oz, t, vx, up, vz, 0.88, radius, sheets, count)
      if (style === 'solo' || style === 'roll') {
        this.cloud(ox, oz, t, vx, up * 0.64, vz, buried ? 0.58 : 0.37, 0.49, buried ? 1.1 : 0.69)
      }
    }
    // Three allied furrows can cross the same sightline. Keep both banks
    // of grit and save their billowing dust for entry and emergence.
    if (style === 'lead' || style === 'wing') {
      this.cloud(x - s * 0.45, z - c * 0.45, t, -s * 1.1, 1.68, -c * 1.1,
        style === 'wing' ? 0.43 : 0.54, 0.42, 0.69)
    }
    if (turn !== undefined) {
      // Split the bow ahead of the lens. A low continuous ridge frames
      // the steering line without throwing sheets over a first-person aim.
      const lead = 1.39 + this.signed() * .12
      for (let side = -1; side <= 1; side += 2) {
        const cross = side * .19
        const spread = side * (1.67 + side * turn * .65)
        this.jet(x - s * lead + c * cross, z - c * lead - s * cross, t,
          c * spread - s * 3.4, 2.5 + side * turn, -s * spread - c * 3.4,
          .67, .125, 1, style === 'solo' ? 9 : 5)
      }
    } else if (style === 'solo' || style === 'lead') {
      const lead = 0.93 + this.random() * 0.23
      this.jet(x - s * lead, z - c * lead, t, -s * 2.92, 3.13, -c * 2.92, 1.61, 0.149,
        style === 'solo' ? 2 : 0, style === 'solo' ? 17 : 9)
    }
  }

  takeoff(x: number, z: number, yaw: number, t: number) {
    const vx = Math.sin(yaw) * 1.8, vz = Math.cos(yaw) * 1.8
    this.stamp(SCUFF, x, z, yaw, t, 0.57, 0.74, 0.72, 9)
    this.jet(x, z, t, vx, 2.2, vz, 1.4, 0.088, 4, 57)
    if (this.wet) this.ripple(x, z, t, 0.75, 0.54)
    else this.cloud(x, z, t, vx, 1.6, vz, 0.56, 0.57, 0.91)
  }

  /** Off-axis fingers leave space in front of the blade. Shallow rear jets
   * brush past the camera while the forward fans climb above the rider. */
  breach(x: number, z: number, yaw: number, t: number, rising: boolean, style: Exclude<keyof typeof banks, 'roll'>) {
    const size = rising ? 2.26 : 1.56
    const quiet = this.quietTrack(style)
    this.stamp(BREACH, x, z, yaw, t, size, size * 1.08, quiet ? 0.58 : 0.94, quiet ? 6.8 : 12)
    const wing = style === 'wing' || style === 'troop'
    const pairs = wing ? (rising ? 4 : 3) : (rising ? 8 : 5)
    for (let i = 0; i < pairs; ++i) {
      for (let side = -1; side <= 1; side += 2) {
        const u = (i + this.random() * 0.64) / pairs
        const angle = yaw + side * (0.48 + 2.4 * u)
        const dx = -Math.sin(angle), dz = -Math.cos(angle)
        const offset = 0.17 + this.random() * 0.22
        const ox = x + offset * dx, oz = z + offset * dz
        const launch = t + this.random() * (rising ? 0.061 : 0.064)
        const crest = i % 3 !== 1 && u < 0.59
        const speed = rising ? (i === 0 ? 5.48 : crest ? 2.79 : 4.81) + this.signed() * 0.88 : 2.26
        const up = rising ? (crest ? 7.52 : 4.04) + this.signed() * 1.18 : 3.08 + this.signed()
        const sweep = rising ? 1.43 : -0.66
        const vx = speed * dx - Math.sin(yaw) * sweep
        const vz = speed * dz - Math.cos(yaw) * sweep
        const wave = this.wet && i === 0 && side < 0
        if (wave) this.ripple(x, z, t, size * 0.83, wing ? 0.31 : 0.74)
        if (wing) {
          // Retain full-height ballistic crests on both sides, with a
          // narrower veil so the adjacent duel stays visible through it.
          const troop = style === 'troop'
          this.jet(ox, oz, launch, vx, up, vz, 0.91, 0.125, rising && !troop ? 1 : 0,
            troop ? (rising ? 18 : 6) : (rising ? 24 : 10))
          if (!wave) this.cloud(ox, oz, launch, vx, up * 0.32, vz, rising ? 0.56 : 0.42, 0.41, 0.98)
          continue
        }
        this.jet(ox, oz, launch, vx, up, vz, rising ? 1.14 : 0.8,
          rising ? 0.156 : 0.107, rising ? 7 : 3, rising ? 108 : 29)
        if (!wave) this.cloud(ox, oz, launch, vx * 1.3, up * 0.32, vz * 1.3,
          rising ? 0.86 : 0.59, 0.56, 1.14 + this.random() * 0.64)
        if (rising) {
          this.cloud(ox, oz, launch + 0.07, vx, up * 0.62, vz,
            0.58 + this.random() * 0.31, 0.41, 1.12 + this.random() * 0.52, 2.45)
        }
      }
    }
  }

  fall(cx: number, cz: number, yaw: number, t: number, a: Actor, hipFirst: boolean, distanceSq: number) {
    const dx = -Math.sin(yaw), dz = -Math.cos(yaw)
    const force = a.kind === 'heavy' ? 1.26 : 1
    // Keep the leading and trailing contacts when several bodies land
    // behind the foreground fight. Only the close impacts need a solid sheet.
    const distant = compact(a, distanceSq)
    const pairs = distant ? 2 : 5
    this.stamp(SCUFF, cx, cz, yaw, t, 1.21, 2.14, 0.89, 13)
    for (let i = 0; i < pairs * 2; ++i) {
      const side = i % 2 ? 1 : -1
      const shift = (i >> 1) * (0.96 / (pairs - 1)) - 0.48
      const x = cx + dx * shift - dz * side * 0.19
      const z = cz + dz * shift + dx * side * 0.19
      const vx = dx * 0.71 - dz * side * 2.16
      const vz = dz * 0.71 + dx * side * 2.16
      const at = t + (0.48 + (hipFirst ? shift : -shift)) * 0.097
      this.jet(x, z, at, vx, force * (1.88 + this.random()), vz, 0.96, 0.092, distant ? 0 : 2, distant ? 10 : 18)
      if (this.wet && !i) this.ripple(cx, cz, t, 1.13 * force, distant ? 0.27 : 0.58)
      else this.cloud(x, z, at, vx * force, 1.05 + this.random(), vz * force,
        force * (0.52 + this.random() * 0.22), distant ? 0.36 : 0.53, 1.05 + this.random() * 0.51)
    }
  }

  harvest(t: number, collapse: boolean) {
    for (const side of [-1, 1]) {
      const x = side * (collapse ? 4 + this.random() * 19 : 11.87 + this.signed() * 1.95)
      this.cloud(x, -14.82, t, side * (1.1 + this.random()), collapse ? 6 : 2.3,
        collapse ? 5 : 1.7, collapse ? 4.5 : 1.45, .39, 2.12, 1.11)
    }
  }

  wake(x: number, z: number, t: number, span: number) {
    for (const side of [-1, 1]) {
      const drift = this.random()
      this.cloud(x + side * span, z - 2 + drift * 4, t, side * (2.4 + drift * 3),
        2.9 + this.random() * 3.4, 4, 1.85 + drift, .48, 1.67, 1.2)
    }
  }

  tracks(x: number, z: number, t: number) {
    for (const side of [-1, 1]) {
      for (const back of [1.66, 9.34]) {
        this.cloud(x - back, z - back * CONVOY_SLOPE + side * 1.59, t, -2.3, 1.51 + this.random(), .68 * side, 1.29, .31, 1.84, 1.4)
      }
    }
  }

  reinforcements(a: Actor, t: number) {
    const c = Math.cos(a.yaw), s = Math.sin(a.yaw)
    // Start the bank already aloft behind the arriving line. The low leading
    // wisps briefly cover shins, then the fighters run clear of the cloud.
    const count = Math.ceil(10 + this.density * 10)
    for (let i = 0; i < count; ++i) {
      const low = i % 3 === 0
      const side = this.signed() * (low ? 0.86 : 1.6)
      const back = low ? -0.46 : this.random() * 1.36 + 0.15
      const x = a.x + s * back + c * side
      const z = a.z + c * back - s * side
      const up = low ? 0.74 : 1.1 + 2.88 * this.random()
      this.cloud(x, z, t - 0.33 - this.random() * 0.3,
        side * c - 0.44 * s, up, -side * s - 0.44 * c, low ? 0.89 : 1.26 + 0.77 * this.random(),
        low ? 0.47 : 0.66, (low ? 1.53 : 2.51) + 0.61 * this.random(), 2.1)
    }
  }

  flush(now: number) {
    this.seconds.value = now
    this.marks.flush(now)
    this.dust.flush(now)
    this.grit.flush(now)
  }

  reset() {
    this.seed = SEED
    this.seconds.value = 0
    this.marks.reset()
    this.dust.reset()
    this.grit.reset()
  }

  dispose() {
    this.marks.dispose()
    this.dust.dispose()
    this.grit.dispose()
    this.maps.noise.dispose()
    this.maps.stamps.dispose()
  }
}
