#!/bin/bash
# A fresh Hermes with its default settings, and this plugin installed as a person does it: from Git. The tests of this folder run in it.
# Nothing here has a way to the internet. A stand-in (model.py) answers in the place of a model.
#
#   export HERMES_IMAGE=<image of Hermes 1.0.8 or newer>
#   run.sh check                 all tests, with three kinds of Hermes: a full one, one without a model, one without a board.
#                                They take the place of the Hermes of "start"
#   run.sh start                 only a Hermes: http://127.0.0.1:9112, user "test", password "test-only-password"
#   run.sh sample | board        fill the calendar, and the Kanban board of the agents
#   run.sh google                one round of the copy with the false Google of the tests
#   run.sh test [...]            the tests in the Hermes that runs. The rest goes to Playwright, for example: run.sh test board
#   run.sh pictures [...]        a picture of each view, from a new sample: tests/pictures
#   run.sh log | shell | stop    "stop" removes all of it
#
#   MODEL=none run.sh start      the model does not answer
#   BOARD=none run.sh start      the plugin does not find the tools of the Kanban board
#   AGENTS="writer helper"       more agents (profiles) than "default"
#   WITH_CALENDAR=helper         one more agent, and it has the plugin too
#   export AGENT=secretary       the calendar uses this agent, not "default": for "start" and for "test"
#   PORT=9200 NAME=second        a second one beside the first
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
name=${NAME:-calendar-test-hermes}
port=${PORT:-9112}
address=http://127.0.0.1:$port
python=/opt/hermes/.venv/bin/python
plugin=/opt/data/plugins/secretary-calendar
data=/opt/data/plugin-data/secretary-calendar

# The Kanban board has its own clock, and it starts a card whose hour is over. So the day of the tests is a Thursday to come.
export CAL_NOW=${CAL_NOW:-$(date -d "next thursday" +%F)T10:20}
export CALENDAR_ZONE=${CALENDAR_ZONE:-Europe/Athens}

image() {
  echo "${HERMES_IMAGE:?set HERMES_IMAGE to an image of Hermes 1.0.8 or newer}"
}

in_hermes() {
  docker exec -i -u hermes -e HERMES_HOME=/opt/data -e HOME=/opt/data "$name" "$@"
}

in_plugin() {
  in_hermes sh -c "cd $plugin && exec $python -B \"\$@\"" sh "$@"
}

fill_calendar() {
  in_plugin -m core.sample "$data"
}

fill_board() {
  in_plugin tests/hermes/board_sample.py
}

stop() {
  docker rm -fv "$name" "$name-model" >/dev/null 2>&1 || true
  docker volume rm "$name" >/dev/null 2>&1 || true
  if docker network inspect "$name" >/dev/null 2>&1; then
    docker network rm "$name" >/dev/null
  fi
}

# The other containers use the network of this one, because it stays when Hermes starts again.
start_model() {
  local program=(-I /m/model.py)
  [ "${MODEL:-}" = none ] && program=(-I -c "import time; time.sleep(10**9)")
  local network=(--network none)
  if [ -n "${FOR_A_PERSON:-}" ]; then
    # Your browser needs a port, and a port needs a network. It has no way out, and nobody answers for a name of the internet.
    docker network create -o com.docker.network.bridge.enable_ip_masquerade=false "$name" >/dev/null
    network=(--network "$name" --dns 127.0.0.1 -p "127.0.0.1:$port:$port")
  fi
  docker run -d --name "$name-model" "${network[@]}" --memory 128m --memory-swap 128m \
    --cap-drop ALL --user 10000:10000 --read-only -v "$here:/m:ro" \
    --entrypoint "$python" "$(image)" "${program[@]}" >/dev/null
}

write_settings() {
  docker run --rm -i --network none --memory 128m --memory-swap 128m -v "$name:/opt/data" --entrypoint sh "$(image)" \
    -c 'cat > /opt/data/config.yaml; chown -R 10000:10000 /opt/data' <<SETTINGS
webapp: {enabled: true, host: 0.0.0.0, port: $port, public_url: "$address"}
model: {provider: custom, default: stand-in, base_url: "http://127.0.0.1:4000/v1", api_key: none, context_length: 131072}
SETTINGS
}

