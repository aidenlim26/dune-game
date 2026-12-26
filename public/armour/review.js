'use strict'

const models = [
  {
    steel: 'An ivory belly curves toward a fine point. A branching incision follows the raised ridge. The cast metal grip seats against a hooked guard.', tip: 393,
    title: 'Rider', previousSpan: 658, group: 'Fedaykin', weapon: 'Carved tooth knife',
    notes: 'Sand-colored plates cover a dark pressure suit. The visor sits below a double brow. Four angled intakes meet the central row of seals.',
    measures: [1856, 207, 539, 338, 175, 139, 482],
  },
  {
    steel: 'A shallow curve continues from the dark steel socket to a lifted point. A bronze lip surrounds the small oval guard. The long grip has a spiral binding.', tip: 716,
    title: 'Vermilion Court', previousSpan: 699, group: 'Enfeil', weapon: 'Curved saber',
    notes: 'Twelve ribs support the wide hat. The fluted mask meets a raised collar. Bronze piping traces each overlapping plate below the blue steel shoulders.',
    measures: [1846, 202, 543, 322, 189, 141, 949],
  },
  {
    steel: 'A field of diagonal grooves catches the light across a dark straight blade. A short clipped point and broad bevel break the silhouette.', tip: 678,
    title: 'Ash Guard', previousSpan: 762, group: 'Harkonnen', weapon: 'Milled backsword',
    notes: 'A stippled black dome sits above twin breathing lines. A strap crosses the upper chest. The lower ribs compress beneath the breastplate and the cloak hangs from the collar.',
    measures: [1864, 222, 546, 326, 186, 138, 837],
  },
  {
    steel: 'A bright edge and a row of close teeth frame a recessed central channel. An oval guard and compact pommel leave room to brace the weapon with both hands.', tip: 647,
    title: 'Ivory Legion', previousSpan: 673, group: 'Sardaukar', weapon: 'Serrated sword',
    notes: 'A smoked face shield meets a slotted respirator. Red streaks mark the shell. Wrapped sleeves flex below the white shoulder caps, leaving the elbows free.',
    measures: [1863, 207, 540, 333, 169, 126, 789],
  },
]
const id = name => document.getElementById(name)
const views = [...document.querySelectorAll('#views button')]
const choices = [...document.querySelectorAll('.choices button')]
const plate = id('canvas')
const compare = id('compare')
const slider = id('slider')
const query = new URLSearchParams(location.search)
let selected = -1
let view = views.find(b => b.dataset.view === query.get('view'))?.dataset.view ?? 'front'
let comparing = query.has('compare')

function split() {
  const pct = Number(slider.value)
  plate.style.setProperty('--at', pct + '%')
  slider.setAttribute('aria-valuetext', pct + '% original, ' + (100 - pct) + '% refitted')
}

function showMetrics(m) {
  id('troop').textContent = m.title
  id('designation').textContent = m.group + '  /  ' + m.weapon
  id('description').textContent = m.notes
  const weapon = view === 'weapons'
  if (weapon) {
    id('troop').textContent = m.weapon
    id('designation').textContent = m.group + '  /  ' + m.title
    id('description').textContent = m.steel
  }
  const delta = id('delta')
  delta.hidden = !comparing
  if (comparing) {
    const previous = weapon ? (selected === 0 ? 771 : m.measures[6]) : m.previousSpan
    const current = m.measures[weapon ? 6 : 2]
    const part = weapon ? 'Overall length' : 'Shoulder span'
    const reduction = Math.round(100 * (1 - current / previous))
    delta.textContent = reduction === 0 ? part + ' unchanged at ' + current + ' mm' :
      part + '  ' + previous + ' → ' + current + ' mm  ·  −' + reduction + '%'
  }
  const labels = weapon ? ['Overall length', 'Grip center to point', 'Exposed blade axis'] : ['Standing height', 'Helmet width', 'Shoulder span', 'Waist width', 'Thigh width', 'Calf width', 'Weapon length']
  if (!weapon && selected === 1) {
    labels[0] += ' without hat'
    labels[1] = 'Mask width'
  }
  const table = id('measurements')
  table.replaceChildren()
  const values = weapon ? [m.measures[6], m.tip, m.tip - 97] : m.measures
  for (const [i, value] of values.entries()) {
    const label = document.createElement('dt')
    label.textContent = labels[i]
    const number = document.createElement('dd')
    number.textContent = value + ' mm'
    if (!weapon && i === 2) number.textContent += ' · ' + (100 * value / m.measures[0]).toFixed(1) + '%'
    table.append(label, number)
  }
}

function render() {
  const solo = selected !== -1
  const blade = view === 'weapons'
  const close = ['detail', 'masks', 'rear'].includes(view)
  const ratio = blade ? 2969 / 1800 : close ? 3941 / 1080 : view === 'side' ? 3514 / 1800 : 1.78
  const cropScale = solo ? (blade ? 4 : .25) : 1
  plate.style.setProperty('--ratio', String(ratio * cropScale))
  plate.style.setProperty('--crop', (solo ? -100 * selected : 0) + '%')
  plate.classList.toggle('blade', blade)
  plate.parentElement.classList.toggle('single', solo)
  plate.parentElement.classList.toggle('weapon', blade && solo)
  id('dossier').hidden = !solo
  if (solo) showMetrics(models[selected])
  for (const b of views) b.setAttribute('aria-pressed', String(b.dataset.view === view))
  choices.forEach((b, i) => b.setAttribute('aria-pressed', String(i === selected)))
  compare.setAttribute('aria-pressed', String(comparing))
  id('wipe').hidden = !comparing
  if (comparing) id('before').src = 'old-' + view + '.jpg'
  id('current').src = view + '.jpg'
  id('current').alt = (solo ? models[selected].title : 'Rider, Vermilion Court, Ash Guard and Ivory Legion') + ' · ' + view
  id('original').href = view + '.jpg'
  const help = blade ? 'Weapons run top to bottom in the order below.' : 'Select a soldier to inspect armor and proportions.'
  id('instruction').textContent = comparing ? 'Drag the line. The original is on the left. The refit and its measurements are on the right.' :
    solo && blade ? 'Lengths follow the weapon axis. The exposed blade starts at the socket.' :
    solo ? 'Measurements use the neutral stance. The percentage shows shoulder span relative to height.' : help
  split()
}

for (const b of views) b.onclick = () => {
  view = b.dataset.view
  render()
}
choices.forEach((button, i) => {
  button.onclick = () => {
    selected = i === selected ? -1 : i
    slider.value = selected === -1 ? '38' : '50'
    render()
  }
})
compare.onclick = () => {
  comparing = !comparing
  render()
  if (comparing) slider.focus({ preventScroll: true })
}
slider.oninput = split
id('all').onclick = () => {
  selected = -1
  slider.value = '38'
  render()
}
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return
  if (comparing) compare.click()
  else if (selected !== -1) id('all').click()
})
render()
