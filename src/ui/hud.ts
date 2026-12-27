import { Vector3 } from 'three'
import { guardDetail, weapons, VENT_BONUS, FRONT, REARM, THRONE, type Citadel } from '../command.ts'
import { battlefield, warning } from './command-hud.ts'
import { destinations } from '../campaign.ts'
import type { CameraRig } from '../play/camera.ts'
import type { Preferences } from '../play/preferences.ts'
import type { Actor, CombatEvent, Match, Mode, Raid, Harvest } from '../shared.ts'
import { companion, hostile, SAND_COOLDOWN, SAND_TRAVEL_TIME, trialPhase } from '../shared.ts'
import { FEEDS, GATE, HEART, intercept, PYLONS, RELOAD, RIDE_END, RUNOUT, SAFE, systems } from '../combat/basin.ts'
import { MOVES } from '../combat/moves.ts'
import { clamp, signedAngle, heading } from '../combat/geometry.ts'
import { Assists } from './assists.ts'
import { armies, node, titles, type Duelist } from './menu.ts'

type Point = { x: number; y: number }
const aimPoint = new Vector3()

function text(el: HTMLElement, value: string) {
  if (el.textContent !== value) el.textContent = value
}
function meter(el: HTMLElement, amount: number) {
  const scale = 'scaleX(' + clamp(amount).toFixed(3) + ')'
  if (el.style.transform !== scale) el.style.transform = scale
}

function objective(match: Match, mode: Mode) {
  if (match.harvest) {
    switch (match.harvest.phase) {
      case 'ride': return match.harvest.disabled ? 'Shield down' : 'Break the shield'
      case 'breach': return 'Enter the harvester'
      case 'engine': return match.harvest.openedBy ? 'Slash the reactor' : 'Expose the reactor'
      case 'escape': return 'Escape   ·   ' + match.harvest.remaining.toFixed(1) + ' s'
    }
  }
  if (match.raid) {
    switch (match.raid.phase) {
      case 'ambush': return 'Ambush the convoy'
      case 'choice': return 'Choose one target'
      case 'reinforcements': return match.raid.choice === 'riders' ? 'Fight beside the riders' : 'Finish the patrol'
      case 'captain': return 'Defeat the captain'
    }
  }
  if (match.waveTime < 0) return 'Reinforcements approaching'
  if (match.objective?.eliminationOnly) return 'Defeat the remaining defenders'
  if (match.objective) return match.objective.zone.name
  if (match.lesson) return ['Parry the overhead', 'Parry and riposte', 'Draw the high guard'][match.lesson.stage - 1]
  if (mode === 'trial') return 'Blade captain  ·  ' + match.actors[1].hp + ' / ' + match.actors[1].maxHp
  if (mode === 'duel') return 'Defeat the ' + titles[match.actors[1].kind as keyof typeof titles].toLowerCase()
  const left = match.actors.reduce((n, a) => n + Number(hostile(a) && a.hp > 0), 0)
  if (mode === 'war') {
    const riders = match.actors.reduce((n, a) => n + Number(!hostile(a) && a.hp > 0), 0)
    return riders + (riders === 1 ? ' rider' : ' riders') + '  ·  ' + left + (left === 1 ? ' defender' : ' defenders')
  }
  if (mode === 'rush') return left === 1 ? 'One defender left' : left + ' defenders left'
  if (match.wave === 1) return 'Ambush the sentry'
  if (mode === 'battle' && match.wave === match.waves) return 'Defeat the captain'
  return left === 1 ? 'One enemy remains' : left + ' enemies remain'
}

function stageName(match: Match, mode: Mode) {
  if (match.harvest) return 'Harvester Run  ·  ' + match.wave + ' / 4'
  if (match.raid) return 'The Ambush  ·  ' + match.wave + ' / 4'
  if (mode === 'trial') return 'Last Blade  ·  Legend'
  if (match.lesson) return 'Blade drills  ·  ' + match.lesson.stage + ' / 3'
  if (match.objective) {
    const { army, phase, remaining } = match.objective
    const t = Math.ceil(remaining)
    const left = match.actors.reduce((n, a) => n + Number(hostile(a) && a.hp > 0), 0)
    const stage = match.objective.eliminationOnly ? '' : phase + ' / 2  ·  '
    const clock = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0')
    return destinations[army].world + '  ·  ' + stage + clock + '  ·  ' + left + (left === 1 ? ' defender' : ' defenders')
  }
  if (mode === 'war' || mode === 'duel') {
    const enemy = match.actors.find(hostile)
    const army = enemy?.kind as Duelist | undefined
    const action = mode === 'duel' ? 'Practice duel' : army ? armies[army] : 'Army clash'
    return army ? destinations[army].world + '  ·  ' + action : action
  }
  if (mode === 'rush') {
    const riders = match.actors.reduce((n, a) => n + Number(companion(a) && a.hp > 0), 0)
    return 'Breakthrough  ·  ' + ['Alone', '1 ally', '2 allies'][riders]
  }
  return (mode === 'gauntlet' ? 'Gauntlet' : 'Wave') + '   ' + match.wave + ' / ' + match.waves
}

