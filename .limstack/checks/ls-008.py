"""Give the commander one second to react to a rush from 14 metres."""
import json
from pathlib import Path
import subprocess
import sys

if sys.argv[1] == '--current':
    rows = json.loads(subprocess.check_output(
        ['node', '--import', 'tsx', '--input-type=module'], text=True, input="""
import { CitadelMatch } from './src/combat/citadel.ts'
import { THRONE } from './src/command.ts'
import { InputBuffer } from './src/play/input.ts'

const idle = new InputBuffer().consume(0)
const observation = []
for (const [level,state] of [['legend','lost'],['master','lost'],['legend','open'],['master','open']]) {
  const m = new CitadelMatch(level, () => .4, 'ridge')
  Object.assign(m.citadel,{phase:'hall',brokenAt:0,shield:0,weak:null})
  Object.assign(m.citadel.foothold,{state,remaining:0,progress:state==='secured' ? 1 : 0})
  for (const a of m.actors.slice(1,96)) a.die()
  Object.assign(m.player,{x:0,z:THRONE.z+14})
  const row = [m.player.maxHp]
  for (let i=0;i<12;i++) {
    m.step(.25,idle)
    if (i===3 || i===11) row.push(m.player.hp)
  }
  observation.push(row)
}
console.log(JSON.stringify(observation))
"""))
    sample = 1
else:
    sample, rows = json.loads((Path(sys.argv[1]) / 'health.json').read_text())
# The second sample is the later three-second position check. The commander
# can have taken damage by then, or an attack may have missed.
if any(row[sample] != row[0] for row in rows):
    print('ls-008')
    print('Measure the reaction window before the guard completes the approach.')
    sys.exit(1)
