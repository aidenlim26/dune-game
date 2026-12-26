import assert from 'node:assert/strict'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { browse } from './browse.mjs'

// Capture the game canvas and the game's own Web Audio mix. This does not
// request a microphone, desktop capture, or access to an existing profile.
const take = process.argv[2] ?? 'ambush'
const army = ['guard', 'heavy', 'captain'].includes(take)
assert.ok(army || ['ambush', 'duel', 'battle', 'eyes', 'wide', 'footwork', 'rush'].includes(take))
const label = 'record-' + take
const early = (take === 'ambush' || take === 'footwork')
const duelist = take === 'duel' || take === 'eyes'
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const options = {
  width: 1920, height: 1080,
  prepare: page => page.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (target, ...args) {
      if (target === this.context.destination && this.context instanceof AudioContext && !window.filmMix) {
        window.filmMix = this.context.createMediaStreamDestination()
        connect.call(this, window.filmMix)
      }
      return connect.call(this, target, ...args)
    }
  }),
}

async function start(page) {
  return page.evaluate(() => {
    const video = document.getElementById('view')
    const stream = video.captureStream(60)
    stream.addTrack(window.filmMix.stream.getAudioTracks()[0].clone())
    const mimeType = [
      'video/mp4;codecs=avc1.64002A,mp4a.40.2', 'video/mp4;codecs=avc1.42002A,mp4a.40.2',
      'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus',
    ].find(type => MediaRecorder.isTypeSupported(type))
    if (!mimeType) throw new Error('No supported recorder available')
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 23000000, audioBitsPerSecond: 192000 })
    const pieces = []
    const started = performance.now()
    const duration = () => (performance.now() - started) / 1000
    const stopped = new Promise((resolve, reject) => {
      recorder.ondataavailable = e => { if (e.data.size) pieces.push(e.data) }
      recorder.onerror = e => reject(e.error)
      recorder.onstop = () => {
        window.captureData = new Blob(pieces, { type: mimeType })
        stream.getTracks().forEach(track => track.stop())
        resolve({ seconds: duration(), size: window.captureData.size })
      }
    })
    window.filmTime = duration
    window.finishTake = () => { recorder.stop(); return stopped }
    recorder.start(1000)
    return { mimeType, width: video.width, height: video.height }
  })
}

async function save(page, output, recipe, info) {
  const meta = await page.evaluate(() => window.finishTake())
  const file = join(output, recipe + (info.mimeType.startsWith('video/mp4') ? '.mp4' : '.webm'))
  const dest = await open(file, 'w')
  try {
    const chunk = 1024 * 1024
    for (let i = 0; i < meta.size; i += chunk) {
      const part = await page.evaluate(([start, count]) => new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(reader.error)
        reader.onload = () => resolve(reader.result.split(',')[1])
        reader.readAsDataURL(window.captureData.slice(start, start + count))
      }), [i, chunk])
      await dest.writeFile(Buffer.from(part, 'base64'))
    }
    assert.equal((await dest.stat()).size, meta.size)
  } finally {
    await dest.close()
    await page.evaluate(() => { delete window.captureData; delete window.finishTake })
  }
  console.log('file', file, (meta.size / 1e6).toFixed(1), 'MB', meta.seconds.toFixed(2), 's')
  return { file, ...meta, ...info }
}