export class Hud {
  private canvas = node<HTMLCanvasElement>('indicators')
  private ctx = this.canvas.getContext('2d')!
  private health = node('health')
  private stamina = node('stamina')
  private hurt = node('hurt')
  private hp = node('hp')
  private abilityKey = node('ability-key')
  private abilityName = node('ability-name')
  private terrain = 'Sand'
  private ready = node('ready')
  private ability = node('ability')
  private charge = document.querySelector<SVGCircleElement>('#cool')!
  private mission = node('mission')
  private orders = node('orders')
  private rally = node('rally')
  private flank = node('flank')
  private weapons = node('weapons')
  private primary = node('primary')
  private primaryLabel = node('primary-label')
  private machine = node('machine')
  private flame = node('flame')
  private burner = node('burner')
  private squad = node('squad')
  private task = node('task')
  private progress = node('task-progress')
  private cue = node('task-cue')
  private assists = new Assists()
  private stage = node('stage')
  private feedback = node('feedback')
  private hint = node('hint')
  private hintKey = ''
  private width = 0
  private height = 0
  private unit = 1
  private impactAngle = 0
  private hit = 0
  private hitPos = new Vector3()
  private lastKill = false
  private incoming = 0
  private messageTime = 0
  private engaged = false
  private usedSand = false
  private mode: Mode = 'battle'
  hidden = false
  parries = 0
  personal = 0

  constructor(private prefs: Preferences) {}

  reset(mode: Mode, army?: Duelist) {
    this.mode = mode
    this.assists.clear()
    node('objective').classList.toggle('trial', mode === 'trial')
    this.task.hidden = mode !== 'training' && mode !== 'objective' && mode !== 'trial' && mode !== 'raid' && mode !== 'harvest' && mode !== 'citadel'
    this.orders.hidden = mode !== 'citadel'
    this.weapons.hidden = mode !== 'citadel'
    this.terrain = army === 'heavy' ? 'Ash' : 'Sand'
    this.hidden = this.engaged = this.usedSand = false
    this.messageTime = this.parries = this.personal = this.incoming = this.hit = 0
    this.hintKey = ''
    this.feedback.textContent = this.hint.textContent = ''
    this.ctx.clearRect(0, 0, this.width, this.height)
  }

  resize(w: number, h: number) {
    this.width = w
    this.height = h
    this.unit = clamp(h / 880, 0.78, 1.8)
    const ratio = Math.min(window.devicePixelRatio, 1.45)
    this.canvas.width = Math.round(w * ratio)
    this.canvas.height = Math.round(h * ratio)
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  }

  private message(label: string, time = 0.65) {
    this.messageTime = time
    text(this.feedback, label)
  }

  onEvent(e: CombatEvent, match: Match) {
    const own = e.source === match.player.id
    const toPlayer = e.target === match.player.id
    if (e.type === 'vent') this.message(match.citadel?.launcher ? 'Vent exposed' : 'Vent exposed  ·  R for launcher',1.35)
    if (e.type === 'plate') this.message('Shield hit  ·  '+match.citadel?.shield+' remaining',1.2)
    if (e.type === 'miss') this.message('Miss  ·  Reloading', .8)
    if (e.type === 'rupture') this.message(match.citadel ? 'Sentry destroyed' : match.harvest?.disabled === 'guns' ? 'Artillery offline' : 'Barracks sealed', 1)
    if (e.type === 'feed') this.message(match.harvest?.openedBy ? 'Core exposed' : 'Power feed severed', .8)
    if (e.type === 'sabotage') this.message(match.citadel ? 'Burner planted  ·  Sweep power reduced' : 'Reactor critical', 1)
    if (e.type === 'shell' && toPlayer) {
      this.incoming = .42
      this.impactAngle = e.yaw + Math.PI
      if (match.citadel) this.message('Sentry hit')
    }
    if ((e.type==='machine' || e.type==='flame') && e.target!==undefined) {
      if (toPlayer) {
        this.impactAngle=e.yaw+Math.PI
        this.incoming=.28
      }
      if (own && e.damage) {
        this.hit=.12
        this.hitPos.set(e.x,e.y ?? 1.2,e.z)
        this.lastKill=false
      } else if (own && !e.damage) this.message('Shielded  ·  Use flame or blade',.65)
    }
    if (match.citadel || match.harvest || match.raid || this.mode === 'war' || this.mode === 'objective' || this.mode === 'rush') {
      const assist = this.assists.record(e, match)
      if (assist) this.message(assist, 1.1)
    }
    if (!own && !toPlayer) return
    if (e.type === 'burrow' && own) this.usedSand = true
    if (e.type === 'swing' && own) this.engaged = true
    if (e.type === 'exhausted' && own) this.message('Exhausted')
    if (e.type === 'parry' && toPlayer) {
      this.parries++
      this.message(e.glancing ? 'Deflected' : e.bind ? 'Bound  ·  Inside cut' : 'Parry  ·  Riposte', .58)
    }
    if (e.type === 'parry' && own) {
      const tip = e.attack === 'overhead' ? 'Feint to Q' : e.attack === 'reverse' ? 'Vary your timing' : ''
      this.message(e.glancing ? 'Deflected' : tip && this.prefs.hints ? 'Parried  ·  ' + tip : 'Parried', .69)
    }
    if (e.clash) this.message('Blades clash')
    else if (e.type === 'block') this.message(toPlayer ? 'Block  ·  no riposte' :
      this.prefs.hints ? 'Guarded  ·  F breaks guard' : 'Guarded', .62)
    if (e.type === 'break') this.message(toPlayer ? 'Guard broken' : 'Guard break')
    if (e.type === 'hit' || e.type === 'break') {
      if (toPlayer) {
        this.impactAngle = e.yaw + Math.PI
        this.incoming = 0.42
      }
      if (own) {
        this.hit = .18
        this.lastKill = false
        this.hitPos.set(e.x, e.y ?? 1.21, e.z)
        if (e.inside) this.message(e.riposte ? 'Inside riposte' : 'Inside cut')
        else if (e.riposte) this.message('Riposte')
        if (e.opening) this.message('Opening created', .85)
      }
    }
    if (e.type === 'death' && own && !(match.citadel && e.target===100)) {
      this.personal++
      if (match.citadel?.recovering && e.target!==undefined && e.target>=50 && e.target<80 && match.citadel.guns[e.target])
        this.message('Gunner down  ·  Vent −'+VENT_BONUS+' s',1)
      this.hit = .26
      this.lastKill = true
    }
  }

