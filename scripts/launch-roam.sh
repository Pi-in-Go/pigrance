#!/usr/bin/env bash
# Open the studio. With --share [address], serve it to coworkers on a network you trust as well.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ISO_ROOT="${PIG_ROAM_ISOLATED_ROOT:-$REPO_DIR/.roam-isolated}"
INSTANCE_NAME="${LUMON_ROAM_INSTANCE:-studio}"
PORT="${PIGRANCE_PORT:-8799}"

"$REPO_DIR/scripts/setup-isolated.sh" >/dev/null

export PATH="$ISO_ROOT/home/.local/bin:$PATH"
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
echo "Coworkers reach this studio at $PIG_ROAM_PUBLIC_URL. Invite them from your badge on the floor."
echo "Open the owner link below on this computer. Do not share it: whoever opens it is you."
exec pig-roam server --pi "$INSTANCE_NAME" --isolated-root "$ISO_ROOT" --cwd "$REPO_DIR" \
  --host 0.0.0.0 --allow-remote --port "$PORT"
