import { createMatch } from '../../src/combat/index.ts'
import type { CombatEvent } from '../../src/shared.ts'
import { createSound } from '../../src/sound/index.ts'

// Tap the actual speaker feed in the test page only. Neither analyser connects to speakers.
const connect = AudioNode.prototype.connect
let ctx: BaseAudioContext
let ears: AnalyserNode[]
const counts = { outputs: 0, loops: 0, live: 0, highest: 0 }
AudioNode.prototype.connect = function (...args: unknown[]) {
  if (args[0] === this.context.destination) {
    counts.outputs++
    ctx = this.context
    const split = ctx.createChannelSplitter(2)
    ears = [ctx.createAnalyser(), ctx.createAnalyser()]
    ears.forEach((ear, i) => {
      ear.fftSize = 4096
      split.connect(ear, i)
    })
    Reflect.apply(connect, this, [split])
  }
  return Reflect.apply(connect, this, args)
}
const start = AudioBufferSourceNode.prototype.start
AudioBufferSourceNode.prototype.start = function (...args) {
  if (this.loop) counts.loops++
  counts.highest = Math.max(counts.highest, ++counts.live)
  this.addEventListener('ended', () => { counts.live-- })
  start.apply(this, args)
}

const sound = createSound()
const match = createMatch('duel', 'veteran')
const enemy = match.actors[1]
enemy.x = match.player.x + 1.6
enemy.z = match.player.z
const samples = new Float32Array(4096)

function fire(type: CombatEvent['type'], attack: CombatEvent['attack'] = 'cut') {
  sound.event({ type, attack, source: enemy.id, target: match.player.id,
    x: enemy.x, z: enemy.z, yaw: enemy.yaw }, match)
}

async function measure(duration: number, drain = 0) {
  const from = ctx.currentTime + drain
  const energy = [0, 0]
  let peak = 0
  let n = 0
  do {
    await new Promise(requestAnimationFrame)
    if (ctx.currentTime < from) continue
    for (let i = 0; i < ears.length; i++) {
      ears[i].getFloatTimeDomainData(samples)
      for (const x of samples) {
        peak = Math.max(peak, Math.abs(x))
        energy[i] += x * x
      }
    }
    n += samples.length
  } while (!n || ctx.currentTime < from + duration)
  return { left: Math.sqrt(energy[0] / n), right: Math.sqrt(energy[1] / n), peak }
}

async function run() {
  const menu = await measure(0.1)
  sound.setActive(true)
  const wind = await measure(0.22, 0.15)
  sound.update(1 / 60, match, 0)
  fire('windup')
  const right = await measure(0.41)
  sound.update(1 / 60, match, Math.PI)
  fire('windup')
  const left = await measure(0.41)
  fire('parry')
  const parry = await measure(0.125)
  sound.setVolume(0)
  const mute = await measure(0.1, 0.15)
  sound.setVolume(1)
  const unmute = await measure(0.18)
  const bursts = []
  for (let i = 0; i < 9; ++i) {
    for (const type of ['roll', 'windup', 'swing', 'hit', 'parry', 'block', 'death',
      'break', 'wave', 'burrow', 'emerge', 'exhausted', 'victory', 'defeat'] as const) fire(type, 'heavy')
    bursts.push(await measure(0.039))
  }
  sound.setActive(false)
  fire('parry')
  const paused = await measure(0.13, 0.15)
  const afterPause = counts.live
  sound.reset()
  sound.unlock()
  sound.setActive(true)
  const restart = await measure(0.22)
  sound.dispose()
  sound.dispose()
  sound.unlock()
  return { menu, wind, right, left, parry, mute, unmute, paused, restart, counts, afterPause,
    burstPeak: Math.max(...bursts.map(x => x.peak)), state: ctx.state }
}

sound.setVolume(1)
sound.setActive(false)
document.querySelector('button')!.onclick = () => sound.unlock()
const probe = { run, counts }
declare global {
  interface Window { audioProbe: typeof probe }
}
window.audioProbe = probe
