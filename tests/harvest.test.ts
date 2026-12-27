import test from 'node:test'
import assert from 'node:assert/strict'
import { BACK, BAY, BASIN, FEEDS, GATE, HEART, PYLONS, SAFE, cameraClearance } from '../src/combat/basin.ts'
import { heading } from '../src/combat/geometry.ts'
import { BODY_RADIUS } from '../src/combat/moves.ts'
import { createMatch } from '../src/combat/index.ts'
import { InputBuffer } from '../src/play/input.ts'
import { STEP, hostile, type Match, type Input, type Pylon } from '../src/shared.ts'

const idle = new InputBuffer().consume(0)

test('the harvester raid starts well beyond the pass and a miss reloads without breaking the shield', () => {
  const m = createMatch('harvest', 'veteran')
  assert.equal(m.harvest?.phase, 'ride')
  assert.ok(m.player.z >= 40)
  m.step(STEP, { ...idle, cut: true, yaw: 1 })
  assert.ok(m.harvest.rocket)
  for (let i = 0; i < 240; i++) m.step(STEP, idle)
  assert.equal(m.harvest.disabled, null)
  assert.equal(m.harvest.rocket, null)
  assert.equal(m.harvest.reload, 0)
  assert.equal(m.actors.filter(hostile).length, 0)
})

function fire(m: Match, target: Pylon) {
  const { x, y, z } = PYLONS[target], p = m.player
  const yaw = heading(x - p.x, z - p.z)
  const pitch = Math.atan2(y - 4.5, Math.hypot(x - p.x, z - p.z))
  m.step(STEP, { ...idle, cut: true, yaw, sight: { x: p.x, z: p.z, y: 4.5, pitch, yaw } })
  assert.equal(m.harvest?.rocket?.hit, target)
  assert.equal(m.harvest.disabled, null)
  for (let i = 0; i < 800 && m.harvest.phase === 'ride'; i++) m.step(STEP, idle)
  assert.equal(m.harvest.disabled, target)
  assert.equal(m.harvest.phase, 'breach')
  assert.ok(Math.abs(p.z - 8) < .01)
}

test('aim locks the route on impact, never on fire or a miss, and only the chosen defense goes offline', () => {
  for (const side of ['guns', 'barracks'] as const) {
    const m = createMatch('harvest', 'veteran')
    fire(m, side)
    assert.equal(m.actors.filter(hostile).length, side === 'guns' ? 5 : 3)
    for (let i = 0; i < 360; i++) m.step(STEP, idle)
    assert.equal(!!m.harvest?.strike, side === 'barracks')
    assert.equal(m.harvest?.disabled, side)
  }
})

test('bay walls and backstop stop dives and the camera while the doorway stays open', () => {
  const m = createMatch('harvest','recruit')
  fire(m, 'guns')
  const p = m.player
  for (const a of m.actors.slice(1)) a.hp = 0
  for (const side of [-1,1]) {
    Object.assign(p, { x: side * (BAY + 1), z: GATE + 2, sandCooldown: 0 })
    for (let i = 0; i < 245; i++) m.step(STEP, { ...idle, forward: 1, burrow: i === 69, holdBurrow: true })
    assert.ok(p.z >= GATE + BODY_RADIUS - 1e-5)
    assert.ok(cameraClearance(p.x, p.z, 0, -2) < 1)
  }
  assert.equal(cameraClearance(0, GATE + 1, 0, -2), 1)
  Object.assign(p, { x: 3, z: GATE + 1 })
  for (let i = 0; i < 730; i++) {
    for (const a of m.actors.slice(1)) a.hp = 0
    m.step(STEP, { ...idle, forward: 1, sprint: true })
    assert.ok(p.z >= BACK + BODY_RADIUS - 1e-5)
  }
  assert.ok(p.z < -31)
  assert.ok(Math.hypot(p.x, p.z) < BASIN)
})