start_hermes() {
  docker run -d --name "$name" --network "container:$name-model" --pids-limit 1024 -v "$name:/opt/data" \
    --memory "${HERMES_MEMORY:-2560m}" --memory-swap "${HERMES_MEMORY:-2560m}" \
    -e HERMES_DASHBOARD_BASIC_AUTH_USERNAME=test -e HERMES_DASHBOARD_BASIC_AUTH_PASSWORD=test-only-password \
    -e HERMES_DASHBOARD_BASIC_AUTH_SECRET=test-only-key-test-only-key-test-only \
    -e CAL_NOW -e CALENDAR_ZONE -e CALENDAR_SECRETARY="${AGENT:-}" "$(image)" gateway run >/dev/null
  wait_for_hermes
}

wait_for_hermes() {
  for _ in $(seq 150); do
    docker exec "$name" curl -sf "$address/api/health" >/dev/null 2>&1 && return
    sleep 1
  done
  docker logs "$name" 2>&1 | tail -30
  echo "Hermes did not start" >&2
  exit 1
}

install_plugin() {
  local work
  work=$(mktemp -d)
  git clone -q --bare "$root" "$work/repo.git"
  tar -C "$work" -c repo.git | in_hermes tar -x -C /tmp
  rm -rf "$work"
  in_hermes hermes plugins install file:///tmp/repo.git --enable
  if [ "${BOARD:-}" = none ]; then
    in_hermes sed -i 's/kanban_list/not_here_list/' "$plugin/host.py"
  fi
}

start() {
  stop
  start_model
  docker volume create "$name" >/dev/null
  write_settings
  start_hermes
  install_plugin
  for agent in ${AGENTS:-} ${WITH_CALENDAR:-} ${AGENT:-}; do
    in_hermes hermes profile create "$agent" >/dev/null
  done
  for agent in ${WITH_CALENDAR:-} ${AGENT:-}; do
    in_hermes hermes -p "$agent" plugins install file:///tmp/repo.git --enable
  done
  restart
  echo "Hermes runs: $address"
}

restart() {
  docker restart "$name" >/dev/null
  wait_for_hermes
}

# A test that wants a new start of Hermes makes this file, and waits until it is gone.
restart_on_request() {
  while true; do
    if [ -e "$1/restart" ]; then
      restart
      rm "$1/restart"
    fi
    sleep 0.5
  done
}

# In a shell of its own: its trap ends the loop also after Ctrl C.
run_tests() (
  requests=$(mktemp -d)
  restart_on_request "$requests" &
  trap 'kill $! 2>/dev/null; rm -rf "$requests"' EXIT
  export HERMES=$address RESTART=$requests/restart NETWORK=container:$name-model
  MEMORY=1536m SHARED=$requests "$root/tests/run.sh" "$@"
)

# The half in Hermes with the real board, without a page: board.py, host.py and the contract of docs/host.md.
in_image() {
  docker run --rm --name "$name-image" --network none --memory 1g --memory-swap 1g --cap-drop ALL -v "$root:/calendar:ro" \
    --entrypoint "$python" "$(image)" -B "/calendar/tests/hermes/$1"
}

check() {
  local result=0
  export AGENTS="writer" WITH_CALENDAR="helper"
  in_image cards.py || result=1
  in_image contract.py || result=1
  trap stop EXIT
  for without in "" MODEL BOARD; do
    (
      [ -n "$without" ] && export "$without=none"
      start
      fill_calendar
      [ "$without" = BOARD ] || fill_board
      run_tests hermes
    ) || result=1
  done
  return "$result"
}

case "${1:-}" in
  check) check ;;
  start) FOR_A_PERSON=1 start ;;
  sample) fill_calendar ;;
  board) fill_board ;;
  google) in_plugin -m tests.google_server "$data" on round ;;
  test) run_tests hermes "${@:2}" ;;
  pictures) run_tests pictures "${@:2}" ;;
  log) docker logs "$name" 2>&1 | tail -"${2:-60}" ;;
  shell) docker exec -it -u hermes -e HERMES_HOME=/opt/data -e HOME=/opt/data "$name" bash ;;
  stop) stop ;;
  *) sed -n '2,/^set -euo/{/^set -euo/d;p}' "$0" ;;
esac