  private tip(key = '', label = '') {
    if (!this.prefs.hints && (this.mode === 'harvest' || this.mode === 'citadel')) key = label = ''
    if (this.hintKey === key + label) return
    this.hintKey = key + label
    if (!label) {
      this.hint.replaceChildren()
      return
    }
    const kbd = document.createElement('kbd')
    kbd.textContent = key
    this.hint.replaceChildren(kbd, label)
  }

  private commands(match: Match, c: Citadel) {
    const p = match.player
    let friends = 0, foes = 0
    for (const a of match.actors) {
      if (!a.hp || a.id===100) continue
      if (a.id<50) friends++
      else foes++
    }
    const clock = Math.floor(match.time/60)+':'+String(Math.floor(match.time%60)).padStart(2,'0')
    text(this.stage,'Fremen  '+friends+'   /   Sardaukar  '+foes+'   ·   '+clock)
    const tower = c.brokenAt<0, riding = c.mounts[0].landedAt<0
    this.primary.classList.toggle('ordered',!c.guns[0])
    this.machine.classList.toggle('ordered',c.guns[0]?.kind==='machine')
    this.flame.classList.toggle('ordered',c.guns[0]?.kind==='flame')
    text(this.primaryLabel,tower ? (c.launcher && !riding ? 'Knife' : 'Breaker') : 'Knife')
    this.rally.classList.toggle('ordered',c.order==='rally')
    this.flank.classList.toggle('ordered',c.order==='flank')
    const b = c.burner
    this.burner.hidden = !tower
    this.burner.classList.toggle('ordered',!!b && b.state!=='failed')
    text(this.squad, !b ? 'Stone burner' : b.state==='failed' ? 'Send another squad' :
      b.state==='arming' ? 'Arming '+Math.round(b.progress*100)+'%' :
      b.state==='fired' ? 'Sentry weakened' : 'Burner  ·  '+b.ids.filter(i => match.actors[i].hp>0).length+' moving')
    if (tower) {
      text(this.mission,'Destroy the sentry')
      const plates = c.plates
      meter(this.progress,c.shield/plates)
      text(this.cue, 'Shield '+c.shield+' / '+plates+'  ·  '+(warning(match,c) ? 'Incoming sweep  ·  Move clear' :
        c.rocket?.hit ? 'Shield breaker in flight' : !c.weak ? 'Next vent in '+Math.ceil(c.pulse)+' s' :
        !c.launcher ? 'R to equip the launcher' : 'Hit the yellow vent'))
      if (riding && c.guns[0]) this.tip('LMB','Hold to fire   ·   R for breaker   ·   Space dismount')
      else if (riding) this.tip('W / S','Speed or reverse   ·   A / D steer   ·   Shift brake   ·   Space dismount')
      else if (c.recovering && c.pulse>6 && c.guns[0])
        this.tip('LMB','Hunt enemy gunners to expose the vent sooner')
      else if (c.guns[0]) this.tip('LMB','Hold to fire   ·   R for shield breaker')
      else if (c.recovering) this.tip('4','Cover the advance while the vent cools')
      else this.tip('R',c.launcher ? 'Draw your knife' : 'Raise the shield breaker')
    } else if (c.phase==='breach' || p.z>FRONT) {
      text(this.mission,'Breach the hall')
      const d = Math.hypot(p.x,p.z-FRONT)
      meter(this.progress,1-d/135)
      text(this.cue, 'South gate  ·  '+Math.ceil(d)+' m')
      if (riding) this.tip('Space','Dismount to enter the gate')
      else if(c.order==='flank') this.tip('Hold Z','Dive with the lead fighters')
      else this.tip('2','Send the lead fighters under the gate fire')
    } else {
      const live = guardDetail(match.actors)
      if (live.length && !c.resolution) {
        text(this.mission,'Break the royal guard')
        text(this.cue,live.length+' remaining  ·  Blades pierce their shields')
        meter(this.progress,1-live.length/8)
        this.tip('1','Rally your fighters   ·   5 burns through shields')
        return
      }
      const d = Math.hypot(p.x-THRONE.x,p.z-THRONE.z)
      text(this.mission, c.resolution==='captured' ? 'Emperor captured' :
        c.resolution==='killed' ? 'Emperor slain' : 'Capture or kill the Emperor')
      meter(this.progress,1-d/55)
      text(this.cue,d<=2.25 ? 'F to capture  ·  Strike to kill' : 'Reach the throne  ·  '+Math.ceil(d)+' m')
      if (d<9) this.tip('F','Capture at close range')
      else this.tip('2','Split the line on both flanks')
    }
  }

