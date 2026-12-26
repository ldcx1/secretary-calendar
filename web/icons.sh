#!/bin/bash
# Draw the icons for the home screen from icon.svg, with the browser that also runs the tests.
set -euo pipefail
cd "$(dirname "$0")/public"

draw() {
  local size=$1 folder
  folder=$(mktemp -d)
  printf '<body style="margin:0"><img src="data:image/svg+xml;base64,%s" width=%s height=%s>' \
    "$(base64 -w0 icon.svg)" "$size" "$size" > "$folder/icon.html"
  "${CHROME:-google-chrome}" --headless=new --user-data-dir="$folder/profile" --no-first-run \
    --hide-scrollbars --screenshot="$PWD/icon-$size.png" --window-size="$size,$size" \
    "file://$folder/icon.html" > /dev/null 2>&1
  rm -rf "$folder"
}

for size in 180 192 512; do
  draw "$size"
done
