import assert from 'node:assert/strict'
import test from 'node:test'
import { FRONT, GATE, HALL, mounted, PAD, REAR, spawns, THRONE, TOWER, WIDTH, type Spawn } from '../src/command.ts'
import { aimed, CitadelMatch } from '../src/combat/citadel.ts'
import { heading } from '../src/combat/geometry.ts'
import { BODY_RADIUS } from '../src/combat/moves.ts'
import { InputBuffer } from '../src/play/input.ts'
import { STEP, type Difficulty, type Input } from '../src/shared.ts'

const idle = new InputBuffer().consume(0)

function match(spawn: Spawn = 'west', difficulty: Difficulty = 'veteran') {
  let seed = 0
  return new CitadelMatch(difficulty, () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }, spawn)
}

function run(m: CitadelMatch, seconds: number, input: Partial<Input> = {}) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) m.step(STEP, { ...idle, ...input })
}

function sight(m: CitadelMatch) {
  const p = m.player, target = m.citadel.weak
  assert.ok(target)
  const y = mounted(m.citadel, 0) ? 4.6 : 1.6
  const dx = target.x - p.x, dz = target.z - p.z
  const pitch = Math.atan2(target.y - y, Math.hypot(dx, dz))
  return { x: p.x, z: p.z, y, yaw: heading(dx, dz), pitch }
}

test('three approaches put 50 riders in ten persistent squads opposite 30 + 20 guards and one unarmed ruler', () => {
  for (const spawn of spawns) {
    const m = match(spawn), c = m.citadel
    assert.equal(m.actors.length, 101)
    assert.equal(c.mounts.length, 10)
    assert.equal(c.mounts[0].landedAt, spawn === 'ridge' ? 0 : -1)
    assert.equal(m.actors[100].rank, undefined)
    assert.ok(m.actors.slice(50,80).every(f => f.kind === 'guard' && f.z > FRONT))
    assert.ok(m.actors.slice(80,100).every(f => f.kind === 'guard' && f.drill === 1 && f.z < -28))
    for (const f of m.actors.slice(0, 50)) {
      assert.equal(f.kind, 'rider')
      const mount = c.mounts[Math.floor(f.id / 5)]
      const x = f.x - mount.x, z = f.z - mount.z
      const right = x * Math.cos(f.yaw) - z * Math.sin(f.yaw)
      const ahead = -x * Math.sin(f.yaw) - z * Math.cos(f.yaw)
      assert.equal(mount.yaw, f.yaw)
      assert.ok(Math.abs(right) <= .95 && ahead >= -2 && ahead <= 4)
      if (f.id % 5 === 0) assert.equal(Math.hypot(x, z), 0)
    }
    const start = m.actors.slice()
    m.step(STEP, { ...idle, evade: spawn !== 'ridge' })
    run(m, 9)
    assert.ok(c.mounts.filter(w => w.landedAt >= 0).length >= 4)
    assert.ok(c.mounts.some(w => w.landedAt < 0))
    assert.ok(start.every((f, i) => f === m.actors[i]))
    assert.ok(m.actors.slice(5,50).some(f => f.z < 9 && !mounted(c,f.id)),
      'the first dismounted squad must reach the front rank')
  }
})

test('player mount accelerates, backs up and turns a full circle without moving the camera to steer', () => {
  const m = match('east'), w = m.citadel.mounts[0]
  const yaw = w.yaw
  run(m, .8, { forward: 1 })
  assert.ok(w.speed > 20)
  run(m, 1.6, { forward: -1 })
  assert.ok(w.speed < 0)
  run(m, 4.2, { right: -1 })
  assert.ok(w.yaw - yaw > Math.PI * 2)
  assert.equal(m.player.yaw, w.yaw)
  assert.equal(w.landedAt, -1)
})

