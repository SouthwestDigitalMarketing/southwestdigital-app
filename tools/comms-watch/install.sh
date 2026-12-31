#!/usr/bin/env bash
# Install comms-watch on ripley from origin/main (or the ref given): copies tools/comms-watch to
# ~/.local/share/swapp-comms-watch, links ~/.local/bin/comms-watch, and starts the five-minute timer.
# Safe to run again after each merge.
set -euo pipefail

DEST="$HOME/.local/share/swapp-comms-watch"
BIN="$HOME/.local/bin"
UNITS="$HOME/.config/systemd/user"

main() {
  local repo ref tmp
  repo=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
  ref=${1:-origin/main}
  git -C "$repo" fetch -q origin
  tmp=$(mktemp -d "$DEST.new.XXXXXX")
  git -C "$repo" archive "$ref" tools/comms-watch | tar -x -C "$tmp" --strip-components=2
  rm -rf "$DEST.old"
  if [[ -d "$DEST" ]]; then mv "$DEST" "$DEST.old"; fi
  mv "$tmp" "$DEST"
  rm -rf "$DEST.old"
  chmod +x "$DEST/comms-watch"
  mkdir -p "$BIN" "$UNITS"
  ln -sfn "$DEST/comms-watch" "$BIN/comms-watch"
  cp "$DEST/systemd/comms-watch.service" "$DEST/systemd/comms-watch.timer" "$UNITS/"
  systemctl --user daemon-reload
  systemctl --user enable --now comms-watch.timer
  echo "comms-watch installed from $ref; timer: $(systemctl --user is-active comms-watch.timer)"
}

main "$@"
