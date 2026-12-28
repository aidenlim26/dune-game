import type { Spawn } from './command.ts'
import { Timer } from 'three'
import { opposition } from './campaign.ts'
import { AssaultOrders } from './play/assault-orders.ts'
import { createMatch } from './combat/index.ts'
import { createStage } from './play/stage.ts'
import { CameraRig, supportTarget } from './play/camera.ts'
import { Flow } from './play/flow.ts'
import { BattleClock } from './play/clock.ts'
import { bindControls } from './play/input.ts'
import { loadSettings, saveSettings } from './play/preferences.ts'
import { createSound } from './sound/index.ts'
import { Menu, node } from './ui/menu.ts'
import type { Duelist } from './ui/menu.ts'
import { ReplayBuffer } from './play/replay.ts'
import { Review } from './ui/review.ts'
import { Lobby } from './ui/lobby.ts'
import type { RemoteMatch } from './online/match.ts'
import { Hud } from './ui/hud.ts'
import { companion, hostile, STEP } from './shared.ts'
import type { Actor, CombatEvent, Kind, Mode } from './shared.ts'

async function boot() {
  const canvas = node<HTMLCanvasElement>('view')
  const prefs = loadSettings()
  const flow = new Flow()
  const orders = new AssaultOrders()
  const rig = new CameraRig(prefs)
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
  let start: Spawn = 'west'
  let opponent: Duelist = 'captain'
  let rollingTime = 0, rollingFrames = 0, fps = 0, frames = 0
  let redraw = true, lost = false
  const diagnostics = import.meta.env.DEV && new URLSearchParams(location.search).has('inspect')
  const menu = new Menu(flow, prefs, {
    run, resume, watch, menu: toTitle,
    briefing: () => orders.preview(prefs.difficulty),
    lobby: open => open ? lobby.open() : lobby.leave(),
    changed(key) {
      if (key === 'volume') audio.setVolume(prefs.volume / 100)
      if (key === 'quality' || key === 'reducedFlash' || key === 'blood' || key === 'sharpness') {
        stage.configure()
        redraw = true
      }
      if (key === 'quality') resize()
      if (key === 'fps') node('fps').hidden = !prefs.fps
    },
  })
  const lobby = new Lobby(duel => {
    flow.back()
    run('duel', 'guard', undefined, duel)
  }, reason => {
    if (flow.outcome && match.online) {
      match.online.closed = reason
      menu.show(match, hud.parries, hud.personal)
      return
    }
    flow.disconnected()
    toTitle()
    menu.notice(reason, 5)
  })
  const review = new Review(tape, stage, audio, endReview, () => menu.mute())
  const controls = bindControls(canvas, {
    active: () => flow.playing,
    pause,
    look: (dx, dy) => rig.move(dx, dy),
    mute: () => menu.mute(),
    orbit: on => rig.orbit(on),
    switchView() {
      prefs.view = rig.isFirst ? 'chase' : 'eyes'
      saveSettings(prefs)
    },
    hud() {
      hud.hidden = !hud.hidden
      node('fps').hidden = hud.hidden || !prefs.fps
    },
    support() {
      if (!match.callSupport) return
      const enemy = supportTarget(match, rig.yaw)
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

  function run(mode: Mode, rival?: Duelist, spawn?: Spawn, duel?: RemoteMatch) {
    if (!duel && match.online && flow.outcome) {
      if (lobby.connected && !match.online.closed) return lobby.fight()
      toTitle()
      return node('invite').click()
    }
    if (lost || !flow.start(mode)) return
    if (rival) opponent = rival
    if (spawn) start = spawn
    match = duel ?? createMatch(mode, prefs.difficulty,
      mode === 'citadel' ? orders.deploy(prefs.difficulty) : Math.floor(Math.random() * 0x100000000), opponent, start)
    tape.reset(match)
    tickLog.length = 0
    clock.reset()
    rig.reset(match.citadel ? match.player : undefined, duel?.player.yaw)
    stage.reset()
    audio.reset()
    const army = opposition(mode, opponent)
    stage.setArmy(army)
    audio.setArmy(army)
    hud.reset(mode, army, !!duel)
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
    if (match.online) lobby.release()
    controls.release()
    audio.setActive(false)
    menu.show(match)
    node('fps').hidden = true
  }

  function toTitle() {
    if (!flow.title()) return
    lobby.leave()
    controls.release()
    audio.setActive(false)
    stage.reset()
    rig.reset()
    menu.show()
    node('fps').hidden = !prefs.fps
  }

  function tick(step: number) {
    stage.frameBegin(match)
    const input = controls.buffer.consume(rig.aim())
    if ((match.citadel && (input.signal || (match.citadel.mounts[0].landedAt < 0 && (input.cut || input.sweep)))) ||
        (match.harvest?.phase === 'ride' && (input.cut || input.sweep))) {
      const { position, rotation } = rig.camera
      input.sight = { x: position.x, y: position.y, z: position.z, yaw: rotation.y, pitch: rotation.x }
    }
    const attempt = match.lesson?.attempt
    match.step(step, input)
    if (attempt !== match.lesson?.attempt) {
      rig.reset()
      stage.frameBegin(match)
    }
    if (!match.citadel && !match.online) tape.record(match)
    for (const e of match.events) {
      if (!match.online) clock.impact(e, match.player.id)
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
      const selected = selecting
        ? document.querySelector<HTMLButtonElement>('#' + flow.screen + ' .chosen')?.dataset.do ?? 'guard' : 'rider'
      const kind = selected === 'trial' ? 'captain' : selected as Kind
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
    lobby.leave()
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
      sand: a.sand && { ...a.sand }, hp: a.hp, stamina: a.stamina, action: a.action, attack: a.attack, progress: a.progress,
      inside: a.inside, binding: a.binding, highGuard: a.highGuard, phase: a.phase, phaseT: a.phaseT, cooldown: a.sandCooldown, riposte: a.riposte,
      rank: a.rank, drill: a.drill, level: a.level, maxHp: a.maxHp, maxStamina: a.maxStamina,
    })
    Object.defineProperty(window, 'windscar', {
      value: () => ({
        online: match.online && { ...match.online },
        screen: flow.screen, mode: flow.mode, view: prefs.view, replay: review.info,
        quality: prefs.quality, difficulty: flow.mode === 'trial' && flow.screen !== 'title' ? 'legend' : prefs.difficulty, muted: !prefs.volume,
        time: match.time, wave: match.wave, waveTime: match.waveTime, kills: match.kills, personal: hud.personal,
        citadel: match.citadel && structuredClone(match.citadel),
        harvest: match.harvest && structuredClone(match.harvest),
        raid: match.raid && structuredClone(match.raid),
        objective: match.objective && { ...match.objective, zone: { ...match.objective.zone } },
        lesson: match.lesson && { ...match.lesson },
        support: match.support && { ...match.support },
        player: sample(match.player), enemies: match.actors.filter(a=>hostile(a) && (!match.citadel || a.id!==100)).map(sample),
        sovereign: match.citadel && sample(match.actors[100]),
        allies: match.actors.filter(companion).map(sample),
        camera: { position: rig.camera.position.toArray(), fov: rig.camera.fov, pitch: rig.camera.rotation.x },
        inspection: { turn: menu.inspection.turn, zoom: menu.inspection.zoom, lift: menu.inspection.lift },
        yaw: rig.yaw, pitch: rig.pitch, events: tickLog.map(e => ({...e})),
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
  if (location.hash === '#online' || location.hash.startsWith('#duel=')) node('invite').click()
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
