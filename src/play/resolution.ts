import type { Quality } from './preferences.ts'

// Bound all/combined color, depth, and postprocess allocations on Retina and
// large external screens. Ultra can also supersample a 1× desktop display.
const budgets = { ultra: 4_200_000, high: 2_600_000, medium: 1_850_000, low: 1_250_000 }

export function pixelRatio(quality: Quality, w: number, h: number, device: number, extent: number) {
  const ceiling = Math.sqrt(budgets[quality] / Math.max(1, w * h))
  const desired = Math.max(quality === 'ultra' ? Math.SQRT2 : 1, device || 1)
  return Math.min(ceiling, desired, extent / Math.max(1, w, h))
}
