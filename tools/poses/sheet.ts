import { STEP } from '../../src/shared.ts'
import type { Kind } from '../../src/shared.ts'
import { createStage } from './stage.ts'
import type { View } from './stage.ts'
import { record, titles } from './timeline.ts'
import type { Clip, Direction, Take } from './timeline.ts'

const rows: [Clip, Direction, View, string][] = [
  ['cut', 'forward', 'angle', 'Cut'],
  ['backcut', 'forward', 'angle', 'Backcut'],
  ['roll', 'forward', 'side', 'Roll'],
  ['dead', 'forward', 'side', 'Knockdown · front impact'],
  ['dead', 'left', 'angle', 'Knockdown · left impact'],
]

function samples(take: Take) {
  const active = take.spans.find(s => s.phase === 'active')
  const last = take.frames.length - 1
  if (active) return [0, Math.round(active.start * 0.55), active.start, take.focus, active.end - 1,
    Math.round(active.end + (last - active.end) * 0.58)]
  if (take.id === 'roll') return [0, 0.19, 0.34, 0.5, 0.7, 0.94].map(p => Math.round(p * last))
  return [0, 0.15, 0.32, 0.52, 0.79, 1.5].map(t => Math.round(t / STEP))
}

/** Copy each WebGL frame synchronously, before the drawing buffer is cleared. */
export function sheet(canvas: HTMLCanvasElement, kind: Kind) {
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
  ctx.fillText('WINDSCAR   /   ' + kind.toUpperCase(), margin, 45)
  ctx.fillStyle = '#ccd0d0'
  ctx.font = '16px monospace'
  ctx.textAlign = 'right'
  ctx.fillText('120 Hz     ◆  Nearest forward sweep     /     Times relative to clip start', output.width - margin, 44)
  ctx.textAlign = 'left'
  try {
    for (const [r, [id, direction, view, label]] of rows.entries()) {
      const y = 80 + r * rowHeight
      const take = record(kind, id, direction)
      stage.load(take)
      stage.view(view)
      ctx.font = '600 19px system-ui'
      ctx.fillStyle = '#f2f1eb'
      ctx.fillText(label, margin, y + 8)
      for (const [c, i] of samples(take).entries()) {
        const x = margin + c * (w + gap)
        const actor = take.frames[i]
        stage.seek(i)
        stage.draw()
        ctx.drawImage(canvas, x, y + 20, w, h)
        const contact = take.contacts.includes(i)
        ctx.fillStyle = contact ? '#f4bb77' : '#aab0b0'
        if (contact) ctx.fillRect(x, y + 20 + h, w, 3)
        ctx.font = '15px monospace'
        ctx.fillText('F ' + String(i).padStart(3, '0') + '   ' + Math.round(i * STEP * 1000) + ' ms', x + 7, y + 44 + h)
        const phase = actor.phase === 'none' ? titles[id] : actor.phase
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
