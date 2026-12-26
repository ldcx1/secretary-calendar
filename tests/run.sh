#!/bin/bash
# All tests in a container, without a network. It needs Docker and Git. The words behind it are the ones of tests/all.sh:
#
#   tests/run.sh                          all parts
#   tests/run.sh browser undo             one file of the page
#   MEMORY=6g CPUS=16 tests/run.sh        more than half of the computer
#
# It tests a copy of the files here, also those that are not committed. After a fault of the page look at the report, at
# http://127.0.0.1:9190:
#   python3 -m http.server --bind 127.0.0.1 --directory tests/report/html 9190
set -euo pipefail
cd "$(dirname "$0")/.."

MEMORY=${MEMORY:-3g}
CPUS=${CPUS:-$((($(getconf _NPROCESSORS_ONLN) + 1) / 2))}

if [ -L tests/report ]; then
  echo "tests/report is a link, and the tests would write where it leads. Remove it." >&2
  exit 1
fi
docker build -q -t calendar-tests -f tests/Dockerfile . > /dev/null
mkdir -p tests/report

options=(--rm -i --name "calendar-tests-$$" --cap-drop ALL --user "$(id -u):$(id -g)")
options+=(--memory "$MEMORY" --memory-swap "$MEMORY" --cpus "$CPUS" -e HOME=/tmp -e WORKERS -e CI)
options+=(--tmpfs /tmp:exec --tmpfs "/calendar:exec,uid=$(id -u)" -v "$PWD/tests/report:/report" -w /calendar)

# tests/hermes/run.sh calls this script too: its tests need the network of a Hermes, and a folder to ask for a new start.
options+=(--network "${NETWORK:-none}")
[ -n "${SHARED:-}" ] && options+=(-v "$SHARED:$SHARED")
for name in HERMES RESTART MODEL BOARD AGENTS WITH_CALENDAR AGENT LOOK CALENDAR_ZONE; do options+=(-e "$name"); done

git ls-files --cached --others --exclude-standard -z |
  while IFS= read -r -d '' file; do if [ -e "$file" ]; then printf '%s\0' "$file"; fi; done |
  tar --create --null --files-from - |
  docker run "${options[@]}" calendar-tests \
    sh -c 'tar --extract && ln -s /report tests/report && exec tests/all.sh "$@"' sh "$@"