  private indicators(match: Match) {
    const p = match.player
    const waiting = match.waveTime < 0
    const r = p.hp / p.maxHp
    meter(this.health, r)
    meter(this.hurt, r)
    meter(this.stamina, p.stamina / p.maxStamina)
    text(this.hp, String(Math.ceil(p.hp)))
    const c = match.citadel
    if (c) this.commands(match,c)
    else {
      text(this.stage, stageName(match, this.mode))
      text(this.mission, objective(match, this.mode))
    }
    const gun=c?.guns[0]
    if (gun) {
      const spec=weapons[gun.kind]
      this.abilityKey.classList.add('mouse-key')
      this.ability.classList.toggle('cooling',gun.reload>0)
      text(this.abilityKey,'LMB')
      text(this.abilityName,spec.name)
      this.charge.style.strokeDasharray='100'
      this.charge.style.strokeDashoffset=String(100*(gun.reload ? gun.reload/spec.reload : 1-gun.rounds/spec.capacity))
      text(this.ready,gun.reload ? 'Reload  '+gun.reload.toFixed(1)+' s' :
        gun.kind==='machine' ? gun.rounds+' / '+spec.capacity : Math.ceil(100*gun.rounds/spec.capacity)+'% fuel')
      return
    }
    if (c?.launcher || (c && c.mounts[0].landedAt<0)) {
      this.abilityKey.classList.toggle('mouse-key', !!c.launcher)
      this.ability.classList.toggle('cooling', c.reload>0)
      text(this.abilityKey,c.launcher ? 'LMB' : '↧')
      text(this.abilityName,c.launcher ? 'Shield breaker' : 'Dismount')
      this.charge.style.strokeDasharray = '100'
      this.charge.style.strokeDashoffset = String(100*c.reload/REARM)
      text(this.ready,!c.launcher ? 'Space' : c.reload>0 ? c.reload.toFixed(1)+' s' : 'Ready')
      return
    }
    const h = match.harvest
    const mounted = h?.phase === 'ride'
    text(this.abilityKey, mounted ? 'LMB' : 'Z')
    this.abilityKey.classList.toggle('mouse-key', mounted)
    if (mounted) {
      this.ability.classList.toggle('cooling', h.reload > 0 && !h.disabled)
      text(this.abilityName, 'Shield breaker')
      this.charge.style.strokeDasharray = '100'
      this.charge.style.strokeDashoffset = String(h.disabled ? 0 : 100 * h.reload / RELOAD)
      text(this.ready, h.disabled ? 'Hit' : h.reload > 0 ? h.reload.toFixed(1) + ' s' : 'Ready')
      return this.raidCue(h, p)
    }
    const cooldown = p.sandCooldown
    const travel = p.sand?.phase === 'travel' ? p.sand : null
    this.ability.classList.toggle('cooling', !travel && cooldown > 0)
    text(this.abilityName, this.terrain + (travel ? ' travel' : ' ambush'))
    const offset = Math.round(100 * (travel ? 1 - travel.remaining / SAND_TRAVEL_TIME : cooldown / SAND_COOLDOWN))
    this.charge.style.strokeDasharray = '100'
    this.charge.style.strokeDashoffset = String(offset)
    text(this.ready, travel ? travel.remaining.toFixed(1) + ' s' : cooldown > 0 ? cooldown.toFixed(1) + ' s' : p.stamina < 18 ? 'Low stamina' : 'Ready')
    if (h) return this.raidCue(h, p)
    if (c) return
    const champion = match.raid?.phase === 'captain' ? match.actors.find(a => a.kind === 'captain') : null
    if (match.raid) node('objective').classList.toggle('trial', !!champion)
    if (this.mode === 'trial' || champion) {
      const foe = champion ?? match.actors[1]
      meter(this.progress, foe.hp / foe.maxHp)
      const phase = trialPhase(foe)
      text(this.cue, phase === 1 ? 'I   ·   Long guard' : phase === 2 ? 'II   ·   Feints' : 'III   ·   Close pressure')
      const near = Math.hypot(foe.x - p.x, foe.z - p.z) < 1.5
      if (!this.prefs.hints) this.tip()
      else if (near && p.riposte) this.tip('V', 'Cut inside')
      else if (foe.attack === 'kick' && foe.phase === 'windup') this.tip('A / D + C', 'Step clear of the kick')
      else if (near && foe.phase === 'windup') this.tip('B', 'Bind the incoming blade')
      else if (match.time < 4) this.tip('A / D + C', 'Step off the attack line')
      else this.tip()
    } else if (match.raid) {
      const { phase, choice } = match.raid
      const enemies = match.actors.filter(a => hostile(a) && a.hp > 0).length
      const total = choice === 'relay' ? 2 : 4
      meter(this.progress, phase === 'choice' ? 1 : 1 - enemies / total)
      const count = enemies + (enemies === 1 ? ' defender left' : ' defenders left')
      const tutorial = phase === 'ambush' && !this.engaged && this.prefs.hints && !travel && match.time < 6
      const prefix = choice === 'riders' ? 'Riders freed  ·  ' : choice === 'relay' ? 'Relay down  ·  ' : ''
      text(this.cue, phase === 'choice' ? 'Move close and strike with your blade.' : prefix + count + (tutorial ? '  ·  Left click to slash' : ''))
      if (!this.prefs.hints) this.tip()
      else if (phase === 'choice') this.tip('Left click', 'Cut the bonds or destroy the relay')
      else if (p.riposte) this.tip('Left click', 'Riposte now')
      else if (!this.usedSand && !this.engaged && match.time < 5) this.tip('Z', 'Tap to ambush or hold to steer')
      else if (this.parries === 0 && match.waveTime < 8) this.tip('Right click', 'Parry as the blade falls')
      else this.tip()
    } else if (match.lesson) {
      const { stage, feedback, passed } = match.lesson
      const coach = match.actors[1]
      const cue = stage === 1 ? 'Right click as the blade falls' :
        stage === 2 ? 'Parry, then left click immediately' : 'Press T, then Q during the lift'
      meter(this.progress, passed / 3)
      text(this.cue, feedback || cue)
      if (feedback) this.tip()
      else if (stage === 3) {
        if (coach.highGuard) this.tip('Q', 'Thrust below the guard')
        else this.tip('T', 'Start an overhead')
      } else if (p.riposte && stage === 2) this.tip('Left click', 'Riposte now')
      else if (coach.phase === 'windup' && coach.phaseT < .65) this.tip('Wait', 'Watch the raised elbow')
      else if (coach.attack) this.tip('Right click', 'Parry now')
      else this.tip()
    } else if (match.objective?.eliminationOnly) {
      if (!this.task.hidden) this.task.hidden = true
      if (this.prefs.hints) this.tip('C', 'Quickstep past a blade')
      else this.tip()
    } else if (match.objective) {
      const { escort, zone, progress, instruction } = match.objective
      const distance = Math.ceil(Math.hypot(zone.x - p.x, zone.z - p.z))
      const bearer = escort === undefined ? null : match.actors[escort]
      const detail = bearer ? 'Bearer ' + Math.ceil(bearer.hp / bearer.maxHp * 100) + '%' :
        distance + ' m'
      const action = instruction || 'Securing  ·  ' + Math.ceil((1 - progress) * zone.hold) + ' s'
      text(this.cue, action + '  ·  ' + detail)
      meter(this.progress, progress)
      if (this.prefs.hints && match.time < 6 && !match.support) this.tip('G', 'Aim and call a rider')
      else this.tip()
    } else if (!this.prefs.hints || waiting) this.tip()
    else if (this.mode === 'war' && match.time < 6 && !match.support) this.tip('G', 'Aim and call a rider')
    else if (this.mode !== 'duel' && !this.engaged && !this.usedSand && match.wave === 1 && match.time < 5.2) {
      const foe = this.mode === 'war' ? match.actors.find(hostile)?.kind : 'guard'
      this.tip('Z', foe === 'heavy' ? 'Strike from beneath the ash' :
        foe === 'captain' ? 'Dive beneath the black sand' : 'Strike from beneath the sand')
    }
    else if (match.waveTime < 3.4 && match.wave <= 2 && (match.wave > 1 || this.mode === 'duel')) this.tip('C', 'Quickstep off the attack line')
    else if (this.mode === 'duel' && this.parries === 0 && match.time < 8) this.tip('Right click', 'Parry as the blade falls')
    else if (this.mode === 'battle' && match.wave === 3 && match.waveTime < 3.3) this.tip('F', 'Kick to break a raised guard')
    else this.tip()
    if (travel && this.prefs.hints) this.tip('Release Z', 'Left click to strike · Space to roll')
  }

