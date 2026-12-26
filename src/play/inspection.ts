// The wardrobe has its own input state. Inspecting a model never turns the
// player's aim or sends a wheel gesture to the combat buffer.
const tau = 2 * Math.PI
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

export class Inspection {
  turn = 0
  zoom = 0
  lift = 0
  private angle = 0
  private depth = 0
  private height = 0
  private pointer = -1

  turnBy(angle: number, lift: number) {
    if (!Number.isFinite(angle) || !Number.isFinite(lift)) return
    this.angle += clamp(angle, -tau, tau)
    this.height = clamp(this.height + lift, -.82, .24)
  }

  magnify(amount: number) {
    if (Number.isFinite(amount)) this.depth = clamp(this.depth + amount, -1, 1)
  }

  advance(dt: number) {
    if (!Number.isFinite(dt) || dt <= 0) return
    const ease = -Math.expm1(-19 * dt)
    this.turn += (this.angle - this.turn) * ease
    this.zoom += (this.depth - this.zoom) * ease
    this.lift += (this.height - this.lift) * ease
  }

  reset() {
    this.pointer = -1
    this.angle = this.turn = this.depth = this.zoom = this.height = this.lift = 0
  }

  recenter() {
    this.angle = Math.round(this.turn / tau) * tau
    this.depth = this.height = 0
  }

  bind(panel: HTMLElement) {
    let x = 0, y = 0
    panel.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return
      e.preventDefault()
      this.pointer = e.pointerId
      panel.setPointerCapture(e.pointerId)
      x = e.clientX
      y = e.clientY
    })
    panel.addEventListener('pointermove', e => {
      if (this.pointer !== e.pointerId) return
      const size = Math.max(1, panel.clientHeight)
      this.turnBy((e.clientX - x) * 8 / size, (e.clientY - y) * 1.45 / size)
      x = e.clientX
      y = e.clientY
    })
    panel.addEventListener('lostpointercapture', e => {
      if (e.pointerId === this.pointer) this.pointer = -1
    })
    window.addEventListener('blur', () => { this.pointer = -1 })
    panel.addEventListener('dblclick', () => this.recenter())
    panel.addEventListener('wheel', e => {
      if (e.ctrlKey || e.metaKey) return
      e.preventDefault()
      const scale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? panel.clientHeight : 1
      this.magnify(-e.deltaY * .0018 * scale)
    }, { passive: false })
  }
}
