"""A mixed-input assault may end in capture or a blade strike."""
from pathlib import Path
import re
import sys

path = Path('tests/assault-pacing.test.ts') if sys.argv[1] == '--current' else Path(sys.argv[1]) / 'route.ts'
for case in re.split(r'(?m)^test\(', path.read_text()):
    if (re.search(r'goal\s*===\s*THRONE[^\n]*\bu\.kick\s*=', case)
            and re.search(r'''assert\.equal\(\s*c\.resolution\s*,\s*['"]killed['"]\s*\)''', case)):
        print("ls-001")
        print("Check both legal finishes and the ruler's health when F can capture.")
        sys.exit(1)