  private raidCue(h: Harvest, p: Actor) {
    switch (h.phase) {
      case 'ride':
        meter(this.progress, (46 - p.z) / (46 - RIDE_END))
        text(this.cue, h.disabled ? 'Dismount ahead' : 'Aim at either amber ring  ·  A / D to steer')
        return h.disabled ? this.tip('A / D', 'Steer toward the gate') : this.tip('Left click', 'Fire shield breaker')
      case 'breach':
        meter(this.progress, (RIDE_END - p.z) / (RIDE_END - GATE))
        text(this.cue, h.strike ? 'Incoming shell  ·  Clear the blast radius' :
          h.disabled === 'guns' ? 'Artillery offline  ·  Five guards' : 'Barracks sealed  ·  Dodge the shells')
        return h.strike ? this.tip('Space', 'Roll clear') : this.tip('Hold Z', 'Dive under the line')
      case 'engine':
        if (!h.openedBy) {
          meter(this.progress, h.feeds.length / FEEDS.length)
          text(this.cue, 'Cut both feeds (' + h.feeds.length + '/2) or defeat the captain')
          return this.tip('Left click', 'Cut the amber tubes')
        }
        meter(this.progress, (GATE - p.z) / (GATE - HEART.z))
        text(this.cue, 'Strike the glowing core with your blade')
        return this.tip('Left click', 'Slash at close range')
      case 'escape':
        meter(this.progress, h.remaining / RUNOUT)
        text(this.cue, 'Back through the gate  ·  ' + Math.ceil(Math.max(0, SAFE - p.z)) + ' m to safety')
        return this.tip('Hold Z', 'Cross the blast line')
    }
  }

  private project(point: Vector3, rig: CameraRig): Point | null {
    point.project(rig.camera)
    if (point.z < -1 || point.z >= 1 || Math.abs(point.x) > .96 || point.y < -.96 || point.y > .96) return null
    return { x: (.5 + point.x * .5) * this.width, y: (.5 - point.y * .5) * this.height }
  }