function run(m: Match, exit: boolean) {
  let charges = 0, finals = 0
  for (let i = 0; i < 48 * 120 && m.status === 'playing'; ++i) {
    const h = m.harvest!, p = m.player
    let input: Input = { ...idle, forward: 1, sprint: true }
    if (h.phase === 'breach') {
      input.yaw = heading(-p.x, GATE - 3 - p.z)
      if (p.z < 3 && p.z > 0 && !p.sandCooldown) input.burrow = true
      if (p.sandCooldown > 6.68) input.holdBurrow = true
    } else if (h.phase === 'engine') {
      const target = h.openedBy ? HEART : FEEDS.find((_, i) => !h.feeds.includes(i))!
      input.yaw = heading(target.x - p.x, target.z - p.z)
      const near = Math.hypot(target.x - p.x, target.z - p.z) < target.radius + 1.1
      if (near) { input.forward = 0; input.cut = true }
      else if (p.z < -18 && p.z > -22 && !p.sandCooldown) input.burrow = true
      if (p.sandCooldown > 6.84) input.holdBurrow = true
    } else if (h.phase === 'escape') {
      input = exit ? { ...input, yaw: Math.PI, burrow: !p.sandCooldown, holdBurrow: true } : idle
    }
    m.step(STEP, input)
    charges += m.events.filter(e => e.type === 'sabotage').length
    finals += m.events.filter(e => e.type === 'victory' || e.type === 'defeat').length
  }
  assert.equal(charges, 1, JSON.stringify([m.harvest?.phase, m.player.x, m.player.z, m.player.hp]))
  assert.equal(finals, 1)
}

for (const side of ['guns', 'barracks'] as const) {
  test('a player can breach, cut the engine and escape via ' + side + ' using regular inputs alone', () => {
    const m = createMatch('harvest', 'recruit')
    fire(m, side)
    run(m, true)
    assert.equal(m.status, 'victory')
    assert.ok(m.player.z >= SAFE)
    assert.ok(m.actors.some(a => hostile(a) && a.hp > 0))
    const finish = [m.time, m.harvest?.remaining, m.kills]
    m.step(.23, { ...idle, cut: true })
    assert.deepEqual([m.time, m.harvest?.remaining, m.kills], finish)
    assert.equal(m.events.length, 0)
  })
}

test('remaining inside the engine room after the alarm loses and a fresh launch restores both pylons', () => {
  const m = createMatch('harvest', 'recruit')
  fire(m, 'barracks')
  run(m, false)
  assert.equal(m.status, 'defeat')
  const next = createMatch('harvest', 'recruit')
  assert.equal(next.harvest?.disabled, null)
  assert.equal(next.harvest?.phase, 'ride')
})

test('the live captain protects the core until both feeds are cut, then any blade can arm it once', () => {
  const m = createMatch('harvest', 'recruit')
  fire(m, 'guns')
  const p = m.player
  for (const a of m.actors.slice(1)) a.hp = 0
  Object.assign(p, { x: 0, z: GATE - 1 })
  m.step(STEP, idle)
  assert.equal(m.harvest?.phase, 'engine')
  const boss = m.actors.find(a => a.kind === 'captain')!
  function swing(x: number, z: number, yaw: number, kick = false) {
    Object.assign(p, { x, z, yaw })
    for (let i = 0; i < 130; i++) {
      Object.assign(boss, { x: 0, z: -17 })
      m.step(STEP, { ...idle, yaw, cut: i === 0 && !kick, kick: i === 0 && kick })
    }
  }
  swing(0, -28.1, 0)
  assert.equal(m.harvest.phase, 'engine', 'a rush straight to the core must not skip the encounter')
  swing(-5.4, -24.5, Math.PI / 2, true)
  assert.deepEqual(m.harvest.feeds, [])
  swing(-5.4, -24.5, Math.PI / 2)
  swing(-5.4, -24.5, Math.PI / 2)
  assert.equal(m.harvest.feeds.length, 1, 'a single feed may only be cut once')
  assert.equal(m.harvest.openedBy, null)
  swing(5.4, -24.5, -Math.PI / 2)
  assert.equal(m.harvest.openedBy, 'feeds')
  swing(0, -28.1, 0)
  assert.equal(m.harvest.phase, 'escape')
})

