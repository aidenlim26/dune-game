import { destinations } from '../campaign.ts'
import { Inspection } from '../play/inspection.ts'
import type { Difficulty, Kind, Match, Mode } from '../shared.ts'
import type { Flow, Screen } from '../play/flow.ts'
import { saveSettings, validateSettings } from '../play/preferences.ts'
import type { Preferences } from '../play/preferences.ts'

export const node = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error('Missing interface element ' + id)
  return el as T
}

export type Duelist = Exclude<Kind, 'rider'>
export const modeName = { battle: 'The Salt Pass', rush: 'Breakthrough', war: 'Army clash', gauntlet: 'Gauntlet', duel: 'Practice duel' } as const
export const titles = { guard: 'Sentinel', heavy: 'Ironclad', captain: 'Blade captain' } as const
export const armies = { guard: 'Ivory Legion', heavy: 'Ash Guard', captain: 'Vermilion Court' } as const
const tactics = {
  guard: 'They advance in ranks with level blades. Turn their flank before they close.',
  heavy: 'Heavy infantry break the line with kicks and overhead blows. Sidestep and strike as they recover.',
  captain: 'These swordsmen circle and counter. Feint a cut, then change to a thrust.',
}

const notes: Record<string, string> = {
  armies: 'Lead eleven riders against an army of your choice.',
  battle: 'Break through three waves and defeat the captain.',
  rush: 'Join two riders and take down five defenders.',
  duel: 'Choose a single opponent and perfect your timing.',
  gauntlet: 'Survive eight waves against eighteen soldiers.',
  controls: 'Review movement, blade work and camera controls.',
  settings: 'Adjust the camera, graphics, sound and effects.',
  guard: 'A quick swordsman with light armor.',
  heavy: 'A slower fighter with a punishing overhead strike.',
  captain: 'An expert duelist who punishes predictable attacks.',
}

interface Handlers {
  run: (mode: Mode, opponent?: Duelist) => void
  watch: () => void
  resume: () => void
  menu: () => void
  changed: (key: keyof Preferences) => void
}

const formatTime = (seconds: number) => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
const screens = ['loading', 'title', 'paused', 'armies', 'duel', 'settings', 'controls', 'result', 'replay'] as const

export class Menu {
  readonly inspection = new Inspection()
  private opener: HTMLElement | null = null
  private noticeTime = 0
  private oldVolume = 72
  private loaded = false