  private routes(raid: Raid, p: Actor, rig: CameraRig) {
    const c = this.ctx
    const u = Math.min(this.unit, this.width / 386)
    const edge = 98 * u
    const marks = (['riders', 'relay'] as const).map(key => {
      const target = raid[key]
      const dx = target.x - p.x, dz = target.z - p.z
      const turn = signedAngle(heading(dx, dz) - rig.yaw)
      const point = this.project(aimPoint.set(target.x, 2.55, target.z), rig)
      const x = point?.x ?? (turn < 0 ? this.width : 0)
      const y = point?.y ?? this.height * .45
      return {
        key, turn, distance: Math.hypot(dx, dz), visible: !!point,
        x: clamp(x, edge, this.width - edge), y: clamp(y, .31 * this.height, .67 * this.height),
      }
    })
    const [a, b] = marks
    if (Math.abs(a.x - b.x) < 192 * u && Math.abs(a.y - b.y) < 95 * u) {
      const top = a.distance > b.distance ? a : b
      const bottom = top === a ? b : a
      top.y = Math.max(.32 * this.height, top.y - 53 * u)
      bottom.y = top.y + 99 * u
    }
    for (const mark of marks) {
      const rescue = mark.key === 'riders'
      const color = rescue ? '#a9f2de' : '#ffcf82'
      const name = rescue ? 'Free riders' : 'Cut relay'
      const gain = rescue ? 'Gain two allies' : 'Face two fewer foes'
      c.save()
      c.translate(mark.x, mark.y)
      c.scale(u, u)
      c.fillStyle = '#170f0ae0'
      c.fillRect(-92, -69, 184, 53)
      c.fillStyle = color
      c.fillRect(-92, -69, 184, 2)
      c.textAlign = 'center'
      c.font = '600 17px "Barlow Semi Condensed", sans-serif'
      const range = mark.distance <= 1.65 ? 'Strike' : Math.ceil(mark.distance) + ' m'
      c.fillText(name + '  ·  ' + range, 0, -46)
      c.font = '500 15px "Barlow Semi Condensed", sans-serif'
      c.fillStyle = '#fff4de'
      c.fillText(gain, 0, -25)
      if (!mark.visible) c.rotate(-mark.turn)
      c.lineWidth = 3
      c.strokeStyle = '#241809'
      c.fillStyle = color
      c.beginPath()
      c.moveTo(0, -11); c.lineTo(8, 1); c.lineTo(0, mark.visible ? 12 : -2); c.lineTo(-8, 1)
      c.closePath()
      c.stroke()
      c.fill()
      c.restore()
    }
  }

  private harvestPath(h: Harvest, p: Actor, rig: CameraRig) {
    const c = this.ctx
    const u = Math.min(this.unit, this.width / 370)
    const cam = rig.camera
    const firing = h.phase === 'ride' && !h.disabled
    const { position, rotation } = cam
    const hit = firing ? intercept({ x: position.x, y: position.y, z: position.z, yaw: rotation.y, pitch: rotation.x }).hit : null
    const point = (x: number, y: number, z: number, name: string, aligned = false) => {
      const screen = this.project(aimPoint.set(x, y, z), rig)
      const turn = signedAngle(heading(x - p.x, z - p.z) - rig.yaw)
      const distance = Math.hypot(x - p.x, z - p.z)
      const radius = this.height * cam.projectionMatrix.elements[5] * 1.53 / Math.max(1, Math.hypot(x-position.x, y-position.y, z-position.z))
      const pad = 81 * u
      const mx = clamp(screen?.x ?? (turn < 0 ? this.width : 0), pad, this.width - pad)
      const my = clamp((screen?.y ?? this.height * .5) - (firing && screen ? radius : 0), this.height * .23, this.height * .71)
      c.save()
      c.translate(mx, my)
      c.scale(u, u)
      const color = aligned ? '#bcffdf' : '#ffda8d'
      c.font = '600 16px "Barlow Semi Condensed", sans-serif'
      c.textAlign = 'center'
      const label = firing ? name : name + '  ·  ' + Math.ceil(distance) + ' m'
      const w = c.measureText(label).width + 27
      c.fillStyle = '#18120ee0'
      c.fillRect(-w / 2, -42, w, 28)
      c.fillStyle = color
      c.fillRect(-w / 2, -42, w, 1.7)
      c.fillText(label, 0, -22)
      if (!screen) c.rotate(-turn)
      c.strokeStyle = '#322013'
      c.lineWidth = 2.4
      c.beginPath()
      c.moveTo(0, screen ? 3 : -9)
      c.lineTo(7, screen ? -7 : 4)
      c.lineTo(-7, screen ? -7 : 4)
      c.closePath()
      c.stroke()
      c.fill()
      c.restore()
    }
    if (firing) {
      for (const key of systems) {
        const { x, y, z } = PYLONS[key]
        point(x, y, z, key === 'guns' ? 'Silence artillery' : 'Fewer guards', key === hit)
      }
    } else if (h.phase === 'escape') {
      if (p.z < GATE - 1) point(0, 4.6, GATE, 'Exit')
      else point(clamp(p.x, -7, 7), 2.9, SAFE, 'Safety')
    } else if (h.phase === 'engine') {
      if (!h.openedBy) {
        for (const [i, f] of FEEDS.entries()) {
          if (!h.feeds.includes(i)) point(f.x, 2.62, f.z, 'Power feed')
        }
      } else if (Math.hypot(p.x, p.z - HEART.z) > 3.6) point(0, 3.4, HEART.z, 'Reactor')
    } else if (p.z > GATE + 2) point(0, 5.7, GATE, 'Gate')
  }