test('a miss ripples, the temporary target moves, and the camera ray breaks the tower only on impact', () => {
  const m = match(), c = m.citadel
  const start = c.weak!
  const miss = sight(m)
  miss.yaw += Math.PI
  assert.equal(aimed(miss, start), false)
  m.step(STEP, { ...idle, cut: true, sight: miss })
  assert.equal(c.rockets[0].hit, false)
  run(m, 1.3)
  assert.ok(c.impact && c.called)
  assert.equal(c.phase, 'tower')
  run(m, 1.6)
  assert.equal(c.weak, null)
  run(m, 1.2)
  assert.notDeepEqual(c.weak, start)
  assert.equal(c.shield,2) // two independent riders connected despite the miss
  c.shield=1 // exercise the last plate on the newly exposed face
  const aim = sight(m)
  const weak = m.citadel.weak!
  assert.ok(Math.hypot(weak.x - TOWER.x, weak.y - TOWER.y, weak.z - TOWER.z) <= 5)
  assert.ok(aimed(aim, weak))
  m.step(STEP, { ...idle, sweep: true, sight: aim })
  assert.equal(c.rockets[0].hit, true)
  assert.equal(c.brokenAt, -1)
  run(m, 1.4)
  assert.equal(c.phase, 'breach')
  assert.equal(c.burst, null)
  assert.equal(c.rockets.length,0)
})

test('the shield and walls stop a foot assault, while calls and knife attacks work on foot', () => {
  const m = match('ridge'), p = m.player
  Object.assign(p, { x: 0, z: FRONT + 1 })
  run(m, .5, { forward: 1, sprint: true, holdBurrow: true, burrow: true })
  assert.ok(p.z >= FRONT + BODY_RADIUS)
  run(m, .8)
  m.step(STEP, { ...idle, cut: true, sight: sight(m) })
  assert.equal(p.attack, 'cut')
  assert.ok(m.citadel.rockets.every(r=>!r.called))
  run(m,4.1-m.time)
  m.citadel.shield=1
  m.step(STEP, { ...idle, signal: true, sight: sight(m) })
  assert.ok(m.citadel.rockets[0].source>0)
  run(m, 1.4)
  assert.ok(m.citadel.brokenAt > 0)
  for (const [x,z,yaw] of [[GATE+2,FRONT+1,0], [WIDTH+1,-33,Math.PI/2],
    [0,REAR-1,Math.PI], [HALL-1,-50,-Math.PI/2]]) {
    Object.assign(p, { x, z, yaw })
    run(m, .39, { yaw, forward: 1, sprint: true })
    assert.ok(Math.hypot(p.x-x,p.z-z) <= 1, JSON.stringify([x,z,p.x,p.z]))
    if (z < REAR) assert.equal(m.citadel.phase, 'breach', 'travelling behind the palace is not entering the hall')
  }
})

test('tower warning precedes a damaging sweep, dodging works, and defeat fires only once', () => {
  for (const dodge of [true, false]) {
    const m = match('ridge'), c = m.citadel
    run(m, 2.25)
    assert.ok(c.burst && c.burst.fires > m.time)
    assert.equal(m.player.hp, m.player.maxHp)
    // The riders can now destroy the tower before another sweep lands.
    // A wounded player on the stripe must still fall exactly once.
    if (dodge) {
      run(m, 2, { forward:1, sprint:true })
      assert.equal(m.player.hp,m.player.maxHp)
      continue
    }
    m.player.hp=1
    c.woundedAt=m.time
    let defeats = 0, shells = 0
    for (let i = 0; i < 5 / STEP; i++) {
      m.step(STEP, idle)
      defeats += m.events.filter(e => e.type === 'defeat').length
      shells += m.events.filter(e => e.type==='shell' && e.target===0).length
    }
    assert.equal(shells,1)
    assert.equal(defeats, 1)
    assert.equal(c.resolution, 'fallen')
    assert.equal(m.status, 'defeat')
  }
})

test('rally and flank change routes, and failure of the chosen five leaves the shield intact', () => {
  const a = match('ridge'), b = match('ridge')
  a.step(STEP, { ...idle, order: 'flank' })
  b.step(STEP, { ...idle, order: 'rally' })
  run(a, 4)
  run(b, 4)
  assert.ok(Math.abs(a.actors[1].x - b.actors[1].x) > 1)
  a.step(STEP, { ...idle, order: 'burner' })
  const squad = a.citadel.burner!
  assert.equal(squad.ids.length, 5)
  for (const id of squad.ids) a.actors[id].die()
  run(a, 1)
  assert.equal(squad.state, 'failed')
  assert.equal(a.citadel.brokenAt, -1)
  a.step(STEP, { ...idle, order: 'burner' })
  assert.ok(a.citadel.burner!.ids.every(id => !squad.ids.includes(id)))
})

