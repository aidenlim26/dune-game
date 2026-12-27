import type { Match, Mode } from '../shared.ts'

type Outcome = Exclude<Match['status'], 'playing'>
export type Page = 'title' | 'playing' | 'paused' | 'closing' | 'replay' | Outcome
export type Panel = 'online' | 'assault' | 'settings' | 'controls' | 'duel' | 'armies' | 'custom'
export type Screen = Page | Panel

/** Only the playing page owns combat inputs. A terminal hit is irreversible:
 * let the bodies settle, then offer a fresh attempt or return to the pass. */
export class Flow {
  private page: Page = 'title'
  private panel: Panel | null = null
  private result: Outcome | null = null
  private closing = 0
  mode: Mode = 'battle'

  get screen(): Screen { return this.panel ?? this.page }
  get base(): Page { return this.page }
  get playing() { return this.screen === 'playing' }
  get settling() { return this.page === 'closing' }
  get reviewing() { return this.page === 'replay' }
  get active() { return this.playing || this.settling || this.reviewing }
  get inPanel() { return this.panel !== null }
  get outcome() { return this.result }
  get outroTime() { return this.closing }

  start(mode: Mode): boolean {
    if (this.active || this.panel) return false
    this.mode = mode
    this.page = 'playing'
    this.result = null
    this.closing = 0
    return true
  }

  pause() {
    if (!this.playing) return false
    this.page = 'paused'
    return true
  }

  resume() {
    if (this.screen !== 'paused') return false
    this.page = 'playing'
    return true
  }

  open(panel: Panel) {
    if (this.active || this.panel) return false
    this.panel = panel
    return true
  }

  back() {
    if (!this.panel) return false
    this.panel = null
    return true
  }

  finish(result: Outcome) {
    if (!this.playing) return false
    this.result = result
    this.page = 'closing'
    return true
  }

  settle(dt: number) {
    if (!this.settling || !this.result) return false
    this.closing += dt
    const end = this.result !== 'victory' ? 1.32 : this.mode === 'harvest' ? 3.65 : this.mode === 'citadel' ? 2.12 : 1.32
    if (this.closing < end) return false
    this.page = this.result
    return true
  }

  watch() {
    if (!this.result || this.screen !== this.result) return false
    this.page = 'replay'
    return true
  }

  returnToResult() {
    if (!this.reviewing || !this.result) return false
    this.page = this.result
    return true
  }

  /** Losing a room can interrupt any screen, including a settings panel or an outro. */
  disconnected() {
    this.panel = this.result = null
    this.page = 'title'
    this.closing = 0
  }

  title() {
    if (this.active || this.panel) return false
    this.page = 'title'
    this.result = null
    this.closing = 0
    return true
  }
}