  constructor(private flow: Flow, private prefs: Preferences, private handlers: Handlers) {
    this.inspection.bind(node('turntable'))
    node('reload').onclick = () => location.reload()
    document.addEventListener('keydown', e => this.handleKey(e))
    document.addEventListener('fullscreenchange', () => this.syncSettings())
    const fullscreen = document.querySelector<HTMLButtonElement>('button[data-do="fullscreen"]')!
    fullscreen.hidden = !document.fullscreenEnabled
    for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-do]')) {
      button.addEventListener('click', () => this.choose(button))
      if (!button.closest('.menu')) continue
      if (button.closest('#armies, #duel')) {
        const label = document.createElement('span')
        label.className = 'planet'
        label.textContent = destinations[button.dataset.do as Duelist].world
        button.append(label)
      }
      button.addEventListener('focus', () => this.select(button))
      button.addEventListener('pointermove', e => {
        if (e.pointerType !== 'touch' && (e.movementX || e.movementY)) {
          button.focus({ preventScroll: true })
          this.select(button)
        }
      })
    }
    for (const el of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('.options input, .options select')) {
      const key = el.id.slice(5) as keyof Preferences
      el.addEventListener('input', () => {
        const value = el instanceof HTMLSelectElement ? el.value :
          el.type === 'range' ? el.valueAsNumber : el.checked
        Object.assign(this.prefs, validateSettings({ ...this.prefs, [key]: value }))
        this.change(key)
      })
    }
    this.syncSettings()
  }

  ready() {
    this.loaded = true
    this.show()
  }

  notice(message: string, duration = 1.35) {
    node('notice').textContent = message
    node('notice').style.opacity = '1'
    this.noticeTime = duration
  }

  step(dt: number) {
    if (this.noticeTime <= 0) return
    this.noticeTime -= dt
    if (this.noticeTime <= 0) node('notice').style.opacity = '0'
  }

  mute() {
    if (this.prefs.volume) {
      this.oldVolume = this.prefs.volume
      this.prefs.volume = 0
    } else {
      this.prefs.volume = this.oldVolume
    }
    this.change('volume')
    this.notice(this.prefs.volume ? 'Sound on' : 'Sound off')
  }

  private change(key: keyof Preferences) {
    this.syncSettings()
    saveSettings(this.prefs)
    this.handlers.changed(key)
  }

  private syncSettings() {
    node('difficulty').textContent = this.prefs.difficulty
    for (const el of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('.options input, .options select')) {
      const value = this.prefs[el.id.slice(5) as keyof Preferences]
      if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = !!value
      else el.value = String(value)
      if (typeof value === 'number') node('value-' + el.id.slice(5)).textContent = value + '%'
    }
    const clarity = node<HTMLInputElement>('pref-sharpness')
    clarity.disabled = this.prefs.quality === 'low'
    if (clarity.disabled) node('value-sharpness').textContent = 'Off'
    const muted = this.prefs.volume === 0
    node('utilities').classList.toggle('muted', muted)
    for (const [key, label] of [['mute', muted ? 'Unmute' : 'Mute'], ['fullscreen', document.fullscreenElement ? 'Exit full screen' : 'Full screen']]) {
      const button = document.querySelector<HTMLButtonElement>('[data-do="' + key + '"]')!
      button.title = label
      button.setAttribute('aria-label', label)
    }
  }

  private select(button: HTMLButtonElement) {
    const menu = button.closest('.menu')
    if (!menu) return
    for (const other of menu.querySelectorAll('button')) other.classList.toggle('chosen', button === other)
    const key = button.dataset.do!
    if (this.flow.screen === 'title') node('mode-note').textContent = notes[key] ?? ''
    if (this.flow.screen === 'duel') node('opponent-note').textContent = notes[key] ?? ''
    if (this.flow.screen === 'armies') node('army-note').textContent = tactics[key as Duelist] ?? ''
  }

  private changeDifficulty(direction: number) {
    const values: Difficulty[] = ['recruit', 'veteran', 'master']
    this.prefs.difficulty = values[(values.indexOf(this.prefs.difficulty) + 3 + direction) % 3]
    this.change('difficulty')
  }

  private closePanel() {
    if (!this.flow.back()) return
    const focus = this.opener
    this.opener = null
    this.show()
    focus?.focus({ preventScroll: true })
  }

  private choose(button: HTMLButtonElement) {
    if (this.flow.active || !this.loaded || button.closest('[hidden]')) return
    const key = button.dataset.do
    switch (key) {
      case 'settings': case 'controls': case 'duel': case 'armies':
        if (this.flow.open(key)) {
          this.opener = button
          this.show()
        }
        break
      case 'battle': case 'rush': case 'gauntlet':
        this.handlers.run(key)
        break
      case 'guard': case 'heavy': case 'captain': {
        const mode = this.flow.screen === 'armies' ? 'war' : 'duel'
        this.flow.back()
        this.opener = null
        this.handlers.run(mode, key)
        break
      }
      case 'title': this.handlers.menu(); break
      case 'resume': this.handlers.resume(); break
      case 'replay': this.handlers.watch(); break
      case 'restart': this.handlers.run(this.flow.mode); break
      case 'back': this.closePanel(); break
      case 'mute': this.mute(); break
      case 'easier': this.changeDifficulty(-1); break
      case 'harder': this.changeDifficulty(1); break
      case 'fullscreen': {
        const op = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
        op.catch(() => this.notice('Full screen is unavailable in this window.'))
      }
    }
  }

  private handleKey(e: KeyboardEvent) {
    if (this.flow.active || !this.loaded || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return
    const screen = this.flow.screen
    if (e.code === 'Escape' || (e.code === 'KeyP' && screen === 'paused')) {
      if (e.repeat) return
      e.preventDefault()
      if (this.flow.inPanel) this.closePanel()
      else if (screen === 'paused') this.handlers.resume()
      else if (screen !== 'title') this.handlers.menu()
      return
    }
    if (e.code === 'KeyM' && !e.repeat) { this.mute(); return }
    if (screen === 'title' || screen === 'armies' || screen === 'duel') {
      switch (e.code) {
        case 'BracketLeft': this.inspection.turnBy(-Math.PI / 6, 0); break
        case 'BracketRight': this.inspection.turnBy(Math.PI / 6, 0); break
        case 'Minus': this.inspection.magnify(-.25); break
        case 'Equal': this.inspection.magnify(.25); break
        case 'Home': this.inspection.recenter(); break
      }
    }
    if ((screen === 'victory' || screen === 'defeat') && e.code === 'KeyR' && !e.repeat) {
      e.preventDefault()
      this.handlers.run(this.flow.mode)
      return
    }
    if (screen === 'title' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
      e.preventDefault()
      this.changeDifficulty(e.code === 'ArrowLeft' ? -1 : 1)
      return
    }
    if (screen === 'settings' || screen === 'controls') return
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('.screen:not([hidden]) .menu button')]
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      e.preventDefault()
      const index = buttons.findIndex(btn => btn === document.activeElement)
      buttons[(index + buttons.length + (e.code === 'ArrowDown' ? 1 : -1)) % buttons.length]?.focus()
    }
    if ((e.code === 'Enter' || e.code === 'Space') && e.repeat) e.preventDefault()
  }

  show(match?: Match, parries = 0, personal = 0) {
    this.inspection.reset()
    const screen: Screen = this.flow.screen
    const result = screen === 'defeat' || screen === 'victory'
    const visible = result ? 'result' : screen
    document.body.dataset.screen = screen
    for (const id of screens) node(id).hidden = id !== visible
    node('hud').hidden = !this.flow.playing
    node('utilities').hidden = this.flow.active || this.flow.inPanel
    this.noticeTime = 0
    node('notice').textContent = ''
    if (this.flow.active) {
      node('view').focus({ preventScroll: true })
      return
    }
    if (match) {
      const rival = this.flow.mode === 'war' || this.flow.mode === 'duel'
        ? match.actors.find(a => a.kind !== 'rider')?.kind as Duelist | undefined : undefined
      const label = modeName[this.flow.mode] + (rival ? '  /  ' + destinations[rival].world + '  /  '
        + (this.flow.mode === 'duel' ? titles[rival] : armies[rival]) :
        match.waves > 1 ? '  /  Wave ' + match.wave + ' of ' + match.waves : '')
      node('pause-wave').textContent = label
      if (result) {
        node('result-detail').textContent = label
        node('result-heading').textContent = screen === 'victory' ? 'Victory' : 'Defeat'
        const team = this.flow.mode === 'rush' || this.flow.mode === 'war'
        node('stat-kills-label').textContent = team ? 'Team kills' : 'Defeated'
        node('own-score').hidden = !team
        node('stat-own').textContent = String(personal)
        node('stat-kills').textContent = String(match.kills)
        node('stat-parries').textContent = String(parries)
        node('stat-time').textContent = formatTime(match.time)
        node('retry').textContent = screen === 'defeat' ? 'Try again' : 'Fight again'
      }
    }
    this.syncSettings()
    const el = node(visible)
    el.scrollTop = 0
    const focus = el.querySelector<HTMLButtonElement>(screen === 'duel' ? '[data-do="captain"]' : 'button,select,input')
    if (focus) {
      focus.focus({ preventScroll: true })
      if (focus instanceof HTMLButtonElement) this.select(focus)
    }
  }
}