test('defeating the captain exposes the core even with both feeds intact', () => {
  const m = createMatch('harvest','recruit')
  fire(m, 'barracks')
  Object.assign(m.player, { x: 0, z: GATE - 1 })
  m.step(STEP, idle)
  m.actors.find(a => a.kind === 'captain')!.hp = 0
  m.step(STEP, idle)
  assert.equal(m.harvest?.openedBy, 'captain')
  assert.deepEqual(m.harvest.feeds, [])
})

test('the camera retracts toward a diagonal fighter at the core and releases when they turn away', () => {
  const x = 1.1, z = HEART.z + 1.1
  const retract = cameraClearance(x, z, -1.5, -1.5)
  assert.ok(retract > 0 && retract < .25, 'keep the camera outside the cylindrical engine housing')
  assert.equal(cameraClearance(x, z, 1.5, 1.5), 1)
})

test('the launch cannot be bypassed by riding past the emitter range, and waiting out a miss permits another shot', () => {
  const m = createMatch('harvest', 'veteran')
  for (let i = 0; i < 1020; ++i) m.step(STEP, { ...idle, forward: 1, cut: i === 320 })
  assert.equal(m.harvest?.phase, 'ride')
  assert.equal(m.player.z, 8)
  assert.equal(m.harvest.disabled, null)
  fire(m, 'guns')
  assert.equal(m.harvest.phase, 'breach')
})

test('the same two riders steer into the breach and stay on the team after dismounting', () => {
  const m = createMatch('harvest', 'veteran')
  const [left, right] = m.actors.slice(1)
  assert.equal(left.kind, 'rider')
  assert.equal(right.kind, 'rider')
  for (let i = 0; i < 144; i++) m.step(STEP, { ...idle, right: 1, forward: -1 })
  assert.ok(m.player.x > 6)
  assert.ok(left.x < m.player.x && right.x > m.player.x)
  fire(m, 'barracks')
  assert.equal(m.actors[1], left)
  assert.equal(m.actors[2], right)
  assert.equal(m.actors.filter(a => a.kind === 'rider').length, 3)
})

test('the fuse takes precedence over a last-tick escape, and defeat stays terminal', () => {
  const m = createMatch('harvest', 'recruit')
  fire(m, 'barracks')
  const h = m.harvest!
  h.phase = 'escape'
  h.openedBy = 'captain'
  h.remaining = STEP / 2
  m.player.z = SAFE
  m.step(STEP, idle)
  assert.equal(h.remaining, 0)
  assert.equal(m.player.hp, 0)
  assert.equal(m.status, 'defeat')
  assert.deepEqual(m.events.map(e => e.type), ['defeat'])
  m.step(STEP, idle)
  assert.equal(m.status, 'defeat')
  assert.equal(m.events.length, 0)
})

test('a shell targets a position, with time for a player to leave the blast', () => {
  for (const sprint of [false, true]) {
    const m = createMatch('harvest', 'veteran')
    fire(m, 'barracks')
    for (const a of m.actors.slice(1)) a.hp = 0
    for (let i = 0; i < 330 && !m.harvest?.strike; i++) m.step(STEP, idle)
    assert.ok(m.harvest?.strike)
    const hp = m.player.hp
    const x = m.harvest.strike.x
    let impacted = false
    for (let i = 0; i < 250; i++) {
      m.step(STEP, { ...idle, sprint, right: Number(sprint) })
      const shell = m.events.find(e => e.type === 'shell')
      if (shell) { assert.equal(shell.x, x); impacted = true }
    }
    assert.ok(impacted)
    assert.equal(m.player.hp === hp, sprint)
  }
})
