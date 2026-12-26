import assert from 'node:assert/strict'
import { enterFight, faceNearest } from './aim.mjs'
import { browse } from './browse.mjs'

// The browser reads diagnostics, but all tactics are ordinary inputs.
const kind = process.argv[2] ?? 'guard'
const difficulty = process.argv[3] ?? 'veteran'
assert.ok(['guard', 'heavy', 'captain'].includes(kind))
assert.ok(['recruit','veteran','master'].includes(difficulty))
const idle = process.argv.includes('--idle')
const profile = process.argv.includes('--profile')
const frame = ['war', kind, difficulty, idle ? 'idle' : 'fight', profile ? 'profile' : 'images'].join('-')
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
await browse(frame, async ({ page, click, press, screen, shot, state, journal, until }) => {
  const capture = async name => { if (!profile) await shot(name) }
  if (difficulty !== 'veteran') await click(difficulty === 'master' ? 'harder' : 'easier')
  await click('armies')
  await enterFight(page, kind)
  await until(() => window.windscar().lockedPointer && window.windscar().time > .08)
  const initial = await state()
  assert.equal(initial.difficulty, difficulty)
  assert.equal(initial.mode, 'war')
  assert.equal(initial.enemies.length, 12)
  assert.equal(initial.allies.length, 11)
  const ledger = journal.ledger = []
  const started = performance.now()
  let previous = -1, last = -1, cycle = 0
  const held = new Set()
  const hold = async (key, on) => {
    if (held.has(key) === on) return
    if (on) held.add(key)
    else held.delete(key)
    if (key === 'guard') await page.mouse[on ? 'down' : 'up']({ button: 'right' })
    else await page.keyboard[on ? 'down' : 'up'](key)
  }
  let parry = false, clash = false, attrition = false, upper = 0
  const kills = new Set()
  const frames = []
  const close = async () => {
    for (const key of held) await hold(key, false)
  }
  while (performance.now() < started + 98000) {
    await until(t => {
      const s = window.windscar()
      return s.time - t > .021 || s.screen !== 'playing'
    }, previous)
    const s = await state()
    previous = s.time
    const p = s.player
    const events = s.events.filter(e => e.at > (ledger.at(-1)?.at ?? -1))
    ledger.push(...events)
    frames.push([s.time, s.frames, s.fps, s.stats.calls, s.stats.triangles])
    upper = Math.max(upper, s.stats.triangles)
    const foes = s.enemies.filter(e => e.hp > 0)
    assert.equal(s.kills, 12 - foes.length)
    for (const e of events) {
      if (e.type === 'death') {
        assert.ok(!kills.has(e.target))
        kills.add(e.target)
      }
      if (e.target !== undefined) {
        const enemy = id => s.enemies.some(a => a.id === id)
        assert.notEqual(enemy(e.source), enemy(e.target), 'friendly fire')
      }
    }
    if (s.screen !== 'playing') break
    if (s.time > 2 && !clash) { clash = true; await capture('line') }
    if (s.parries && !parry) { parry = true; await capture('parry') }
    if (s.kills >= 5 && !attrition) { attrition = true; await capture('break') }
    if (idle) continue
    assert.ok(Math.abs(s.pitch - initial.pitch) < .02, 'a horizontal turn changed the camera pitch')
    const foe = await faceNearest(page, s)
    if (!foe) continue
    const gap = distance(p, foe)
    const danger = foe.phase === 'windup' && gap < 2.7
    const parryTime = danger && foe.phaseT > .80 && !p.riposte
    await hold('guard', parryTime || held.has('guard') && foe.phase === 'active' && !p.riposte)
    const dive = !p.cooldown && !danger && gap <= 5.2 && gap > 2.4 && p.stamina > 21
    const wait = (danger && !p.riposte) || held.has('guard') || p.stamina < 15
    await hold('w', !wait && !dive && gap > 1.14)
    await hold('Shift', held.has('w') && gap > 3.5)
    if (wait || s.time - last < .26) continue
    if (!['idle', 'guard'].includes(p.action) && !(p.phase === 'recover' && p.phaseT > .50)) continue
    if (dive) await press('z')
    else if (gap < 1.5 && foe.action === 'guard' && !p.riposte) await press('f')
    else if (gap < 2.31 && (gap > 1.62 || p.riposte)) await press('q')
    else if (gap < 1.75) {
      const key = ['sweep', 'e', 'r', 'cut', 'e', 'cut'][cycle++ % 6]
      if (key === 'cut' || key === 'sweep') {
        await hold('Shift', key === 'sweep')
        await page.mouse.down()
        await page.mouse.up()
        await hold('Shift', false)
      } else await press(key)
    } else continue
    last = s.time
  }
  await close()
  const seconds = (performance.now() - started) / 1000
  await until(() => ['victory', 'defeat'].includes(window.windscar().screen))
  const result = await state()
  const planet = { guard: 'Arrakis', heavy: 'Giedi Prime', captain: 'Enfeil' }[kind]
  assert.equal(result.stats.location, planet)
  const summary = journal.summary = {
    kind, difficulty, result: result.screen, seconds: +result.time.toFixed(2), hp: result.player.hp,
    kills: result.kills, personal: result.personal, parries: result.parries,
    lost: result.allies.filter(a => !a.hp).length, peakTriangles: upper,
    framesPerSecond: +((frames.at(-1)[1] - initial.frames) / seconds).toFixed(1),
  }
  console.log(JSON.stringify(summary))
  assert.equal(result.screen === 'victory', result.player.hp > 0 && result.kills === 12)
  assert.equal((await page.textContent('#stat-own')), String(result.personal))
  assert.equal((await page.textContent('#stat-kills')), String(result.kills))
  assert.ok(result.personal <= result.kills)
  assert.equal(result.personal, ledger.filter(e => e.type === 'death' && e.source === 0).length)
  await shot('result', true)
  await click('replay')
  await until(() => window.windscar().replay?.time > .05)
  const clip = (await state()).replay
  assert.equal((await state()).stats.location, planet)
  if (result.screen === 'defeat') assert.equal(clip.victim, 0)
  else assert.ok(result.enemies.some(a => a.id === clip.victim))
  await until(() => {
    const r = window.windscar().replay
    return r.time >= r.impact
  }, undefined, 19000)
  await press('Space')
  await shot('contact')
  await press('Escape')
  await screen(result.screen)
  assert.equal((await state()).personal, result.personal)
  await press('r')
  await until(() => window.windscar().screen === 'playing' && window.windscar().time > .14)
  const retry = await state()
  assert.equal(retry.player.stamina, 300)
  assert.equal(retry.personal, 0)
  assert.equal(retry.enemies[0].kind, kind)
  assert.equal(retry.stats.location, planet)
  await press('p')
  await click('title')
  await screen('title')
}, { width: 1920, height: 1080 })
