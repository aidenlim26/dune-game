"""Reject lint runs from a browser-only export, even if its source tree looks complete."""
from pathlib import Path
import sys

root = Path.cwd().resolve() if sys.argv[1]=='--current' else Path((Path(sys.argv[1])/'root.txt').read_text().strip())
if '.playtest' in root.parts:
    print('ls-004')
    print('Run npm run lint from the tracked checkout, outside .playtest.')
    sys.exit(1)
