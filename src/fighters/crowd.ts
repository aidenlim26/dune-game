import { BufferAttribute, BufferGeometry } from 'three'

interface Panel {
  start: number
  cols: number
  rows: number
  weapon: boolean
  cloth: boolean
}

// Tailor.panel writes contiguous, disjoint grids. The first triangle gives
// the row pitch. Check the complete layout before discarding any indices.
function panels(g: BufferGeometry) {
  const { position, finish, skinWeight } = g.attributes
  const index = g.index!.array
  const result: Panel[] = []
  let cursor = 0, start = 0
  while (cursor < index.length) {
    const pitch = index[cursor + 2] - start
    const cols = pitch - 1
    if (!Number.isInteger(cols) || cols < 1 || index[cursor] !== start) return
    let rows = 0
    while (index[cursor] === start + rows * pitch) {
      for (let i = 0; i < cols; i++) {
        const a = start + rows * pitch + i, b = a + pitch
        if (index[cursor] !== a || index[cursor + 1] !== a + 1 || index[cursor + 2] !== b
          || index[cursor + 3] !== b || index[cursor + 4] !== a + 1 || index[cursor + 5] !== b + 1) return
        cursor += 6
      }
      rows++
    }
    const end = start + (rows + 1) * pitch
    if (end > position.count) return
    // Use the same weapon classification as costumeMaterial. Its hard facets
    // have independent UVs and different row counts but share cutting edges.
    const weapon = finish.getW(start) < .05
    let cloth = false
    for (let i = start; i < end && !cloth; i++) cloth = skinWeight.getY(i) > 0
    result.push({ start, cols, rows, weapon, cloth })
    start = end
  }
  if (start === position.count) return result
}

// The hood lining and overlapping plates can share a cut even though they
// have separate vertex normals. Keep both sides of each such join in lockstep.
function seams(g: BufferGeometry, cuts: Panel[]) {
  const { position, skinIndex } = g.attributes
  const pinned = new Uint8Array(position.count)
  const seen = new Map<number, number>()
  const p = position.array
  function mark(i: number, start: number) {
    // Equal joint-local positions project to the same number. A collision
    // can only retain an extra sample, never weld or move a vertex.
    const key = 32 * skinIndex.getX(i) + p[i * 3] + 3 * p[i * 3 + 1] + 7 * p[i * 3 + 2]
    const previous = seen.get(key)
    if (previous === undefined) seen.set(key, i)
    else if (previous < start) pinned[i] = pinned[previous] = 1
  }
  for (const { start, cols, rows, weapon } of cuts) {
    if (weapon) continue
    const pitch = cols + 1
    for (let i = 0; i <= cols; i++) {
      mark(start + i, start)
      mark(start + rows * pitch + i, start)
    }
    for (let j = 1; j < rows; j++) {
      mark(start + j * pitch, start)
      mark(start + j * pitch + cols, start)
    }
  }
  return pinned
}

// Test one short chord across every parallel strip. Removing a whole row
// or column avoids T-junctions and retains the original panel winding.
function samples(g: BufferGeometry, pinned: Uint8Array, panel: Panel, axis: 'rows' | 'cols') {
  const { start, cols, rows, cloth, weapon } = panel
  const p = g.attributes.position.array, color = g.attributes.color.array
  const horizontal = axis === 'cols'
  const count = panel[axis], across = horizontal ? rows : cols
  const step = horizontal ? 1 : cols + 1, pitch = horizontal ? cols + 1 : 1
  let stride = Math.min(3, Math.max(1, count - 1))
  if (weapon) stride = 1
  else if (cloth) {
    // Keep the full hem and fringe anchors. Never skip two consecutive
    // rows across a bend in the moving fabric.
    stride = horizontal ? 1 : Math.min(2, stride)
  } else if (horizontal) {
    // Leave enough sides around closed shells, down to the smallest cords.
    const a = start * 3, b = (start + cols) * 3
    if (Math.abs(p[a] - p[b]) + Math.abs(p[a + 1] - p[b + 1]) + Math.abs(p[a + 2] - p[b + 2]) < 1e-5) {
      stride = Math.min(stride, Math.ceil(cols / 5))
    }
  }
  const kept = [0]
  for (let i = 0; i < count;) {
    let end = Math.min(count, i + stride)
    candidate: for (; end > i + 1; end--) {
      for (let k = i + 1; k < end; k++) {
        const v = start + k * step
        if (pinned[v] || pinned[v + across * pitch]) continue candidate
      }
      for (let j = 0; j <= across; j++) {
        const a = 3 * (start + i * step + j * pitch), b = a + 3 * (end - i) * step
        const x = p[a], y = p[a + 1], z = p[a + 2]
        const dx = p[b] - x, dy = p[b + 1] - y, dz = p[b + 2] - z
        const lengthSq = dx * dx + dy * dy + dz * dz
        for (let k = a + 3 * step; k < b; k += 3 * step) {
          const u = p[k] - x, v = p[k + 1] - y, w = p[k + 2] - z
          // Avoid replacing a tightly rolled edge with a triangle across its whole face.
          const t = Math.max(.25, Math.min(.75, (u * dx + v * dy + w * dz) / (lengthSq || 1)))
          // One pixel at 8 m with the gameplay lens and a 1080p viewport.
          if ((u - t * dx) ** 2 + (v - t * dy) ** 2 + (w - t * dz) ** 2 > .0075 ** 2) continue candidate
          // A bright enamel ridge can change shade even where the panel is flat.
          for (let h = 0; h < 3; h++) {
            if (Math.abs(color[k + h] - (1 - t) * color[a + h] - t * color[b + h]) > .15) continue candidate
          }
        }
      }
      break
    }
    kept.push(end)
    i = end
  }
  return kept
}

/** A second index buffer for the same skinned mesh. Share all baked attributes
 * with the close pattern, including team dyes, wear, normals and joint weights. */
export function distantPattern(geometry: BufferGeometry): BufferGeometry {
  const { position, color, finish, skinIndex, skinWeight } = geometry.attributes
  if (!geometry.index || !position || !color || !finish || !skinIndex || !skinWeight || geometry.groups.length
    || position.itemSize !== 3 || color.itemSize !== 3
    || 'isInterleavedBufferAttribute' in position || 'isInterleavedBufferAttribute' in color) return geometry.clone()
  const cuts = panels(geometry)
  if (!cuts) return geometry.clone()
  const pinned = seams(geometry, cuts)
  const Index = position.count > 65535 ? Uint32Array : Uint16Array
  const out = new Index(geometry.index.count)
  let n = 0
  for (const panel of cuts) {
    const start = panel.start, pitch = panel.cols + 1
    const xs = samples(geometry, pinned, panel, 'cols')
    const ys = samples(geometry, pinned, panel, 'rows')
    for (let j = 1; j < ys.length; j++) {
      const top = start + ys[j - 1] * pitch, bottom = start + ys[j] * pitch
      for (let i = 1; i < xs.length; i++) {
        const left = xs[i - 1], right = xs[i]
        out[n++] = top + left
        out[n++] = top + right
        out[n++] = bottom + left
        out[n++] = bottom + left
        out[n++] = top + right
        out[n++] = bottom + right
      }
    }
  }
  const far = new BufferGeometry()
  for (const [name, attribute] of Object.entries(geometry.attributes)) far.setAttribute(name, attribute)
  far.setIndex(new BufferAttribute(out.slice(0, n), 1))
  return far
}
