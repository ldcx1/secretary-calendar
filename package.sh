#!/bin/bash
# Copy the plugin without its sources and tests into an empty folder, for example for an image: package.sh <folder>
set -euo pipefail
mkdir -p "$1"
to=$(cd "$1" && pwd)
if [ -n "$(ls -A "$to")" ]; then
  echo "$to is not empty: a file of an older version could stay there" >&2
  exit 1
fi
cd "$(dirname "$0")"
mkdir "$to/desktop" "$to/docs"
cp plugin.yaml *.py *.md LICENSE THIRD_PARTY.txt "$to/"
cp docs/*.md "$to/docs/"
cp -r core dashboard "$to/"
cp desktop/plugin.js "$to/desktop/"
find "$to" -name __pycache__ -prune -exec rm -r {} +
# An image keeps the rights of the files, and another user reads them there: also when only their owner can do it here.
chmod -R a+rX "$to"
