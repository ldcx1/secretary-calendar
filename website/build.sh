#!/bin/bash
# Build the website into website/out, in a container. It needs Docker, and Python for --show.
#
#   website/build.sh                        build it. It also writes the links of links.js: see readme.js
#   website/build.sh --show                 build it, and look at it: http://127.0.0.1:9180
#   website/build.sh https://example.org    build it for this address (GitHub tells its own address to the workflow)
set -euo pipefail
cd "$(dirname "$0")"
source ../web/container.sh
PORT=${PORT:-9180}

is_shown=false
if [ "${1:-}" = --show ]; then
  is_shown=true
  shift
fi

WRITABLE=(website/node_modules/)
[ package-lock.json -ot node_modules/.package-lock.json ] ||
  in_container bridge website npm ci --ignore-scripts --loglevel error
bash ../web/build.sh > /dev/null
WRITABLE=(website/out/)
in_container none website node build.js "$@"
WRITABLE=(README.md docs/agents.md .github/FUNDING.yml)
in_container none website node readme.js
du -sh --apparent-size out

if $is_shown; then
  echo "Open http://127.0.0.1:$PORT  (Ctrl C ends it)"
  exec python3 -m http.server --bind 127.0.0.1 --directory out "$PORT"
fi