  private waypoint(match: Match, rig: CameraRig) {
    if (match.citadel) return battlefield(this.ctx,match,match.citadel,rig.camera,this.width,this.height,this.unit)
    if (match.harvest) return this.harvestPath(match.harvest, match.player, rig)
    if (match.raid?.phase === 'choice') return this.routes(match.raid, match.player, rig)
    const goal = match.objective
    if (!goal || goal.eliminationOnly) return
    const p = match.player
    const waiting = goal.escort !== undefined && Math.hypot(
      match.actors[goal.escort].x - p.x, match.actors[goal.escort].z - p.z) > 5.5
    const target = waiting ? match.actors[goal.escort!] : goal.zone
    const dx = target.x - p.x, dz = target.z - p.z
    if (!waiting && Math.hypot(dx, dz) <= goal.zone.radius) return
    const rel = signedAngle(heading(dx, dz) - rig.yaw)
    const mark = this.project(aimPoint.set(target.x, waiting ? 3 : 3.68, target.z), rig)
    const c = this.ctx
    c.save()
    c.translate(this.width / 2, this.height / 2)
    if (mark) c.translate(mark.x - this.width / 2, Math.min(mark.y - this.height / 2, -50 * this.unit))
    else {
      c.rotate(-rel)
      c.translate(0, -.29 * Math.min(this.width, this.height))
    }
    c.scale(this.unit, this.unit)
    c.strokeStyle = '#241809'
    c.lineWidth = 3
    c.fillStyle = waiting ? '#87f3df' : '#ffd588'
    c.beginPath()
    c.moveTo(0, -11); c.lineTo(8, 1); c.lineTo(0, mark ? 12 : -2); c.lineTo(-8, 1)
    c.closePath()
    c.stroke()
    c.fill()
    c.restore()
  }

  private ally(a: Actor, rig: CameraRig, runner = false) {
    if (a.hp <= 0 || a.action === 'burrow') return
    const anchor = this.project(aimPoint.set(a.x, a.action === 'roll' ? 1.37 : 2, a.z), rig)
    if (!anchor || (this.prefs.crosshair &&
      Math.hypot(anchor.x - this.width / 2, anchor.y - this.height / 2) < 24 * this.unit)) return
    // A single two-tone notch echoes the turquoise wrap. Leave the shoulder
    // line clear so the adjacent defender's blade stays readable.
    const c = this.ctx
    c.save()
    c.translate(anchor.x, anchor.y)
    c.scale(this.unit, this.unit)
    c.beginPath()
    if (runner) {
      c.moveTo(0, -14); c.lineTo(6, -8); c.lineTo(0, -2); c.lineTo(-6, -8); c.closePath()
    } else { c.moveTo(-7, -4); c.lineTo(0, 0); c.lineTo(7, -4) }
    c.lineWidth = 4.8
    c.strokeStyle = '#0c2928d9'
    c.stroke()
    c.lineWidth = 2.35
    c.strokeStyle = '#98ffec'
    c.stroke()
    c.restore()
  }

  private enemy(a: Actor, match: Match, rig: CameraRig) {
    if (a === match.player || a.hp <= 0 || a.kind === 'rider') return
    const dx = a.x - match.player.x
    const dz = a.z - match.player.z
    const range = Math.hypot(dx, dz)
    const marked = match.support?.enemy === a.id
    const c = this.ctx
    const war = this.mode === 'war' || this.mode === 'objective'
    if (war && !marked && range > 4) return
    const danger = a.phase === 'windup' && range < 3.5 && ((!war && this.mode !== 'rush') ||
      (a.attack && Math.abs(signedAngle(heading(-dx, -dz) - a.yaw)) <
        Math.abs(MOVES[a.attack].sweep) * Math.PI / 180 + .47))
    if (war && !marked && !danger && (range > 2.6 || a.hp === a.maxHp)) return
    const center = this.project(aimPoint.set(a.x, rig.isFirst ? 1.3 : 1.49, a.z), rig)
    if (!center) {
      if (!danger && range > 4.2 && !match.raid) return
      const rel = signedAngle(heading(dx, dz) - rig.yaw)
      c.save()
      c.translate(this.width / 2, this.height / 2)
      c.rotate(-rel)
      c.translate(0, -.34 * this.height)
      c.scale(this.unit, this.unit)
      c.lineWidth = 2.5
      c.strokeStyle = danger ? '#ff8e60' : '#fff1d1'
      c.shadowColor = '#280e08'
      c.shadowBlur = 4
      c.beginPath()
      c.moveTo(-10, 6); c.lineTo(0, 0); c.lineTo(10, 6)
      c.stroke()
      if (danger) { c.translate(0, 6); c.stroke() }
      c.restore()
      return
    }
    if (this.mode === 'trial' && !danger) return
    if (!marked && !danger && a.hp === a.maxHp && range > 6.5) return
    const above = this.project(aimPoint.set(a.x, a.kind === 'captain' ? 2.11 : 1.97, a.z), rig)
    let anchor = above
    if (!anchor && rig.isFirst) anchor = { x: center.x, y: this.height * .12 }
    if (!anchor) return
    const y = Math.max(this.unit * 48, anchor.y)
    const width = 73 * this.unit
    const h = 3 * this.unit
    const left = Math.round(anchor.x - width * .5)
    c.fillStyle = 'rgba(32,18,12,.77)'
    c.fillRect(left - 1, y - 1, width + 2, h + 2)
    c.fillStyle = danger ? '#ff7845' : '#f3c497'
    c.fillRect(left, y, width * clamp(a.hp / a.maxHp), h)
    if (this.mode !== 'trial' && (marked || danger || (!war && a.kind === 'captain'))) {
      c.save()
      c.fillStyle = '#fff3d8'
      c.shadowColor = '#230f06'
      c.shadowBlur = 4
      c.shadowOffsetY = 1
      c.textAlign = 'center'
      c.font = '600 ' + Math.round(15.5 * this.unit) + 'px "Barlow Semi Condensed", sans-serif'
      const name = marked ? 'Support target' :
        war ? ['Soldier', 'Veteran', 'Champion'][a.rank ?? 0] : titles[a.kind]
      if (marked) c.fillStyle = '#98ffec'
      c.fillText(name.toUpperCase(), anchor.x, y - 8 * this.unit)
      c.restore()
    }
    if (danger) {
      c.strokeStyle = '#ff7545'
      c.lineWidth = 2.4 * this.unit
      c.beginPath()
      const sign = a.attack === 'backcut' ? 1 : -1
      const x = anchor.x + (width / 2 + 12 * this.unit) * sign
      c.moveTo(x + sign * 8 * this.unit, y - 6 * this.unit)
      c.lineTo(x, y + 2 * this.unit)
      c.lineTo(x + sign * 8 * this.unit, y + 10 * this.unit)
      c.stroke()
    }
  }

