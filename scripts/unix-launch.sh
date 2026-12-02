#!/usr/bin/env bash
set -euo pipefail

MODE="${1:-start}"
shift || true

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"

# Include common macOS/Linux Node.js installation paths (important when opened from GUI Finder/Desktop)
for dir in /opt/homebrew/bin /usr/local/bin /snap/bin "$HOME/.volta/bin" "$HOME/.local/share/fnm/aliases/default/bin" "$HOME/.asdf/shims"; do
  if [ -d "$dir" ]; then
    PATH="$dir:$PATH"
  fi
done

if ! command -v node >/dev/null 2>&1 && [ -d "$HOME/.nvm/versions/node" ]; then
  LATEST_NVM="$(ls -1 "$HOME/.nvm/versions/node" 2>/dev/null | tail -n 1 || true)"
  if [ -n "$LATEST_NVM" ] && [ -d "$HOME/.nvm/versions/node/$LATEST_NVM/bin" ]; then
    PATH="$HOME/.nvm/versions/node/$LATEST_NVM/bin:$PATH"
  fi
fi

export PATH

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js v18+ is not installed or not found in PATH."
  echo "Download Node.js LTS from: https://nodejs.org"
  exit 1
fi

case "$MODE" in
  setup)
    exec node "$ROOT_DIR/scripts/setup.mjs" "$@"
    ;;
  start)
    exec node "$ROOT_DIR/scripts/start.mjs" "$@"
    ;;
  *)
    echo "[ERROR] Unknown launch mode: $MODE"
    exit 1
    ;;
esac
