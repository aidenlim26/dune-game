#!/bin/zsh
set -e
cd -- "${0:A:h}"
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"
if [[ ! -f dist/index.html ]]; then
  if [[ ! -f package.json ]]; then
    print -u2 'Keep the dist and tools folders next to this launcher.'
    exit 1
  fi
  if [[ ! -d node_modules ]]; then
    npm ci
  fi
  npm run build
fi
exec node tools/launch.mjs --open
