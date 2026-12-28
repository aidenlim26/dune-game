"""Check sightlines through the interior panels at the recessed wall."""
import json
from pathlib import Path
import subprocess
import sys

if sys.argv[1]=='--current':
    distances = json.loads(subprocess.check_output(
        ['node', '--import', 'tsx', '--input-type=module'], text=True, input="""
import { MeshStandardMaterial, Raycaster, Vector3 } from 'three'
import { palace } from './src/world/palace.ts'
import { HALL, BACK } from './src/command.ts'
const {root}=palace(new MeshStandardMaterial())
const walls=root.children[1]
const hits=[]
for (const side of [-1,1]) {
  const p=new Vector3(0,1.65,-49)
  const q=new Vector3(side*HALL,5.18,BACK-1)
  const hit=new Raycaster(p,q.sub(p).normalize()).intersectObject(walls)[0]
  hits.push(hit ? +hit.distance.toFixed(3) : null)
}
console.log(JSON.stringify(hits))
"""))
else:
    distances = json.loads((Path(sys.argv[1])/'rays.json').read_text())
if len(distances) != 2 or any(d is None or d > 45 for d in distances):
    print('ls-005')
    print('Close both rear corners of the hall with interior panels.')
    sys.exit(1)
