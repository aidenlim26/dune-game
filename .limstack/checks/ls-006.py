"""Check the hall collision surface against the actual meshes."""
from pathlib import Path
import subprocess
import sys

if sys.argv[1] == '--current':
    result = subprocess.run(['node', '--import', 'tsx', '--test', 'tests/imperial.test.ts'],
                            capture_output=True, text=True)
    if result.returncode:
        print(result.stdout, result.stderr)
    blocked = result.returncode != 0
else:
    centre, depth = map(float, (Path(sys.argv[1])/'trim.txt').read_text().split())
    blocked = centre + depth / 2 > .001
if blocked:
    print('ls-006')
    print('Keep the full depth of each step behind the playable hall.')
    sys.exit(1)
