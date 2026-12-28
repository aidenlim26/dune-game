"""Check that a deployment briefing has its combat implementation in the same tree."""
from pathlib import Path
import re
import subprocess
import sys

if sys.argv[1] == '--current':
    files = set(subprocess.check_output(['git','ls-files','-z'],text=True).split('\0'))
    source = Path('src/play/assault-orders.ts').read_text()
else:
    case = Path(sys.argv[1]) / 'files.txt'
    source, *files = case.read_text().splitlines()
for module in re.findall(r"""from ['"]\.\./(combat/[^'"]+\.ts)['"]""", source):
    if 'src/' + module not in files:
        print('ls-003')
        print('Refresh the combat dependency before building the orders module.', module)
        sys.exit(1)
