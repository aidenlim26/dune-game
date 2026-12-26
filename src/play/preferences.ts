import { difficulties, type Difficulty } from '../shared.ts'

export type Quality = 'low' | 'medium' | 'high' | 'ultra'
export type View = 'chase' | 'wide' | 'eyes'

export interface Preferences {
  difficulty: Difficulty
  view: View
  quality: Quality
  volume: number
  sensitivity: number
  sharpness: number
  shake: number
  crosshair: boolean
  blood: boolean
  reducedFlash: boolean
  fps: boolean
  hints: boolean
  invertY: boolean
}

export const defaultSettings: Readonly<Preferences> = {
  difficulty: 'veteran', view: 'chase', quality: 'high',
  volume: 72, sensitivity: 45, shake: 65, sharpness: 60, crosshair: true, blood: true,
  reducedFlash: false, fps: false, hints: true, invertY: false,
}
const KEY = 'windscar.prefs.1'
const oneOf = <T extends string>(val: unknown, choices: readonly T[], fallback: T) =>
  choices.find(v => v === val) ?? fallback

export function validateSettings(raw: unknown, reducedMotion = false): Preferences {
  const base = { ...defaultSettings }
  if (reducedMotion) { base.shake = 0; base.reducedFlash = true }
  if (!raw || typeof raw !== 'object') return base
  const prefs = raw as Record<string, unknown>
  for (const key of ['shake', 'sensitivity', 'volume', 'sharpness'] as const) {
    const value = prefs[key]
    if (typeof value === 'number' && Number.isFinite(value)) {
      base[key] = Math.max(0, Math.min(100, Math.round(value)))
    }
  }
  for (const key of ['crosshair', 'blood', 'reducedFlash', 'fps', 'hints', 'invertY'] as const) {
    if (typeof prefs[key] === 'boolean') base[key] = prefs[key]
  }
  base.difficulty = oneOf(prefs.difficulty, difficulties, base.difficulty)
  base.view = oneOf(prefs.view, ['chase', 'wide', 'eyes'], base.view)
  base.quality = oneOf(prefs.quality, ['low', 'medium', 'high', 'ultra'], base.quality)
  return base
}

export function loadSettings(): Preferences {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  try {
    return validateSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null'), reduced)
  } catch {
    return validateSettings(null, reduced)
  }
}

export function saveSettings(settings: Preferences) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // Storage may be disabled. The current session still uses the new settings.
    return false
  }
  return true
}
