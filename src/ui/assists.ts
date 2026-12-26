import { companion, hostile, type CombatEvent, type Match } from '../shared.ts'

/** Credit an opening only on the same defender and within one short exchange.
 * Count a rider's parry as well as damage. The parrying fighter is the target. */
export class Assists {
  private times = new Map<number, { player: number, ally: number }>()
  clear() { this.times.clear() }

  record(e: CombatEvent, match: Match): string {
    if (e.target === undefined || !['parry', 'hit', 'break', 'death'].includes(e.type)) return ''
    const defender = e.type === 'parry' ? e.source : e.target
    const attacker = e.type === 'parry' ? e.target : e.source
    const victim = match.actors.find(a => a.id === defender)
    const source = match.actors.find(a => a.id === attacker)
    if (!source || !victim || !hostile(victim) || (source.id !== match.player.id && !companion(source))) return ''
    const times = this.times.get(defender) ?? { player: -Infinity, ally: -Infinity }
    const own = source.id === match.player.id
    if (e.type === 'death') {
      this.times.delete(defender)
      if (match.time - (own ? times.ally : times.player) > 1.5) return ''
      return own ? 'Rider set up your kill' : 'Assist · rider finished the strike'
    }
    if (own) times.player = match.time
    else times.ally = match.time
    this.times.set(defender, times)
    return ''
  }
}
