import type { Army, Mode } from './shared.ts'

/** Keep the destination stable as fighters die, waves turn and the last
 * exchange rewinds. A mixed encounter always starts in the Salt Pass. */
export const destinations = {
  guard:   { world: 'Arrakis', site: 'The Salt Pass' },
  heavy:   { world: 'Giedi Prime', site: 'The Foundry' },
  captain: { world: 'Enfeil', site: 'Black Tide' },
} as const satisfies Record<Army, { world: string; site: string }>

export function opposition(mode: Mode, opponent: Army): Army | undefined {
  return mode === 'war' || mode === 'objective' || mode === 'duel' || mode === 'training' ? opponent : undefined
}
