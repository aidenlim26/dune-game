import { Timer } from 'three'
import { STEP } from '../../src/shared.ts'
import { createStage, views } from './stage.ts'
import type { Light, View } from './stage.ts'
import { commands, directionLabel, directions, groups, kinds, matchFrame, record, reviewFrame, strikes, titles } from './timeline.ts'
import type { Clip, Direction, Take } from './timeline.ts'

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const parameter = new URLSearchParams(location.search)
const canvas = get<HTMLCanvasElement>('stage')
const kind = kinds.find(k => k === parameter.get('kind')) ?? 'rider'
const clips = Object.values(groups).flat()
const initial = clips.find(id => id === parameter.get('clip')) ?? 'cut'
const ms = (frame: number) => Math.round(frame * STEP * 1000)

function pressed(element: HTMLElement, value: boolean) {
  element.setAttribute('aria-pressed', String(value))
}

function init() {
  const stage = createStage(canvas)
  const time = new Timer()
  time.connect(document)
  const scrub = get<HTMLInputElement>('scrub')
  const speed = get<HTMLSelectElement>('speed')
  const light = get<HTMLSelectElement>('light')
  const jump = get<HTMLButtonElement>('jump')
  const first = get<HTMLButtonElement>('first')
  const cutaway = get<HTMLButtonElement>('cutaway')
  const orbitHelp = get('instructions').textContent
  const guides = get<HTMLButtonElement>('guides')
  const direction = get<HTMLSelectElement>('direction')
  const play = get<HTMLButtonElement>('play')
  const name = get('name'), phase = get('phase'), spans = get('spans')
  const cast = get('kinds'), library = get('library')
  const presets = document.querySelectorAll<HTMLButtonElement>('[data-view]')
  let playing = parameter.get('play') === '1'
  let repeat = true, grid = true, showBelow = true, showBlade = parameter.get('guides') === '1'
  let remainder = 0
  let selectedKind = kind
  let take: Take
  let windows: ReturnType<typeof strikes>

  function playback(on: boolean) {
    if (on && stage.index === take.frames.length - 1) seek(0)
    playing = on
    remainder = 0
    play.dataset.playing = String(on)
    play.setAttribute('aria-label', on ? 'Pause' : 'Play')
  }

  function seek(index: number) {
    const last = take.frames.length - 1
    const i = Math.max(0, Math.min(last, Math.round(index)))
    const actor = take.frames[i]
    const { tipY, reach, gap } = stage.seek(i)
    const part = take.spans.findIndex(s => i >= s.start && i < s.end)
    for (const [j, span] of [...spans.children].entries()) span.classList.toggle('current', j === part)
    const label = take.spans[part].label
    name.textContent = label
    const strike = windows.find(s => i >= s.start && i < s.end)
    const charging = strike?.charge !== undefined && i >= strike.charge && i < strike.active
    const cue = take.contacts.includes(i)
    const command = selectedKind === 'rider' && strike ? commands[strike.attack] : undefined
    get('command').textContent = command ? 'In game · ' + command : ''
    get('command').hidden = !command
    phase.textContent = actor.phase === 'none'
      ? actor.progress ? Math.round(actor.progress * 100) + '%  ·  ' + ms(i) + ' ms' : ms(i) + ' ms'
      : (charging ? 'charge' : actor.phase) + '  ·  ' + Math.round(actor.phaseT * 100) + '%' + (cue ? '  ◆ Contact' : '')
    get('frame').textContent = 'F ' + String(i).padStart(3, '0')
    get('clock').textContent = ms(i) + ' / ' + ms(last) + ' ms'
    get('needle').style.left = 100 * i / last + '%'
    scrub.valueAsNumber = i
    scrub.setAttribute('aria-valuetext', label + ', frame ' + i + ', ' + phase.textContent)
    get('blade').textContent = reach.toFixed(2) + ' m out · ' + tipY.toFixed(2) + ' m high'
    const ray = take.rays[i]
    const error = gap === null ? '' : ' · ' + (100 * gap).toFixed(1) + ' cm gap'
    get('reach').textContent = ray ? ray.reach.toFixed(2) + ' m out' + error : 'Inactive'
  }

  function frame(index: number) {
    playback(false)
    seek(index)
  }

  function cameraControls() {
    pressed(first, stage.first)
    for (const preset of presets) pressed(preset, !stage.first && stage.preset === preset.dataset.view)
    get('views').hidden = stage.first
    get('instructions').textContent = stage.first ? 'First-person arms · V to exit' : orbitHelp
    cutaway.hidden = !take.underground || stage.first
    stage.cutaway(!cutaway.hidden && showBelow)
    guides.disabled = stage.first
    pressed(guides, showBlade && !stage.first)
    get('metrics').hidden = !showBlade || stage.first
    stage.guides(showBlade)
    canvas.style.cursor = stage.first ? 'default' : ''
  }

  function camera(view: View) {
    stage.firstPerson(false)
    stage.view(view)
    cameraControls()
  }

  function load(id: Clip, next = selectedKind, start?: number) {
    const previous = take
    take = record(next, id, direction.value as Direction)
    windows = strikes(take)
    if (!previous) start = reviewFrame(take, parameter)
    const focus = previous && next !== selectedKind ? matchFrame(previous, stage.index, take) : take.focus
    selectedKind = next
    const modelHasArms = stage.load(take)
    const fall = id === 'dead' || id === 'collapse'
    if (fall) stage.firstPerson(false)
    first.disabled = !modelHasArms || fall
    first.title = fall ? 'Falls use the full-body model' : !modelHasArms ? 'Only the rider has first-person arms' : 'Toggle first person (V)'
    cameraControls()
    for (const tab of cast.querySelectorAll('button')) pressed(tab, tab.value === selectedKind)
    for (const button of library.querySelectorAll('button')) pressed(button, button.value === id)
    direction.parentElement!.hidden = !directionLabel(id)
    get('direction-label').textContent = directionLabel(id)
    jump.disabled = !take.contacts.length
    jump.title = take.contacts.length
      ? 'Forward sweep or full extension (C) · ' + take.contacts.map(i => ms(i) + ' ms').join(', ')
      : 'No attack in this clip'
    scrub.max = String(take.frames.length - 1)
    spans.replaceChildren()
    for (const s of take.spans) {
      const node = document.createElement('span')
      const charge = windows.some(strike => strike.charge === s.start)
      const part = charge ? 'Charge' : s.phase === 'none' ? s.label : s.phase === 'recover' ? 'Recovery' : s.phase
      const last = take.frames.length - 1
      const fraction = (Math.min(last, s.end - 0.5) - Math.max(0, s.start - 0.5)) / last
      node.className = s.phase
      node.style.width = 100 * fraction + '%'
      node.textContent = part[0].toUpperCase()
      const rest = document.createElement('span')
      rest.textContent = part.slice(1)
      node.append(rest)
      node.title = s.label + ' · ' + part + ' · F ' + s.start + '–' + (s.end - 1)
      spans.append(node)
    }
    get('cues').replaceChildren(...take.contacts.map(i => {
      const cue = document.createElement('i')
      cue.style.left = 100 * i / (take.frames.length - 1) + '%'
      return cue
    }))
    remainder = 0
    seek(start ?? (playing ? 0 : focus))
  }

  function select(parent: HTMLElement, id: string, label: string, onClick: () => void) {
    const button = document.createElement('button')
    button.value = id
    button.textContent = label
    button.onclick = onClick
    parent.append(button)
  }
  for (const k of kinds) select(cast, k, k, () => load(take.id, k))
  for (const [name, ids] of Object.entries(groups)) {
    const section = document.createElement('section')
    const heading = document.createElement('h3')
    const choices = document.createElement('div')
    heading.textContent = name
    choices.className = 'choices'
    for (const id of ids) select(choices, id, titles[id], () => load(id))
    section.append(heading, choices)
    library.append(section)
  }

  direction.onchange = () => load(take.id, selectedKind, stage.index)
  light.onchange = () => stage.lighting(light.value as Light)
  play.onclick = () => playback(!playing)
  first.onclick = () => {
    stage.firstPerson(!stage.first)
    cameraControls()
  }
  cutaway.onclick = () => {
    showBelow = !showBelow
    pressed(cutaway, showBelow)
    cameraControls()
  }
  get('grid').onclick = () => {
    grid = !grid
    pressed(get('grid'), grid)
    stage.grid(grid)
  }
  guides.onclick = () => {
    showBlade = !showBlade
    cameraControls()
    if (stage.preset) stage.view(stage.preset)
  }
  get('prev').onclick = () => frame(stage.index - 1)
  get('next').onclick = () => frame(stage.index + 1)
  get('loop').onclick = () => {
    repeat = !repeat
    pressed(get('loop'), repeat)
  }
  jump.onclick = () => frame(take.contacts.find(i => i > stage.index) ?? take.contacts[0])
  scrub.onpointerdown = () => playback(false)
  scrub.oninput = () => frame(scrub.valueAsNumber)
  for (const preset of presets) preset.onclick = () => camera(preset.dataset.view as View)
  canvas.ondblclick = () => camera('angle')
  canvas.addEventListener('pointerdown', cameraControls)
  canvas.addEventListener('wheel', cameraControls)
  document.addEventListener('keydown', e => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.target instanceof HTMLSelectElement) return
    const step = e.shiftKey ? 10 : 1
    if (e.code === 'ArrowRight') frame(stage.index + step)
    else if (e.code === 'ArrowLeft') frame(stage.index - step)
    else if (e.code === 'Home') frame(0)
    else if (e.code === 'End') frame(take.frames.length - 1)
    else if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
      const n = clips.indexOf(take.id) + (e.code === 'ArrowDown' ? 1 : -1)
      load(clips[(n + clips.length) % clips.length])
      library.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' })
    } else if (e.code === 'KeyR') camera('angle')
    else if (/^Digit[1-4]$/.test(e.code)) load(take.id, kinds[Number(e.code.at(-1)) - 1])
    else {
      const map: Record<string, string> = { Space: 'play', KeyC: 'jump', KeyL: 'loop', KeyB: 'guides', KeyG: 'grid', KeyV: 'first' }
      if (!map[e.code]) return
      if (!e.repeat) get(map[e.code]).click()
    }
    e.preventDefault()
  })

  const facing = parameter.get('direction'), style = parameter.get('light')
  const rate = [...speed.options].find(o => Number(o.value) === Number(parameter.get('speed')))
  if (rate) speed.value = rate.value
  if (facing && Object.hasOwn(directions, facing)) direction.value = facing
  if (style && [...light.options].some(o => o.value === style)) light.value = style
  stage.lighting(light.value as Light)
  load(initial, kind)
  playback(playing)
  camera(views.find(v => v === parameter.get('view')) ?? 'angle')
  if (parameter.get('view') === 'first') first.click()
  stage.draw()
  get('status').hidden = true
  document.body.dataset.ready = 'true'
  stage.renderer.setAnimationLoop(() => {
    time.update()
    if (playing) {
      remainder += Math.max(0, Math.min(0.1, time.getDelta())) * Number(speed.value) / STEP
      const whole = Math.floor(remainder)
      remainder -= whole
      if (whole > 0) {
        const next = stage.index + whole
        if (next >= take.frames.length && !repeat) frame(take.frames.length - 1)
        else seek(next % take.frames.length)
      }
    }
    stage.draw()
  })
  import.meta.hot?.dispose(() => {
    time.dispose()
    stage.dispose()
  })
}

if (!import.meta.env.DEV) throw new Error('Run the pose lab on the Vite dev server.')
try {
  if (parameter.has('sheet')) {
    const { sheet } = await import('./sheet.ts')
    sheet(canvas, kind, parameter.get('clip') ?? undefined)
  } else init()
} catch (error) {
  get('status').textContent = 'Pose lab failed to initialize. ' + String(error)
  throw error
}