test('a stone burner weakens sweeps without taking a plate alongside the mounted salvos', () => {
  const m = match(), c = m.citadel
  m.step(STEP, { ...idle, order: 'burner' })
  let arming=false, planted=0, strikes=0
  for (let i=0; i<17/STEP && c.brokenAt<0; i++) {
    m.step(STEP,{...idle,sprint:true})
    if (c.burner?.state==='arming') {
      arming=true
      assert.ok(c.burner.ids.some(id=>Math.hypot(m.actors[id].x-PAD.x,m.actors[id].z-PAD.z)<3))
    }
    for (const e of m.events) {
      if (e.type==='sabotage') planted++
      if (e.type==='plate'||e.type==='rupture') {
        assert.equal(c.guns[e.source]?.kind,'machine')
        strikes++
      }
    }
    assert.equal(c.shield,c.plates-strikes)
  }
  assert.ok(arming)
  assert.equal(planted,1)
  assert.equal(c.burner?.state,'fired')
  assert.equal(c.phase,'breach')
})

test('allies cannot finish the ruler or force the player through him', () => {
  const m = match('ridge')
  Object.assign(m.citadel,{brokenAt:1,phase:'hall',shield:0})
  assert.equal(m.actors[100].hp, 1)
  Object.assign(m.player, { x: THRONE.x, z: THRONE.z + 2, yaw: 0 })
  // The rear guard can now push the player to either side of the throne.
  // Separation must hold at every tick, regardless of the approach angle.
  for (let i=0; i<58; i++) {
    m.step(STEP,{...idle, forward:1, sprint:true})
    const gap = Math.hypot(m.player.x-THRONE.x,m.player.z-THRONE.z)
    assert.ok(gap >= 2*BODY_RADIUS - 1e-8,'the player cannot sprint through the ruler')
  }
  const ally = m.actors.slice(1,50).find(f => f.hp)!
  Object.assign(ally, { x: THRONE.x, z: THRONE.z + 1, yaw: 0 })
  ally.strike('cut')
  run(m, .5)
  assert.equal(m.actors[100].hp, 1)
})

for (const finish of ['captured', 'killed'] as const) {
  test('an undefended throne accepts one final action — ruler ' + finish, () => {
    const m = match('ridge', 'recruit')
    for (const f of m.actors.slice(50,100)) f.die()
    Object.assign(m.citadel,{brokenAt:1,phase:'hall',shield:0})
    Object.assign(m.player,{x:0,z:THRONE.z+6})
    const c = m.citadel, p = m.player
    let victories = 0
    for (let i = 0; i < 40 / STEP && m.status === 'playing'; i++) {
      const distance = Math.hypot(p.x, p.z - THRONE.z)
      const near = distance <= (finish === 'captured' ? 2 : 1.42)
      const input: Input = { ...idle, forward: Number(!near), sprint: !near,
        yaw: heading(-p.x, (p.z <= FRONT ? THRONE.z : FRONT - 5) - p.z) }
      if (near) {
        input.kick = finish === 'captured'
        input.cut = finish === 'killed'
      }
      m.step(STEP, input)
      victories += m.events.filter(e => e.type === 'victory').length
    }
    assert.equal(victories, 1, JSON.stringify([m.time, p.x, p.z, c.phase, p.hp]))
    assert.equal(c.resolution, finish)
    assert.equal(m.actors[100].hp, finish === 'captured' ? 1 : 0)
    assert.equal(m.status, 'victory')
    const result = [m.kills, p.hp, m.time, c.resolution]
    m.step(.25, { ...idle, kick: true, cut: true })
    assert.deepEqual([m.kills, p.hp, m.time, c.resolution], result)
    assert.deepEqual(m.events, [])
  })
}
