"""Run the assault browser checks from a clean commit, outside Git's private directory."""
from pathlib import Path
import shutil
import subprocess
import tempfile


def browser_root(repo):
    if '.git' not in repo.parts:
        return repo
    return Path(subprocess.check_output(
        ['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'], cwd=repo, text=True
    ).strip()).parent


def run():
    repo = Path.cwd().resolve()
    if subprocess.check_output(['git', 'status', '--porcelain']):
        raise SystemExit('Commit the candidate before exercising the release tree.')
    home = browser_root(repo)
    tests = home / '.playtest'
    tests.mkdir(exist_ok=True)
    # A unique export preserves screenshots and prevents concurrent runs from
    # replacing each other's files. Dependencies resolve from the parent repo.
    output = Path(tempfile.mkdtemp(dir=tests, prefix='assault-'))
    print('Browser evidence', output, flush=True)
    if '.git' in output.resolve().parts:
        raise SystemExit('Vite needs a directory outside .git')
    for item in subprocess.check_output(['git', 'ls-files', '-z']).decode().split('\0'):
        if not item or item.startswith(('media/', 'docs/', '.limstack/')):
            continue
        dest = output / item
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(repo / item, dest)
    for suite in ['assault', 'v12', 'v14', 'layout']:
        subprocess.run(['node', 'tools/qa/'+suite+'.mjs'], cwd=output, check=True)


if __name__ == '__main__':
    run()
