import { Timer } from 'three'
import { opposition } from './campaign.ts'
import { createMatch } from './combat/index.ts'
import { createStage } from './play/stage.ts'
import { CameraRig, pickOpponent } from './play/camera.ts'
import { Flow } from './play/flow.ts'
import { BattleClock } from './play/clock.ts'
import { bindControls } from './play/input.ts'
import { loadSettings, saveSettings } from './play/preferences.ts'
import { createSound } from './sound/index.ts'
import { Menu, node } from './ui/menu.ts'
import type { Duelist } from './ui/menu.ts'
import { ReplayBuffer } from './play/replay.ts'
import { Review } from './ui/review.ts'
import { Hud } from './ui/hud.ts'
import { companion, hostile, STEP } from './shared.ts'
import type { Actor, CombatEvent, Kind, Mode } from './shared.ts'

async function boot() {
  const canvas = node<HTMLCanvasElement>('view')
  const prefs = loadSettings()
  const flow = new Flow()
  const rig = new CameraRig(prefs)
  let thirdView: 'wide' | 'chase' = prefs.view === 'wide' ? 'wide' : 'chase'
  const clock = new BattleClock()
  const hud = new Hud(prefs)
  const stage = createStage(canvas, rig, prefs)
  const audio = createSound()
  const tape = new ReplayBuffer()
  const frameClock = new Timer()
  frameClock.connect(document)
  const tickLog: (CombatEvent & { at: number })[] = []
  const portrait = createMatch('duel', 'veteran').player
  let match = createMatch('battle', prefs.difficulty)
  let opponent: Duelist = 'captain'
  let rollingTime = 0, rollingFrames = 0, fps = 0, frames = 0
  let redraw = true, lost = false
  const diagnostics = import.meta.env.DEV && new URLSearchParams(location.search).has('inspect')
  const menu = new Menu(flow, prefs, {
    run, resume, watch, menu: toTitle,
    changed(key) {
      if (key === 'view' && prefs.view !== 'eyes') thirdView = prefs.view
      if (key === 'volume') audio.setVolume(prefs.volume / 100)
      if (key === 'quality' || key === 'reducedFlash' || key === 'blood' || key === 'sharpness') {
        stage.configure()
        redraw = true
      }
      if (key === 'quality') resize()
      if (key === 'fps') node('fps').hidden = !prefs.fps
    },
  })
  const review = new Review(tape, stage, audio, endReview, () => menu.mute())
  const controls = bindControls(canvas, {
    active: () => flow.playing,
    pause,
    look: (dx, dy) => rig.move(dx, dy),
    mute: () => menu.mute(),
    orbit: on => rig.orbit(on),
    distance() {
      thirdView = prefs.view === 'wide' ? 'chase' : 'wide'
      prefs.view = thirdView
      saveSettings(prefs)
    },
    switchView() {
      prefs.view = rig.isFirst ? thirdView : 'eyes'
      saveSettings(prefs)
    },
    hud() {
      hud.hidden = !hud.hidden
      node('fps').hidden = hud.hidden || !prefs.fps
    },
    lock() {
      if (rig.locked) rig.toggleLock(match)
      else if (!rig.toggleLock(match)) menu.notice('No target in range', .75)
    },
    cycle: () => { rig.cycle(match) },
    support() {
      if (!match.callSupport) return
      const enemy = rig.target(match) ?? pickOpponent(match, rig.yaw)
      const answer = match.callSupport(enemy?.id ?? -1)
      menu.notice({
        sent: 'Rider moving to support you',
        invalid: 'Choose a defender within 12 m',
        unavailable: 'No rider available',
        recovering: 'Wait before calling again',
      }[answer])
    },
    pointer(locked) {
      if (!locked && flow.playing) menu.notice('Click to capture the mouse', 2.5)
    },
  })

  function resize() {
    stage.resize(innerWidth, innerHeight)
    hud.resize(innerWidth, innerHeight)
    redraw = true
  }

  function begin() {
    menu.show(match)
    controls.capture()
    audio.unlock()
    audio.setActive(true)
    frameClock.reset()
  }

  function run(mode: Mode, rival?: Duelist) {
    if (lost || !flow.start(mode)) return
    if (rival) opponent = rival
    match = createMatch(mode, prefs.difficulty, Math.floor(Math.random() * 0x100000000), opponent)
    tape.reset(match)
    tickLog.length = 0
    clock.reset()
    rig.reset()
    stage.reset()
    audio.reset()
    const army = opposition(mode, opponent)
    stage.setArmy(army)
    audio.setArmy(army)
    hud.reset(mode, army)
    node('fps').hidden = !prefs.fps
    begin()
  }

  function watch() {
    if (lost || !flow.watch()) return
    if (!review.open(prefs.shake / 100)) {
      flow.returnToResult()
      menu.notice('This exchange is unavailable.')
      return
    }
    menu.show(match)
    frameClock.reset()
  }

  function endReview() {
    if (!flow.returnToResult()) return
    review.close()
    menu.show(match, hud.parries, hud.personal)
  }

  function resume() {
    if (lost || !flow.resume()) return
    begin()
  }

  function pause() {
    if (!flow.pause()) return
    controls.release()
    audio.setActive(false)
    menu.show(match)
    node('fps').hidden = true
  }

  function toTitle() {
    if (!flow.title()) return
    controls.release()
    audio.setActive(false)
    stage.reset()
    rig.reset()
    menu.show()
    node('fps').hidden = !prefs.fps
  }

  function tick(step: number) {
    stage.frameBegin(match)
    const input = controls.buffer.consume(rig.aim(match))
    input.travelYaw = rig.travelYaw(input.yaw)
    const attempt = match.lesson?.attempt
    match.step(step, input)
    if (attempt !== match.lesson?.attempt) {
      rig.reset()
      stage.frameBegin(match)
    }
    tape.record(match)
    for (const e of match.events) {
      clock.impact(e, match.player.id)
      rig.onEvent(e, match.player.id)
      hud.onEvent(e, match)
      stage.event(e, match)
      audio.event(e, match)
      if (diagnostics) {
        if (tickLog.length >= 64) tickLog.shift()
        tickLog.push({ ...e, at: match.time })
      }
    }
    // Freeze the contact positions with the contact pose. Both ends of the
    // interpolation must agree or the blade retreats when the stop releases.
    if (clock.frozen) stage.frameBegin(match)
    if (match.status !== 'playing' && flow.finish(match.status)) {
      controls.release()
      menu.show(match)
    }
  }

  function update(dt: number) {
    menu.step(dt)
    if (flow.base === 'title') {
      const selecting = flow.screen === 'duel' || flow.screen === 'armies'
      const kind = selecting
        ? document.querySelector<HTMLButtonElement>('#' + flow.screen + ' .chosen')?.dataset.do as Kind ?? 'guard' : 'rider'
      menu.inspection.advance(dt)
      stage.drawPortrait(dt, portrait, kind, flow.screen === 'armies', menu.inspection)
    } else if (flow.reviewing) {
      review.render(dt, redraw)
    } else if (flow.active) {
      const previous = clock.blend
      const seconds = clock.advance(dt, tick)
      const elapsed = Math.max(0, seconds + (clock.blend - previous) * STEP)
      stage.drawBattle(match, elapsed, dt, clock.blend, flow.outroTime)
      audio.update(elapsed, match, rig.yaw)
      if (flow.playing) hud.draw(dt, match, rig)
      if (flow.settle(seconds)) {
        audio.setActive(false)
        menu.show(match, hud.parries, hud.personal)
        node('fps').hidden = true
      }
    } else if (redraw) {
      stage.redraw()
    }
    redraw = false
    if (flow.active || flow.base === 'title') {
      rollingTime += dt
      rollingFrames++
      frames++
      if (rollingTime >= .5) {
        fps = Math.round(rollingFrames / rollingTime)
        rollingTime = rollingFrames = 0
        if (prefs.fps) node('fps').textContent = fps + ' FPS'
      }
    }
  }

  function frame() {
    if (lost || document.hidden) return
    frameClock.update()
    try {
      update(Math.min(.1, Math.max(0, frameClock.getDelta())))
    } catch (err) {
      stage.loop(null)
      controls.release()
      audio.setActive(false)
      failed(err)
    }
  }

  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault()
    lost = true
    review.pause()
    pause()
    menu.notice('Restoring graphics…')
  })
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false
    resize()
    menu.notice('Graphics restored')
    frameClock.reset()
  })
  window.addEventListener('resize', resize)
  window.addEventListener('pagehide', e => {
    if (e.persisted) return pause()
    stage.loop(null)
    controls.dispose()
    audio.dispose()
    frameClock.dispose()
    stage.dispose()
  }, { once: true })

  // The local QA build offers observation only. Tests still play through the UI.
  if (diagnostics) {
    const sample = (a: Actor) => ({
      id: a.id, kind: a.kind, x: a.x, z: a.z, yaw: a.yaw, vx: a.vx, vz: a.vz,
      hp: a.hp, stamina: a.stamina, action: a.action, attack: a.attack, progress: a.progress,
      highGuard: a.highGuard, phase: a.phase, phaseT: a.phaseT, cooldown: a.sandCooldown, riposte: a.riposte,
      rank: a.rank, drill: a.drill, level: a.level, maxHp: a.maxHp, maxStamina: a.maxStamina,
    })
    Object.defineProperty(window, 'windscar', {
      value: () => ({
        screen: flow.screen, mode: flow.mode, view: prefs.view, replay: review.info,
        quality: prefs.quality, difficulty: prefs.difficulty, muted: !prefs.volume,
        time: match.time, wave: match.wave, waveTime: match.waveTime, kills: match.kills, personal: hud.personal,
        objective: match.objective && { ...match.objective, zone: { ...match.objective.zone } },
        lesson: match.lesson && { ...match.lesson },
        support: match.support && { ...match.support },
        player: sample(match.player), enemies: match.actors.filter(hostile).map(sample),
        allies: match.actors.filter(companion).map(sample),
        camera: { position: rig.camera.position.toArray(), fov: rig.camera.fov, pitch: rig.camera.rotation.x },
        inspection: { turn: menu.inspection.turn, zoom: menu.inspection.zoom, lift: menu.inspection.lift },
        yaw: rig.yaw, pitch: rig.pitch, target: rig.target(match)?.id, events: tickLog.map(e => ({...e})),
        lockedPointer: controls.captured, frames, fps, stats: stage.stats(), parries: hud.parries,
      }),
    })
  }

  resize()
  audio.setVolume(prefs.volume / 100)
  node('fps').hidden = !prefs.fps
  await Promise.all([document.fonts.ready, stage.ready])
  // Warm both shadow and skinned-material pipelines behind the loading screen.
  stage.drawBattle(match, 0, 0, 1, 0)
  stage.reset()
  stage.drawPortrait(0, portrait, 'rider')
  menu.ready()
  frameClock.reset()
  stage.loop(frame)
}

function failed(reason: unknown) {
  console.error('Windscar could not render', reason)
  for (const el of document.querySelectorAll<HTMLElement>('.screen,#utilities,#hud')) el.hidden = true
  node('loading').hidden = false
  node('loading-note').textContent = 'The renderer stopped. Use a browser with hardware acceleration and WebGL 2.'
  node('reload').hidden = false
  node('reload').onclick = () => location.reload()
}
void boot().catch(failed)
