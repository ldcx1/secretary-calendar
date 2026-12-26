#!/bin/bash
# Check the form of the code, and look for names that do not exist. "--fix" repairs what a program can repair.
#
# It needs two programs, with these versions:
#   pipx install ruff==0.17.8
#   npm ci --ignore-scripts --prefix web
set -euo pipefail
cd "$(dirname "$0")"
RUFF=${RUFF:-ruff}
PRETTIER=(web/node_modules/.bin/prettier --config web/.prettierrc.json --ignore-path web/.prettierignore)
PAGE=(web/src web/index.html web/build.mjs web/package.json)
OXLINT=(web/node_modules/.bin/oxlint --config web/.oxlintrc.json)
TESTS=(tests/package.json "tests/*.js" "tests/{browser,hermes,pictures,website,website-pictures}/*.js")
WEBSITE=("website/*.js" "website/demo/*.js" "website/{look,pages}/*")

if [ "${1:-}" = --fix ]; then
  "$RUFF" check --fix-only .
  "$RUFF" format .
  "${PRETTIER[@]}" --write "${PAGE[@]}" "${TESTS[@]}" "${WEBSITE[@]}"
fi

faults=0
"$RUFF" check . || faults=1
"$RUFF" format --check . || faults=1
"${PRETTIER[@]}" --check "${PAGE[@]}" "${TESTS[@]}" "${WEBSITE[@]}" || faults=1
"${OXLINT[@]}" web tests website || faults=1
exit $faults
