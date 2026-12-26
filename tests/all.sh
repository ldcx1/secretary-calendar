#!/bin/bash
# All tests, without Docker, for a computer that has all programs. tests/run.sh does the same in a container.
#
#   all.sh                       all parts
#   all.sh style                 the form of the code
#   all.sh build                 desktop/plugin.js belongs to web/src
#   all.sh core                  the Python part
#   all.sh browser [...]         the page. The rest goes to Playwright, for example: all.sh browser undo --project laptop
#   all.sh website [...]         the website and its demo: see website/build.js
#   all.sh hermes [...]          the page in a real Hermes that runs. Not in "all": see tests/hermes/run.sh
#   all.sh pictures [...]        no test: a picture of each view and each main form, in tests/report/pictures
#   all.sh website_pictures      no test: new pictures for the website. See tests/website-pictures/website.spec.js
#
# It needs Python 3.11 or newer with python-dateutil, Node 24 or newer, ruff, the packages of web/, tests/ and website/
# (npm ci --ignore-scripts), and the browsers (npx playwright install chromium webkit). tests/Dockerfile has all of it: there
# the packages are in $PACKAGES.
set -euo pipefail
cd "$(dirname "$0")/.."

use_packages() {
  [ -e "$1/node_modules" ] && return
  if [ -z "${PACKAGES:-}" ]; then
    echo "$1/ has no packages: run npm ci --ignore-scripts --prefix $1" >&2
    return 1
  fi
  if ! cmp -s "$1/package-lock.json" "$PACKAGES/$1/package-lock.json"; then
    echo "The image has other packages than $1/package-lock.json: build the image again" >&2
    return 1
  fi
  ln -s "$PACKAGES/$1/node_modules" "$1/node_modules"
}

style() {
  use_packages web
  ./check-style.sh
}

build_page() {
  use_packages web
  (cd web && node build.mjs)
}

# Hermes takes plugin.js of the first folder before the one in desktop/, and it copies all of desktop/.
refuse_other_plugin_files() {
  if [ -e plugin.js ] || [ "$(ls -A desktop)" != plugin.js ]; then
    echo "desktop/plugin.js must be the only file for the page of Hermes: remove plugin.js or what is beside it" >&2
    return 1
  fi
}

build() {
  local before
  refuse_other_plugin_files
  before=$(cat desktop/plugin.js THIRD_PARTY.txt | sha256sum)
  build_page
  if [ "$before" != "$(cat desktop/plugin.js THIRD_PARTY.txt | sha256sum)" ]; then
    echo "desktop/plugin.js or THIRD_PARTY.txt does not belong to web/src: run bash web/build.sh and commit them" >&2
    return 1
  fi
}

core() {
  python3 -m unittest discover -s tests -t .
}

browser() {
  use_packages tests
  build_page
  (cd tests && npx playwright test "$@")
}

website() {
  use_packages tests
  use_packages website
  build_page
  (cd website && node build.js https://example.org/calendar/)
  (cd tests && npx playwright test --config website "$@")
}

hermes() {
  use_packages tests
  (cd tests && npx playwright test --config hermes "$@")
}

pictures() {
  use_packages tests
  [ -n "${HERMES:-}" ] || build_page
  (cd tests && npx playwright test --config pictures "$@")
}

website_pictures() {
  use_packages tests
  use_packages website
  build_page
  (cd tests && npx playwright test --config website-pictures "$@")
}

all() {
  local log failed=()
  log=$(mktemp)
  # Each part is a program of its own: inside `part || ...`, bash goes on after an error.
  tests/all.sh style || failed+=(style)
  tests/all.sh build || failed+=(build)
  tests/all.sh core > "$log" 2>&1 &
  tests/all.sh browser "$@" || failed+=(browser)
  tests/all.sh website || failed+=(website)
  wait $! || failed+=(core)
  cat "$log"
  rm "$log"
  if [ ${#failed[@]} -gt 0 ]; then
    echo "NOT GREEN: ${failed[*]}" >&2
    return 1
  fi
  echo "All parts are green."
}

case "${1:-all}" in
  all | style | build | core | browser | website | hermes | pictures | website_pictures)
    "${1:-all}" "${@:2}"
    ;;
  *) sed -n '2,/^set -euo/{/^set -euo/d;p}' "$0" ;;
esac