await browse(label, async ({ page, state, click, press, screen, until, output, journal }) => {
  if (process.argv.includes('--recruit')) await click('easier')
  if (process.argv.includes('--master')) await click('harder')
  await click('settings')
  if (take === 'wide' || take === 'eyes' || take === 'footwork') {
    await page.selectOption('#pref-view', take === 'eyes' ? 'eyes' : 'wide')
  }
  await page.locator('#pref-sharpness').fill('73')
  await page.locator('#pref-hints').uncheck()
  await click('back')
  if (army) {
    await click('armies')
    await click(take)
  } else if (duelist || take === 'ambush') {
    await click('duel')
    await click(take === 'ambush' ? 'guard' : 'captain')
  } else await click(take === 'rush' ? 'rush' : 'battle')
  await until(() => window.windscar().time > .15 && window.windscar().lockedPointer && !!window.filmMix)
  await press('Tab')
  const info = await start(page)
  console.log(info)
  const log = journal.moves = []
  let step = -1, tag = '', swing = 0, last = -1, side = false
  let move = false, guard = false, rolled = false
  const advance = async on => {
    if (on !== move) await page.keyboard[on ? 'down' : 'up']('w')
    move = on
  }
  const block = async on => {
    if (on !== guard) await page.mouse[on ? 'down' : 'up']({ button: 'right' })
    guard = on
  }
  const strike = async key => {
    if (key === 'sweep' || key === 'cut') {
      if (key === 'sweep') await page.keyboard.down('Shift')
      await page.mouse.down()
      await page.mouse.up()
      if (key === 'sweep') await page.keyboard.up('Shift')
    } else await press(key)
  }
  const moves = take === 'eyes' ? ['r', 'e', 'q', 'sweep', 'r', 'cut'] :
    take === 'duel' ? ['sweep', 'r', 'e', 'cut', 'e', 'r'] : ['e', 'r', 'sweep', 'cut', 'r', 'q']
  while (true) {
    await until(old => window.windscar().time - old > .015 || window.windscar().screen !== 'playing', step)
    const s = await state()
    step = s.time
    const status = [s.screen, s.wave, s.player.action, s.player.attack, s.parries, s.kills].join(' ')
    if (status !== tag) {
      tag = status
      const at = +(await page.evaluate(() => window.filmTime())).toFixed(3)
      log.push({ at, status, events: s.events.slice(-2) })
      console.log(at, status)
    }
    if (s.screen !== 'playing' || s.time > 38) break
    if (take === 'ambush') {
      if (s.time > .82 && !s.player.cooldown) await press('z')
      continue
    }
    if (take === 'footwork' && !rolled) {
      if (!side) { await page.keyboard.down('d'); side = true }
      if (s.time > .84) { await press('Space'); rolled = true }
      continue
    }
    if (side) { await page.keyboard.up('d'); side = false }
    const enemy = s.enemies.find(a => a.hp > 0 && a.id === s.target)
    if (!enemy || s.waveTime < 0) {
      await block(false)
      await advance(false)
      if (s.waveTime >= 0 && s.enemies.some(a => a.hp > 0)) await press('Tab')
      continue
    }
    const gap = distance(s.player, enemy)
    const incoming = enemy.phase === 'windup' && gap < 2.65
    const counter = s.player.riposte > 0
    const wait = !s.parries && s.waveTime < 3.6 && (duelist || s.wave === 2 || take === 'rush')
    await block(!counter && ((incoming && enemy.phaseT > .81) || guard && enemy.phase === 'active'))
    if (guard || wait || s.player.stamina < 14) {
      await advance(false)
      continue
    }
    const dive = !duelist && !early && !s.player.cooldown && s.player.stamina >= 18 && gap <= 5.4 && !counter
    await advance(!dive && gap > 1.13)
    if (!['idle','guard'].includes(s.player.action) && !(s.player.phase === 'recover' && s.player.phaseT > .57)) continue
    if (step - last < .29) continue
    if (dive) await press('z')
    else if (enemy.action === 'guard' && gap < 1.46 && !counter) await press('f')
    else if (gap < 1.61) await strike(moves[swing++ % moves.length])
    else if (gap < 2.15 && !duelist) await press('q')
    else continue
    last = step
  }
  await advance(false)
  await block(false)
  const hero = await state()
  if (hero.screen === 'closing') await until(() => ['victory','defeat'].includes(window.windscar().screen))
  journal.live = await save(page, output, 'play', info)
  journal.events = (await state()).events
  if (!['victory','defeat'].includes((await state()).screen)) return
  await click('replay')
  await screen('replay')
  await press('h')
  const replay = await start(page)
  await until(() => window.windscar().replay.paused, undefined, 17000)
  journal.replay = await save(page, output, 'replay', replay)
}, options)
