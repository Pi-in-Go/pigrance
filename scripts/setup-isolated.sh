#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ISO_ROOT="${PIG_ROAM_ISOLATED_ROOT:-$REPO_DIR/.roam-isolated}"
INSTANCE_NAME="${LUMON_ROAM_INSTANCE:-studio}"

BIN_DIR="$ISO_ROOT/home/.local/bin"
AGENT_DIR="$ISO_ROOT/home/.pig/agent"
PLUGINS_DIR="$ISO_ROOT/data/$INSTANCE_NAME/plugins"

mkdir -p "$BIN_DIR" "$AGENT_DIR/skills" "$PLUGINS_DIR"
ln -sfn "$REPO_DIR/kit" "$AGENT_DIR/skills/game-kit"

# The standalone harnesses ship different SDKs. Give each the same model
# definitions but never load the studio's Go extensions into another SDK.
real_pig="$(PATH=":$PATH:" && PATH="${PATH//:$BIN_DIR:/:}" && command -v pig)"
[[ "$real_pig" != "$BIN_DIR/pig" ]] || { echo "Install pig first." >&2; exit 1; }
# A chat remembers the tools of the harness that ran it last, and harnesses name theirs differently. Name the
# tools of those that would otherwise come back without any after a change of harness.
FILE_TOOLS=read,bash,edit,write,grep,find,ls
launcher=$(mktemp "$BIN_DIR/.launch.XXXXXX")
cat >"$launcher" <<EOF
#!/bin/bash
if [[ " \$* " == *" -p "* ]]; then set -- --tools $FILE_TOOLS,studio_report,studio_roster "\$@"; fi
exec "$real_pig" "\$@"
EOF
chmod 0755 "$launcher"
mv -f "$launcher" "$BIN_DIR/pig"
for harness in pig-codex pig-opencode pig-hermes pig-atelier pig-dsh; do
  source_bin="$HOME/.local/bin/$harness"
  [[ -x "$source_bin" ]] || continue
  agent="$ISO_ROOT/home/.pig/harnesses/$harness"
  mkdir -p "$agent"
  if [[ ! -e "$agent/models.json" && ! -L "$agent/models.json" ]]; then
    ln -s "$AGENT_DIR/models.json" "$agent/models.json"
  fi
  if [[ ! -e "$agent/settings.json" ]]; then
    printf '%s\n' '{"defaultProvider":"stencil","defaultModel":"deepseek/deepseek-v4.1-flash"}' > "$agent/settings.json"
  fi
  # The game kit is a skill every harness finds by itself.
  mkdir -p "$agent/skills"
  ln -sfn "$REPO_DIR/kit" "$agent/skills/game-kit"
  # One sign-in for the whole studio. A harness that has its own keeps it.
  if [[ ! -e "$agent/auth.json" || "$(tr -d '[:space:]' < "$agent/auth.json")" == "{}" ]]; then
    ln -sfn "$AGENT_DIR/auth.json" "$agent/auth.json"
  fi
  # Replace the launcher atomically; never write through a binary symlink.
  launcher=$(mktemp "$BIN_DIR/.launch.XXXXXX")
  tools=""
  [[ "$harness" != pig-atelier ]] || tools=" --tools $FILE_TOOLS"
  printf '#!/bin/bash\nexport PIG_CODING_AGENT_DIR=%q\nexec %q%s "$@"\n' "$agent" "$source_bin" "$tools" > "$launcher"
  chmod 0755 "$launcher"
  mv -f "$launcher" "$BIN_DIR/$harness"
done

if [[ ! -d "$REPO_DIR/scripts/node_modules/phaser" ]]; then
  (cd "$REPO_DIR/scripts" && npm ci --ignore-scripts --no-audit --no-fund)
fi
for tool in studio-play studio-capture studio-proof studio-test studio-state studio-report studio-kit; do
  ln -sfn "$REPO_DIR/scripts/$tool.mjs" "$BIN_DIR/$tool"
done

# 1. Install pig-lumon harness wrapper into isolated PATH
launcher=$(mktemp "$BIN_DIR/.launch.XXXXXX")
cat >"$launcher" <<EOF
#!/usr/bin/env bash
set -euo pipefail
export PIG_CODING_AGENT_DIR="$AGENT_DIR"
export PATH="$BIN_DIR:\$PATH"
exec "$real_pig" --piglet "$REPO_DIR/lumon-worker.yaml" \\
  --tools $FILE_TOOLS,studio_report,studio_roster "\$@"
EOF
chmod 0755 "$launcher"
mv -f "$launcher" "$BIN_DIR/pig-lumon"

# 2. Seed models.json with Stencil. Keep an existing file: providers added in Admin are saved in it.
[[ -e "$AGENT_DIR/models.json" ]] || cat >"$AGENT_DIR/models.json" <<'EOF'
{
  "providers": {
    "stencil": {
      "name": "Stencil Cloud (omp pass)",
      "baseUrl": "https://cloud.stencil.so/v1",
      "apiKey": "$STENCIL_API_KEY",
      "api": "openai-completions",
      "authHeader": true,
      "models": [
        { "id": "deepseek/deepseek-v4.1-flash", "name": "DeepSeek V4.1 Flash", "api": "openai-completions", "baseUrl": "https://cloud.stencil.so/v1", "reasoning": true, "input": ["text", "image"], "contextWindow": 1048576, "maxTokens": 384000 },
        { "id": "anthropic/claude-opus-5-6", "name": "Claude Opus 5.6", "api": "anthropic-messages", "baseUrl": "https://cloud.stencil.so", "reasoning": true, "input": ["text", "image"], "contextWindow": 1000000, "maxTokens": 128000 },
        { "id": "anthropic/claude-sonnet-5-6", "name": "Claude Sonnet 5.6", "api": "anthropic-messages", "baseUrl": "https://cloud.stencil.so", "reasoning": true, "input": ["text", "image"], "contextWindow": 1000000, "maxTokens": 128000 },
        { "id": "openai/gpt-6.3-astra", "name": "GPT-6.3 Astra", "api": "openai-responses", "baseUrl": "https://cloud.stencil.so/v1", "reasoning": true, "input": ["text", "image"], "contextWindow": 1050000, "maxTokens": 128000 },
        { "id": "openai/gpt-6.2-sol", "name": "GPT-6.2 Sol", "api": "openai-responses", "baseUrl": "https://cloud.stencil.so/v1", "reasoning": true, "input": ["text", "image"], "contextWindow": 1050000, "maxTokens": 128000 },
        { "id": "google/gemini-4-neon", "name": "Gemini 4 Neon", "api": "openai-completions", "baseUrl": "https://cloud.stencil.so/v1", "reasoning": true, "input": ["text", "image"], "contextWindow": 1048576, "maxTokens": 131072 },
        { "id": "meta/muse-glimmer-1.5", "name": "Muse Glimmer 1.5", "api": "openai-completions", "baseUrl": "https://cloud.stencil.so/v1", "reasoning": true, "input": ["text", "image"], "contextWindow": 1048576, "maxTokens": 65536 }
      ]
    }
  }
}
EOF

# 3. Seed isolated settings.json registering stencil + studio-reporter extensions for direct `pig` runs too
# Keep an existing file: it holds the model the user chose.
[[ -e "$AGENT_DIR/settings.json" ]] || cat >"$AGENT_DIR/settings.json" <<EOF
{
  "defaultProvider": "stencil",
  "defaultModel": "deepseek/deepseek-v4.1-flash",
  "extensions": [
    "$REPO_DIR/extensions/stencil",
    "$REPO_DIR/extensions/studio-reporter"
  ]
}
EOF

# 4. Sync the studio's own plugin without removing unrelated files.
mkdir -p "$PLUGINS_DIR/lumon-studio"
cp -R "$REPO_DIR/roam-plugin/." "$PLUGINS_DIR/lumon-studio/"

echo "Isolated Lumon Studio ready:"
echo "  isolated root: $ISO_ROOT"
echo "  harness:       $BIN_DIR/pig-lumon"
echo "  agent dir:     $AGENT_DIR"
echo "  roam plugin:   $PLUGINS_DIR/lumon-studio"
