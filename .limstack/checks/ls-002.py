"""The browser harness may not serve paths inside .git."""
import runpy
from pathlib import Path
import sys

if sys.argv[1] == '--current':
    choose = runpy.run_path('.limstack/chrome.py')['browser_root']
    root = choose(Path.cwd().resolve()) / '.playtest'
else:
    root = Path((Path(sys.argv[1]) / 'root.txt').read_text().strip())
if '.git' in root.parts:
    print('ls-002')
    print('Export the tested tree outside .git before starting Vite.')
    sys.exit(1)
