import type { Finish, Point, Section, Tailor } from './tailor'
import { cloth, hide, metal, tau } from './tailor'

/** Pattern coordinates run across and down the cut. Depth is measured out
 * from the finish in metres. Reuse a cut for its piping, tabs and rivets. */
export type Cut = (u: number, v: number, depth: number) => Point

export function inset(face: Cut, left: number, right: number, top: number, bottom: number, lift = 0): Cut {
  return (u, v, d) => face(left + u * (right - left), top + v * (bottom - top), d + lift)
}

/** Put extra rows only at the rolled edges. The centre stays flat enough
 * for straps to lie on it. Darken the return where it meets the backing. */
export function panel(
  g: Tailor, mat: Finish, face: Cut, w: number, h: number, cols: number, rows: number, roll: number,
) {
  const dx = Math.min(0.24, roll * 0.68 / w), dy = Math.min(0.24, roll * 0.68 / h)
  const cut = (t: number, n: number, border: number) =>
    t === 0 || t === 1 ? t : border + (t * (n + 2) - 1) / n * (1 - 2 * border)
  g.panel(mat, cols + 2, rows + 2, w, h, (u, v) => {
    const edge = u === 0 || u === 1 || v === 0 || v === 1
    const [x, y, z] = face(cut(u, cols, dx), cut(v, rows, dy), edge ? -roll : 0)
    return { x, y, z, light: edge ? 0.51 : v < 1.1 / (rows + 2) ? 1.17 : 1 }
  })
}

/** A flat strip following a curved line on a pattern. This also works for
 * narrow topstitching without the cost of a round tube per stitch. */
export function tape(
  g: Tailor, mat: Finish, face: Cut, from: [number, number], to: [number, number],
  width: number, lift: number, steps = 4,
) {
  const du = to[0] - from[0], dv = to[1] - from[1]
  const norm = width / Math.hypot(du, dv) * 0.5
  g.panel(mat, 1, steps, 0.008, 0.024 * steps, (u, v) => {
    const a = (u * 2 - 1) * norm
    const [x, y, z] = face(from[0] + v * du + a * dv, from[1] + v * dv - a * du, lift)
    return { x, y, z, light: 1 }
  })
}

export function stud(g: Tailor, mat: Finish, center: Point, radius: number, angle: number) {
  const s = Math.sin(angle), c = Math.cos(angle)
  g.panel(mat, 7, 2, tau * radius, radius, (u, v) => {
    const r = radius * (v === 0 ? 1 : v === 1 ? 0.002 : 0.86)
    const t = Math.cos(u * tau) * r, d = v === 0 ? -radius * 0.5 : radius * v * 0.65
    return { x: center[0] + c * t + s * d, y: center[1] - r * Math.sin(u * tau),
      z: center[2] + s * t - c * d, light: v === 0 ? 0.49 : 1.16 }
  }, true)
}

const thread = cloth(0xb69771)
const tar = hide(0x272423)
const nickel = metal(0xa48f73)

/** Soft, pinched gusset with an independently folded flap and keeper.
 * Dimensions are full width, height and depth. The anchor sits on the belt. */
export function pouch(
  g: Tailor, leather: Finish, flap: Finish, trim: Finish, anchor: Point, angle: number,
  w: number, h: number, depth: number, tilt: number,
) {
  const s = Math.sin(angle), c = Math.cos(angle)
  function place(t: number, y: number, d: number): Point {
    const local = t - y * tilt
    return [anchor[0] + c * local + s * d, anchor[1] + y + t * tilt, anchor[2] + s * local - c * d]
  }
  const gusset: Section[] = [
    [0.36, 0.004, 0.004], [0.36, 0.423, 0.32], [0.23, 0.49, 0.48], [-0.04, 0.47, 0.43, 0, 0, 0.79],
    [-0.32, 0.5, 0.48], [-0.46, 0.45, 0.42], [-0.51, 0.07, 0.04, 0, 0, 0.55],
  ]
  for (const row of gusset) {
    row[0] *= h
    row[1] *= w
    row[2] *= depth
  }
  g.shell(leather, gusset, {
    sides: 12, exponent: 0.45,
    deform(p, a, t) {
      const fold = Math.sin(4 * a + t * 4 + angle) * 0.036
      const [x, y, z] = place(p.x, p.y + fold * h, (0.42 + fold * 0.49) * depth - p.z)
      p.x = x
      p.y = y
      p.z = z
    },
  })
  const lid: Cut = (u, v, d) => {
    const a = 2 * u - 1
    const fold = Math.min(1, v * 3.7)
    const drop = Math.max(0, (v - 0.23) / 0.77)
    const top = 0.469 + 0.065 * Math.sin(fold * Math.PI) - 0.05 * a * a - 0.187 * a ** 6 * (1 - drop)
    const edge = 0.52 - 0.081 * drop ** 4
    return place(w * edge * a, h * (top - drop * (0.52 - 0.148 * a * a)),
      depth * (-0.014 + 1.04 * fold - 0.19 * a ** 4 + 0.031 * Math.sin(a * 7) - 0.04 * drop) + d)
  }
  panel(g, flap, lid, w, h * 0.7, 6, 4, depth * 0.234)
  tape(g, thread, lid, [0.08, 0.88], [0.92, 0.88], 0.035, 0.0015, 6)
  const tabs = w > 0.112 ? [0.239, 0.761] : [0.48]
  for (const t of tabs) {
    const tongue: Cut = (u, v, d) => place((t - 0.5) * w + (u - 0.5) * 0.018,
      (0.25 - 0.56 * v + (2 * u - 1) ** 2 * 0.041 * v) * h,
      (1.061 - 0.12 * v ** 2) * depth + d)
    panel(g, tar, tongue, 0.018, h * 0.53, 1, 2, 0.003)
    tape(g, trim, tongue, [-0.09, 0.38], [1.09, 0.38], 0.079, 0.0015, 1)
    stud(g, nickel, tongue(0.5, 0.73, 0.001), 0.0044, angle)
  }
}

/** A pin buckle. The webbing is visible through the open frame. */
export function buckleFrame(g: Tailor, mat: Finish, face: Cut, w: number, h: number) {
  const insetX = 0.007 / w, insetY = 0.007 / h
  for (const a of [0, 1 - insetX, 0.38]) {
    panel(g, mat, inset(face, a, a + insetX, 0, 1, 0.005), 0.007, h, 1, 2, 0.003)
  }
  for (const v of [0, 1 - insetY]) {
    panel(g, mat, inset(face, 0.02, 0.98, v, v + insetY, 0.0055), w, 0.007, 2, 1, 0.003)
  }
  panel(g, mat, inset(face, 0.38, 1.03, 0.456, 0.544, 0.006), w * 0.65, 0.005, 2, 1, 0.002)
}
