import type { Input } from '../shared.ts'

const commands = new Map<string, NonNullable<Input['order']>>([
  ['Digit1', 'rally'], ['Digit2', 'flank'], ['Digit3', 'burner'],
])
const loadout = new Map<string, NonNullable<Input['equip']>>([
  ['Digit4','machine'], ['Digit5','flame'],
])
const attackCodes = {
  KeyC: 'slip', KeyV: 'inside', KeyB: 'bind',
  KeyQ: 'thrust', KeyZ: 'burrow', KeyF: 'kick', Space: 'evade',
  KeyE: 'reverse', KeyR: 'collar', KeyT: 'overhead', Mouse0: 'cut',
  Mouse3: 'reverse', Mouse4: 'collar',
} as const

type Edge = (typeof attackCodes)[keyof typeof attackCodes] | 'sweep'
const heldCodes = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Mouse2'])
const isAction = (key: string): key is keyof typeof attackCodes => Object.hasOwn(attackCodes, key)

/** Edges remain pending until a fixed tick consumes them. Releasing in a
 * hit-stop window must not erase an entire short click or guard tap. */
export class InputBuffer {
  private held = new Set<string>()
  private equip?: Input['equip']
  private order?: Input['order']
  private edge: Edge | null = null
  private tappedGuard = false

  down(code: string): boolean {
    const order = commands.get(code)
    const equip = loadout.get(code)
    if (!equip && !order && !isAction(code) && !heldCodes.has(code)) return false
    if (this.held.has(code)) return true
    this.held.add(code)
    if (equip) this.equip = equip
    if (order) this.order = order
    if (isAction(code)) {
      // The modifier belongs to the press, even if released during hit-stop.
      const shifted = this.held.has('ShiftLeft') || this.held.has('ShiftRight')
      this.edge = code === 'Mouse0' && shifted ? 'sweep' : attackCodes[code]
    }
    if (code === 'Mouse2') this.tappedGuard = true
    return true
  }

  up(code: string) { this.held.delete(code) }

  wheel(dy: number) {
    if (dy !== 0) this.edge = dy > 0 ? 'overhead' : 'thrust'
  }

  clear() {
    this.held.clear()
    this.order = undefined
    this.equip = undefined
    this.edge = null
    this.tappedGuard = false
  }

  consume(yaw: number): Input {
    const keys = this.held
    const edge = this.edge, order = this.order, equip = this.equip
    this.order = undefined
    this.equip = undefined
    const guard = this.tappedGuard || keys.has('Mouse2')
    this.edge = null
    this.tappedGuard = false
    return {
      right: Number(keys.has('KeyD')) - Number(keys.has('KeyA')),
      forward: Number(keys.has('KeyW')) - Number(keys.has('KeyS')),
      yaw, guard, ...(order && { order }), ...(equip && { equip }),
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
      holdCut: keys.has('Mouse0'), cut: edge === 'cut',
      slip: edge === 'slip', inside: edge === 'inside', bind: edge === 'bind',
      sweep: edge === 'sweep', reverse: edge === 'reverse', collar: edge === 'collar',
      thrust: edge === 'thrust', overhead: edge === 'overhead',
      holdBurrow: keys.has('KeyZ'), holdEvade: keys.has('Space'),
      evade: edge === 'evade', burrow: edge === 'burrow', kick: edge === 'kick',
    }
  }
}

export interface Commands {
  active: () => boolean
  pause: () => void
  support: () => void
  switchView: () => void
  orbit: (on: boolean) => void
  hud: () => void
  mute: () => void
  look: (dx: number, dy: number) => void
  pointer: (locked: boolean) => void
}

export function bindControls(canvas: HTMLCanvasElement, actions: Commands) {
  const buffer = new InputBuffer()
  const signal = new AbortController()
  const opts = { signal: signal.signal }
  let captured = false
  let requesting = false
  let generation = 0
  const shortcut: Record<string, () => void> = {
    Escape: actions.pause, KeyP: actions.pause, KeyG: actions.support,
    KeyX: actions.switchView, KeyH: actions.hud, KeyM: actions.mute,
  }

  // An async grant can arrive after pause. Only the live round may own the cursor.
  function changed() {
    const hasCursor = document.pointerLockElement === canvas
    requesting = false
    if (hasCursor && !actions.active()) {
      document.exitPointerLock()
      return
    }
    const lost = captured && !hasCursor
    captured = hasCursor
    actions.pointer(captured)
    if (lost && actions.active()) actions.pause()
  }
  function declined() {
    requesting = false
    if (actions.active() && !captured) actions.pointer(false)
  }
  function capture() {
    if (captured || requesting || !actions.active()) return
    if (!canvas.requestPointerLock) return declined()
    requesting = true
    const attempt = ++generation
    try {
      const result = canvas.requestPointerLock()
      result?.catch(() => { if (attempt === generation) declined() })
    } catch {
      declined()
    }
  }
  function release() {
    generation++
    requesting = false
    captured = false
    buffer.clear()
    actions.orbit(false)
    if (document.pointerLockElement === canvas) document.exitPointerLock()
  }

  document.addEventListener('pointerlockchange', changed, opts)
  document.addEventListener('pointerlockerror', declined, opts)
  window.addEventListener('blur', () => {
    buffer.clear()
    if (actions.active()) actions.pause()
  }, opts)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && actions.active()) actions.pause()
  }, opts)
  document.addEventListener('keydown', e => {
    if (!actions.active() || e.defaultPrevented || e.metaKey || e.ctrlKey) return
    if (e.code === 'AltLeft' || e.code === 'AltRight') {
      e.preventDefault()
      actions.orbit(true)
      return
    }
    if (e.altKey && !heldCodes.has(e.code) && !isAction(e.code)) return
    if (e.repeat) { e.preventDefault(); return }
    if (Object.hasOwn(shortcut, e.code)) {
      e.preventDefault()
      shortcut[e.code]()
    } else if (buffer.down(e.code)) e.preventDefault()
  }, opts)
  document.addEventListener('keyup', e => {
    if (e.code === 'AltLeft' || e.code === 'AltRight') actions.orbit(false)
    buffer.up(e.code)
  }, opts)
  document.addEventListener('mousemove', e => {
    if (actions.active() && (captured || e.target === canvas)) {
      actions.look(e.movementX, e.movementY)
    }
  }, opts)
  canvas.addEventListener('contextmenu', e => e.preventDefault(), opts)
  canvas.addEventListener('auxclick', e => e.preventDefault(), opts)
  canvas.addEventListener('mousedown', e => {
    if (!actions.active()) return
    e.preventDefault()
    if (e.button === 1) return
    if (!captured) capture()
    buffer.down('Mouse' + e.button)
  }, opts)
  document.addEventListener('mouseup', e => buffer.up('Mouse' + e.button), opts)
  canvas.addEventListener('wheel', e => {
    if (!actions.active() || e.ctrlKey) return
    e.preventDefault()
    buffer.wheel(e.deltaY)
  }, { ...opts, passive: false })

  return {
    buffer, capture, release,
    get captured() { return captured },
    dispose() { signal.abort(); release() },
  }
}
