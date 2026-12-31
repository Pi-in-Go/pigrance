#!/usr/bin/env bash
# Open the studio. With --share [address], serve it to coworkers on a network you trust as well.
# The PiG Roam app only opens a server of its own, so a shared studio opens in a browser window.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ISO_ROOT="${PIG_ROAM_ISOLATED_ROOT:-$REPO_DIR/.roam-isolated}"
INSTANCE_NAME="${LUMON_ROAM_INSTANCE:-studio}"
PORT="${PIGRANCE_PORT:-8799}"
DATA_DIR="$ISO_ROOT/data/$INSTANCE_NAME"

# The port this studio listens on, or nothing when it is not running.
running_port() {
  { pig-roam status --json --dir "$DATA_DIR" 2>/dev/null || true; } |
    node -e 'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => { try { console.log(JSON.parse(s).port ?? ""); } catch {} })'
}

# Sign this computer in as the owner, in a window of its own when Chrome is here.
open_window() {
  local link
  link="$(pig-roam owner-link --dir "$DATA_DIR")" || return 1
  if [[ "$(uname)" == Darwin ]]; then
    open -na "Google Chrome" --args --app="$link" 2>/dev/null || open "$link"
  else
    xdg-open "$link"
  fi
}

port="$(running_port)"
if [[ "$port" == "$PORT" ]]; then
  echo "The shared studio is already running. Opening its window."
  open_window
  exit
elif [[ -n "$port" && "${1:-}" == --share ]]; then
  echo "This studio is open in the PiG Roam app. Quit the app, then run this again." >&2
  exit 1
fi

"$REPO_DIR/scripts/setup-isolated.sh" >/dev/null

export PATH="$ISO_ROOT/home/.local/bin:$PATH"
# As .envrc does, for a shell without direnv.
if [[ -z "${STENCIL_API_KEY:-}" ]] && command -v security >/dev/null; then
  STENCIL_API_KEY="$(security find-generic-password -a "$USER" -s stencil-api-key -w 2>/dev/null || true)"
  export STENCIL_API_KEY
fi
export PIG_CODING_AGENT_DIR="$ISO_ROOT/home/.pig/agent"
if [[ "${1:-}" != --share ]]; then
  exec pig-roam --pi "$INSTANCE_NAME" --isolated-root "$ISO_ROOT" --cwd "$REPO_DIR" "$@"
fi

address="${2:-}"
if [[ -z "$address" ]]; then
  address="$(node -p 'Object.values(os.networkInterfaces()).flat().find((i) => i.family === "IPv4" && !i.internal)?.address ?? ""')"
fi
[[ -n "$address" ]] || { echo "No network address found. Pass one: launch-roam.sh --share <address>" >&2; exit 1; }
# Invite links then carry the address coworkers can reach.
export PIG_ROAM_PUBLIC_URL="http://$address:$PORT"
# Settings in the studio reads this. PiG Roam does not pass its own environment on.
printf '{"url":"%s","port":%d,"always":true}\n' "$PIG_ROAM_PUBLIC_URL" "$PORT" >"$PIG_CODING_AGENT_DIR/share.json"
echo "Coworkers reach this studio at $PIG_ROAM_PUBLIC_URL. Invite them from your badge on the floor."
echo "Your own window opens by itself. Run this again in another terminal to reopen it. Ctrl-C here ends the studio."
(
  for _ in {1..60}; do
    # The studio listens a moment before it can make a sign-in link.
    if [[ "$(running_port)" == "$PORT" ]] && open_window 2>/dev/null; then exit; fi
    sleep 1
  done
) &
exec pig-roam server --pi "$INSTANCE_NAME" --isolated-root "$ISO_ROOT" --cwd "$REPO_DIR" \
  --host 0.0.0.0 --allow-remote --port "$PORT"
