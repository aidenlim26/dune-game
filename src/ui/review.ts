import type { CombatSound } from '../sound/index.ts'
import { Director } from '../play/director.ts'
import type { ReplayBuffer, ReplayClip } from '../play/replay.ts'
import type { createStage } from '../play/stage.ts'
import { STEP } from '../shared.ts'
import { node } from './menu.ts'

const speeds = [.25, .5, 1]

/** Playback has its own clock, input scope, camera and cursor. It can never
 * resume the simulation or issue attacks, even with the controls hidden. */
export class Review {
  private panel = node('replay')
  private speed = node('replay-speed')
  private play = node('replay-play')
  private track = node('replay-progress')
  private clip?: ReplayClip
  private lens?: Director
  private paused = true
  private remainder = 0
  private speedIndex = 1
  private motion = 0
  private dragging = -1
  private redraw = false

  constructor(
    private buffer: ReplayBuffer,
    private stage: ReturnType<typeof createStage>,
    private audio: CombatSound,
    close: () => void,
    mute: () => void,
  ) {
    this.play.onclick = () => this.toggle()
    this.speed.onclick = () => {
      this.speedIndex = (this.speedIndex + 1) % speeds.length
      this.sync()
    }
    node('replay-exit').onclick = close
    node('replay-again').onclick = () => this.load()
    window.addEventListener('keydown', event => {
      if (!this.clip || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
      switch (event.code) {
        case 'Escape': close(); break
        case 'Space': this.toggle(); break
        case 'KeyR': this.load(); break
        case 'KeyM': mute(); break
        case 'KeyH': this.panel.classList.toggle('clean'); break
        case 'ArrowRight': this.frameStep(); break
        default: return
      }
      event.preventDefault()
    })
    this.panel.addEventListener('pointerdown', e => {
      if ((e.target as HTMLElement).closest('button') || e.button !== 0) return
      this.dragging = e.pointerId
      this.panel.setPointerCapture(e.pointerId)
      this.panel.classList.add('dragging')
    })
    this.panel.addEventListener('pointermove', e => {
      if (this.dragging !== e.pointerId) return
      this.lens?.orbit(e.movementX, e.movementY)
      this.redraw = true
    })
    this.panel.addEventListener('lostpointercapture', () => this.stopDrag())
    this.panel.addEventListener('wheel', e => {
      if (e.ctrlKey || !this.clip) return
      e.preventDefault()
      this.lens?.zoom(e.deltaY * (e.deltaMode === 1 ? 16 : 1))
      this.redraw = true
    }, { passive: false })
    window.addEventListener('blur', () => this.pause())
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause() })
  }

  private stopDrag() {
    if (this.dragging !== -1 && this.panel.hasPointerCapture(this.dragging)) {
      this.panel.releasePointerCapture(this.dragging)
    }
    this.dragging = -1
    this.panel.classList.remove('dragging')
  }

  get info() {
    const clip = this.clip
    return clip && { time: clip.position, paused: this.paused, speed: speeds[this.speedIndex],
      duration: clip.duration, impact: clip.impact, attacker: clip.attackerId, victim: clip.victimId }
  }

  private sync() {
    const ended = this.clip && this.clip.position >= this.clip.duration
    this.play.textContent = ended ? 'Play again' : this.paused ? 'Play' : 'Pause'
    this.speed.textContent = speeds[this.speedIndex] + '×'
  }

  private load() {
    const clip = this.buffer.clip()
    if (!clip) return false
    this.clip = clip
    this.lens = new Director(clip.attackerId, clip.victimId, this.motion)
    this.remainder = 0
    this.paused = false
    this.redraw = true
    this.stage.reset()
    this.audio.reset()
    this.audio.unlock()
    this.audio.setActive(true)
    this.stage.drawBattle(clip.match, 0, 0, 1, 0, this.lens)
    node('replay-impact').style.left = (100 * clip.impact / clip.duration) + '%'
    this.sync()
    return true
  }

  open(motion: number) {
    this.speedIndex = 1
    this.motion = motion
    this.panel.classList.remove('clean')
    return this.load()
  }

  pause() {
    if (!this.clip || this.paused) return
    this.paused = true
    this.audio.setActive(false)
    this.sync()
  }

  close() {
    this.stopDrag()
    this.pause()
    this.clip = undefined
    this.lens = undefined
  }

  private toggle() {
    const clip = this.clip
    if (!clip) return
    if (clip.position >= clip.duration) return this.load()
    if (!this.paused) return this.pause()
    this.audio.unlock()
    this.audio.setActive(true)
    this.paused = false
    this.sync()
  }

  private frameStep() {
    if (!this.clip || this.clip.position >= this.clip.duration) return
    this.pause()
    this.render(0, false, true)
  }

  render(dt: number, dirty: boolean, singleStep = false) {
    const clip = this.clip
    if (!clip || !this.lens || (this.paused && !dirty && !this.redraw && !singleStep)) return
    this.redraw = false
    const match = clip.match
    const previous = this.remainder
    this.remainder += singleStep ? STEP : this.paused ? 0 : dt * speeds[this.speedIndex]
    let seconds = 0
    while (this.remainder + 1e-10 >= STEP && clip.position < clip.duration) {
      this.stage.frameBegin(match)
      if (!clip.advance()) break
      for (const e of match.events) {
        this.stage.event(e, match)
        if (!this.paused) this.audio.event(e, match)
      }
      // The contact marker represents this tick, including both weapons.
      if (match.events.some(e => e.type === 'hit' || e.type === 'parry' ||
          e.type === 'block' || e.type === 'break')) this.stage.frameBegin(match)
      this.remainder = Math.max(0, this.remainder - STEP)
      seconds += STEP
    }
    const done = clip.position >= clip.duration
    if (done) this.remainder = 0
    const elapsed = Math.max(0, seconds + this.remainder - previous)
    this.stage.drawBattle(match, elapsed, dt, done ? 1 : this.remainder / STEP, 0, this.lens)
    if (!this.paused) this.audio.update(elapsed, match, this.stage.heading())
    this.track.style.transform = 'scaleX(' + clip.position / clip.duration + ')'
    if (done) {
      this.pause()
      this.sync()
    }
  }
}
