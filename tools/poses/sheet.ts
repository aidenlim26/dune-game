import { STEP } from '../../src/shared.ts'
import type { Kind } from '../../src/shared.ts'
import { createStage } from './stage.ts'
import type { View } from './stage.ts'
import { commands, groups, record, strikes, titles } from './timeline.ts'
import type { Clip, Direction, Take } from './timeline.ts'

const defaultRows: [Clip, Direction, View, string][] = [
  ['cut', 'forward', 'angle', 'Cut'],
  ['backcut', 'forward', 'angle', 'Backcut'],
  ['roll', 'forward', 'side', 'Roll'],
  ['dead', 'forward', 'side', 'Knockdown · front impact'],
  ['dead', 'left', 'angle', 'Knockdown · left impact'],
]

type Strike = ReturnType<typeof strikes>[number]

function samples(take: Take, strike?: Strike) {
  if (strike) {
    const { start, charge, active, contact, recover, end } = strike
    return [start, charge ?? start + Math.round((active - start) * 0.55), active,
      contact, recover - 1, recover + Math.round((end - 1 - recover) * 0.58)]
  }
  const last = take.frames.length - 1
  if (take.id === 'roll') return [0, 0.19, 0.34, 0.5, 0.7, 0.94].map(p => Math.round(p * last))
  return [0, 0.15, 0.32, 0.52, 0.79, 1.5].map(t => Math.round(t / STEP))
}

/** Keep the original five rows by default. In a sequence each row samples
 * the same continuous take so the transition into the next strike survives. */
export function studyRows(kind: Kind, clip?: string) {
  const row = (take: Take, view: View, label: string, strike?: Strike) =>
    ({ take, view, label, strike, frames: samples(take, strike) })
  if (!clip) return defaultRows.map(([id, direction, view, label]) => {
    const take = record(kind, id, direction)
    return row(take, view, label, strikes(take)[0])
  })
  const ids = clip === 'strikes' ? groups.Strikes :
    [...groups.Strikes, ...groups.Sequences].filter(id => id === clip && id !== 'collapse')
  if (!ids.length) throw new Error('Choose strikes, a strike, or a sequence with an attack.')
  return ids.flatMap(id => {
    const take = record(kind, id)
    return strikes(take).map(s => {
      const view = s.attack === 'reverse' ? 'side' : s.attack === 'collar' ? 'front' : 'angle'
      const command = kind === 'rider' && commands[s.attack]
      return row(take, view, titles[s.attack] + (command ? '   ·   ' + command : ''), s)
    })
  })
}

/** Copy each WebGL frame synchronously, before the drawing buffer is cleared. */
export function sheet(canvas: HTMLCanvasElement, kind: Kind, clip?: string) {
  const rows = studyRows(kind, clip)
  const w = 390, h = 323, gap = 10, margin = 24, rowHeight = h + 72
  canvas.style.cssText = 'position:fixed;inset:0;width:' + w + 'px;height:' + h + 'px'
  const stage = createStage(canvas)
  const output = document.createElement('canvas')
  output.width = w * 6 + gap * 5 + margin * 2
  output.height = 80 + rowHeight * rows.length + margin
  const ctx = output.getContext('2d')!
  ctx.fillStyle = '#181b1d'
  ctx.fillRect(0, 0, output.width, output.height)
  ctx.fillStyle = '#f4bb77'
  ctx.font = 'bold 25px system-ui'
  ctx.fillText('WINDSCAR   /   ' + kind.toUpperCase() + (clip ? '   /   ' + clip.toUpperCase() : ''), margin, 45)
  ctx.fillStyle = '#ccd0d0'
  ctx.font = '16px monospace'
  ctx.textAlign = 'right'
  ctx.fillText('120 Hz     ◆  Forward crossing or full extension     /     Times relative to clip start', output.width - margin, 44)
  ctx.textAlign = 'left'
  try {
    for (const [r, { take, view, label, frames, strike }] of rows.entries()) {
      const y = 80 + r * rowHeight
      if (take !== rows[r - 1]?.take) stage.load(take)
      stage.cutaway(take.underground)
      stage.view(view, !!clip)
      ctx.font = '600 19px system-ui'
      ctx.fillStyle = '#f2f1eb'
      ctx.fillText(label, margin, y + 8)
      for (const [c, i] of frames.entries()) {
        const x = margin + c * (w + gap)
        const actor = take.frames[i]
        stage.guides(!!clip && actor.phase === 'active' && actor.attack !== 'kick')
        stage.seek(i)
        stage.draw()
        ctx.drawImage(canvas, x, y + 20, w, h)
        const contact = take.contacts.includes(i)
        ctx.fillStyle = contact ? '#f4bb77' : '#aab0b0'
        if (contact) ctx.fillRect(x, y + 20 + h, w, 3)
        ctx.font = '15px monospace'
        ctx.fillText('F ' + String(i).padStart(3, '0') + '   ' + Math.round(i * STEP * 1000) + ' ms', x + 7, y + 44 + h)
        const phase = strike?.charge === i ? 'Charge' : actor.phase === 'none' ? titles[take.id] : actor.phase
        ctx.textAlign = 'right'
        ctx.fillText(contact ? '◆  CONTACT' : phase.toUpperCase(), x + w - 7, y + 44 + h)
        ctx.textAlign = 'left'
      }
    }
  } finally {
    stage.dispose()
  }
  output.id = 'sheet'
  output.style.cssText = 'width:100%;height:auto;cursor:auto'
  document.body.replaceChildren(output)
}
