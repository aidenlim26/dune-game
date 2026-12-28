import { lane } from './assault.ts'
import { dune, FOOTHOLD_RADIUS, spawns, type Foothold, type Spawn } from '../command.ts'

// Draw the relief once, from the same height function used by the riders.
let relief: HTMLCanvasElement | undefined
function survey() {
  const sheet = document.createElement('canvas')
  sheet.width = 960
  sheet.height = 864
  const c = sheet.getContext('2d')!
  const data = c.createImageData(sheet.width, sheet.height)
  let i = 0
  for (let b = 0; b < sheet.height; ++b) {
    for (let a = 0; a < sheet.width; ++a) {
      const x = (a - 480) / 2.76, z = (b - 442) / 2.76
      const h = dune(x,z), slope = dune(x+1,z+.45) - h
      const contour = h > .1 && h % 1.15 < .094
      const grain = (a * 251 + b * 133 + a*b*57) % 31
      const k = 34 + h*3 + slope*60 + (contour ? 31 : 0) + grain*.24
      data.data[i++] = k*1.09
      data.data[i++] = k*.83
      data.data[i++] = k*.59
      data.data[i++] = 255
    }
  }
  c.putImageData(data, 0, 0)
  return sheet
}

export function brief(canvas: HTMLCanvasElement, selected: Spawn, f: Foothold) {
  const key = selected + '/' + f.x
  if (canvas.dataset.selection === key) return
  canvas.dataset.selection = key
  canvas.setAttribute('aria-label', 'Deployment map. Hold the '+lane(f).toLowerCase()+' just inside the gate.')
  const c = canvas.getContext('2d')!
  c.drawImage(relief ??= survey(), 0, 0, canvas.width, canvas.height)
  const parchment = '#ffda96'
  c.save()
  c.translate(600,550)
  c.scale(3.45,3.45)
  c.strokeStyle = '#ffdfa126'
  c.lineWidth = .34
  for (let d = -160; d <= 160; d+=20) {
    c.beginPath()
    c.moveTo(-180, d); c.lineTo(180, d)
    c.moveTo(d, -160); c.lineTo(d, 160)
    c.stroke()
  }
  c.textAlign = 'center'
  c.font = '600 7.3px "Barlow Semi Condensed", sans-serif'
  c.fillStyle = parchment
  c.fillText('I M P E R I A L    H A L L', 0, -104)
  for (let i = 0; i < 9; ++i) {
    c.fillStyle = i === 0 ? '#100d0c' : '#413c34'
    c.strokeStyle = '#caa574'
    c.lineWidth = i ? .47 : 1.2
    c.fillRect(-45+3*i, -94+i*3, 90-6*i, 74-6*i)
    c.strokeRect(-45+3*i, -94+i*3, 90-6*i, 74-6*i)
  }
  c.fillStyle = '#171311'
  c.fillRect(-11,-45,22,27)
  c.fillStyle = '#ffc966'
  c.beginPath(); c.arc(0,-43,2.85,0,Math.PI*2); c.fill()
  c.strokeStyle = '#f9b75d'
  c.beginPath(); c.moveTo(0,-43); c.lineTo(59,-43); c.lineTo(70,-54); c.stroke()
  c.textAlign = 'left'
  c.fillText('SENTRY', 73,-52)
  c.strokeStyle = c.fillStyle = '#99eadb'
  c.lineWidth = 1
  c.beginPath(); c.arc(f.x,f.z,FOOTHOLD_RADIUS-.95,0,Math.PI*2); c.stroke()
  c.beginPath(); c.moveTo(f.x-FOOTHOLD_RADIUS,f.z); c.lineTo(-59,f.z); c.lineTo(-69,-46); c.stroke()
  c.textAlign = 'right'
  c.fillText(lane(f).toUpperCase(),-72,-44)
  c.textAlign = 'center'
  for (let j=0; j<30; ++j) {
    c.fillStyle = '#eb9375'
    c.fillRect(-42+(j%15)*6,-10+Math.floor(j/15)*5,2.6,2.6)
  }
  for (const [i, key] of spawns.entries()) {
    const x = (i - 1)*74, z = i===1 ? 60 : 86
    const hot = selected === key
    c.strokeStyle = c.fillStyle = hot ? '#fff0bf' : '#a8bbb2'
    c.globalAlpha = hot ? 1 : .64
    c.lineWidth = hot ? 1.32 : .81
    c.setLineDash([3,2])
    c.beginPath(); c.moveTo(x,z-5); c.quadraticCurveTo(x*.92,25, x*.23,8); c.stroke()
    c.setLineDash([])
    c.beginPath(); c.moveTo(x*.23,5); c.lineTo(x*.23-3,11); c.lineTo(x*.23+3,11); c.fill()
    c.beginPath(); c.arc(x,z,hot ? 8 : 5,0,Math.PI*2); c.stroke()
    c.beginPath(); c.arc(x,z,2.1,0,Math.PI*2); c.fill()
    c.fillText(['WEST DUNES', 'SOUTH RIDGE', 'EAST SWEEP'][i], x,z+18)
  }
  c.restore()
}
