"""Compare the rear guard's response to a lone commander 13 m from the throne."""
import json
from pathlib import Path
import subprocess
import sys

if sys.argv[1] == '--current':
    observation = subprocess.check_output(
        ['node', '--import', 'tsx', '--input-type=module'], text=True, input="""
import { CitadelMatch } from './src/combat/citadel.ts'
import { THRONE } from './src/command.ts'
import { InputBuffer } from './src/play/input.ts'

const idle = new InputBuffer().consume(0)
const observation = []
for (const [level,state] of [['legend','lost'],['master','lost'],['legend','secured'],['recruit','lost']]) {
  const m = new CitadelMatch(level, () => .4, 'ridge')
  Object.assign(m.citadel,{phase:'hall',brokenAt:0,shield:0,weak:null})
  Object.assign(m.citadel.foothold,{state,remaining:0,progress:state==='secured' ? 1 : 0})
  for (const a of m.actors.slice(1,96)) a.die()
  Object.assign(m.player,{x:0,z:THRONE.z+13})
  for(let i=0;i<12;i++) m.step(.25,idle)
  observation.push(m.actors.slice(96,100).map(a=>+(a.z-THRONE.z).toFixed(2)))
}
console.log(JSON.stringify(observation))
""")
else:
    observation = (Path(sys.argv[1]) / 'lines.json').read_text()
legend, master, secured, recruit = json.loads(observation)
if (any(min(row[1:3]) <= 7 for row in [legend, master])
        or any(max(row[1:3]) > 7 for row in [secured, recruit])):
    print('ls-007')
    print('Check the rear pair on a bypass and after securing the aisle.')
    sys.exit(1)
