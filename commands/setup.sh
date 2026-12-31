#!/bin/sh
# Get this project ready for the studio, and print what is ready as JSON. The plugin runs it whenever a floor opens.
# An app opened from the desktop does not have the PATH of a terminal, so ask the person's own shell where Node is.
here=$(cd "$(dirname "$0")" && pwd)
usable() { command -v node >/dev/null && node -e 'process.exit(process.versions.node.split(".")[0] < 22 ? 1 : 0)'; }
if ! usable || ! command -v ffmpeg >/dev/null; then
  theirs=$("${SHELL:-/bin/sh}" -ilc 'printf "\nPIGRANCE_PATH=%s\n" "$PATH"' </dev/null 2>/dev/null |
    sed -n 's/^PIGRANCE_PATH=//p' | tail -n 1)
  PATH="${theirs:+$theirs:}$PATH:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin"
  export PATH
fi
if ! usable; then
  echo '{"node":false}'
  exit
fi
exec node "$here/studio-setup.mjs" "$@"
