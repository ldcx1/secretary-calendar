# shellcheck shell=bash
# The programs of others that build the page and the website run in a container: `source web/container.sh`.
#
# They can read the repository, and write only the paths in WRITABLE (a folder has a / at the end). What lies in .git, in
# core/ or in a script runs later on your computer, outside of the container. The version of the image has a hash, because
# a tag can move.
NODE_IMAGE=${NODE_IMAGE:-node:24.22.1-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c}
REPOSITORY=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)

# in_container <network: none or bridge> <folder in the repository> <program> [its words]
in_container() {
  local network=$1 folder=$2 path mounts=(-v "$REPOSITORY:/w:ro")
  for path in "${WRITABLE[@]}"; do
    if [ -L "$REPOSITORY/${path%/}" ]; then
      echo "${path%/} is a link, and the container would write where it leads. Remove it." >&2
      return 1
    fi
    case $path in
      */) mkdir -p "$REPOSITORY/$path" ;;
      *) touch "$REPOSITORY/$path" ;;
    esac
    mounts+=(-v "$REPOSITORY/$path:/w/$path")
  done
  docker run --rm --memory 2g --memory-swap 2g --cap-drop ALL --user "$(id -u):$(id -g)" -e HOME=/tmp \
    --network "$network" "${mounts[@]}" -w "/w/$folder" "$NODE_IMAGE" "${@:3}"
}