  /** Screen-space sight. Keep an open gap around the point so the blade
   * stays readable against both dark armor and backlit sand. */
  private sight(player: Actor) {
    if (!this.prefs.crosshair) return
    const c = this.ctx
    const guarding = player.action === 'guard'
    const gap = guarding ? 6 : player.sprinting ? 8 : 5.3
    const color = player.riposte > 0 ? '#ffd486' : '#fffdf0'
    c.save()
    c.translate(this.width * .5, this.height * .5)
    c.scale(this.unit, this.unit)
    c.lineCap = 'round'
    c.beginPath()
    for (let i = 0; i < 4; i++) {
      c.moveTo(gap, 0)
      c.lineTo(gap + 5.3, 0)
      c.rotate(Math.PI / 2)
    }
    c.lineWidth = 3.7
    c.strokeStyle = '#21170eb8'
    c.stroke()
    c.lineWidth = 1.8
    c.strokeStyle = color
    c.stroke()
    c.beginPath()
    c.arc(0, 0, 1.85, 0, Math.PI * 2)
    c.strokeStyle = '#251707bd'
    c.lineWidth = 2.3
    c.stroke()
    c.fillStyle = color
    c.fill()
    if (guarding) {
      c.beginPath()
      c.arc(0, 0, 14, 0.22 * Math.PI, .78 * Math.PI)
      c.strokeStyle = '#24130790'
      c.lineWidth = 3.6
      c.stroke()
      c.lineWidth = 1.8
      c.strokeStyle = color
      c.stroke()
    }
    c.restore()
  }

  private drawImpact(rig: CameraRig) {
    const c = this.ctx
    const w = this.width, h = this.height
    if (this.incoming > 0) {
      const theta = signedAngle(this.impactAngle - rig.yaw)
      const alpha = this.incoming / .42
      c.save()
      c.translate(w / 2, h / 2)
      c.rotate(-theta)
      const radius = Math.min(h, w) * 0.28
      c.globalAlpha = alpha
      c.strokeStyle = '#f45732'
      c.shadowColor = '#610a03'
      c.shadowBlur = this.unit * 10
      c.lineWidth = 4 * this.unit
      c.beginPath()
      c.arc(0, 0, radius, -.5 * Math.PI - .38, -.5 * Math.PI + .38)
      c.stroke()
      c.restore()
      if (!this.prefs.reducedFlash) {
        const grad = c.createRadialGradient(w / 2, h / 2, h * .24, w / 2, h / 2, Math.hypot(w, h) * .5)
        grad.addColorStop(0, 'rgba(168,33,0,0)')
        grad.addColorStop(1, 'rgba(146,20,0,' + (.43 * alpha) + ')')
        c.fillStyle = grad
        c.fillRect(0, 0, w, h)
      }
    }
    if (this.hit > 0) {
      const pos = this.project(aimPoint.copy(this.hitPos), rig)
      if (!pos) return
      c.save()
      c.translate(pos.x, pos.y)
      c.scale(this.unit * (1.24 - this.hit * 1.5), this.unit * (1.24 - this.hit * 1.5))
      c.strokeStyle = this.lastKill ? '#ff7347' : '#fff6de'
      c.globalAlpha = Math.min(1, this.hit * 9)
      c.shadowColor = '#471710'; c.shadowBlur = 3; c.lineWidth = 2
      for (let i = 0; i < 4; i++) {
        c.rotate(Math.PI / 2)
        c.beginPath(); c.moveTo(8, 8); c.lineTo(15, 15); c.stroke()
      }
      c.restore()
    }
  }

  draw(dt: number, match: Match, rig: CameraRig) {
    this.hit -= dt
    this.incoming -= dt
    this.messageTime -= dt
    node('hud').hidden = this.hidden
    if (this.hidden) return
    this.feedback.style.opacity = String(clamp(this.messageTime * 8))
    this.indicators(match)
    this.ctx.clearRect(0, 0, this.width, this.height)
    for (const actor of match.actors) {
      if (match.citadel && (actor.id===100 || match.citadel.mounts[0].landedAt<0 ||
          (actor.x-match.player.x)**2+(actor.z-match.player.z)**2 > (actor.id<50 ? 29 : 81))) continue
      if (companion(actor)) {
        if (match.harvest && (match.harvest.phase === 'ride' || match.time - match.harvest.landedAt < .59)) continue
        const runner = match.support?.ally === actor.id || match.objective?.squad.includes(actor.id)
        if (runner || (this.mode !== 'war' && !match.objective) ||
            Math.hypot(actor.x - match.player.x, actor.z - match.player.z) < 6) this.ally(actor, rig, runner)
      }
      else this.enemy(actor, match, rig)
    }
    this.waypoint(match, rig)
    this.drawImpact(rig)
    this.sight(match.player)
  }
}
