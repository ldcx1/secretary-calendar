#!/bin/bash
# Build the page in a container. The versions are fixed in package-lock.json. "--update" makes a new lock file.
set -euo pipefail
cd "$(dirname "$0")"
source container.sh

if [ "${1:-}" = --update ]; then
  WRITABLE=(web/node_modules/ web/package.json web/package-lock.json)
  in_container bridge web npm install --ignore-scripts --no-fund --no-audit
fi
if [ ! package-lock.json -ot node_modules/.package-lock.json ]; then # no packages yet, or a new list of them
  WRITABLE=(web/node_modules/)
  in_container bridge web npm ci --ignore-scripts --no-fund --no-audit
fi
WRITABLE=(web/node_modules/ web/dist/ desktop/plugin.js THIRD_PARTY.txt)
in_container none web node build.mjs
ls -l ../desktop/plugin.js dist
