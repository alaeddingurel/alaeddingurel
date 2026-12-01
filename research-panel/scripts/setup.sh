#!/usr/bin/env bash
# One-time setup: Python venv + package, web dependencies, UI build.
# Works on Linux, macOS and WSL. Re-run any time; it is idempotent.
set -euo pipefail
cd "$(dirname "$0")/.."

PY="${PYTHON:-python3}"
"$PY" -c 'import sys; assert sys.version_info >= (3, 10), "Python 3.10+ required"'

if [ ! -d .venv ]; then
  echo "→ creating .venv"
  "$PY" -m venv .venv
fi
echo "→ installing Python package"
.venv/bin/pip install -q --upgrade pip
.venv/bin/pip install -q -e ".[dev]"

if command -v npm >/dev/null 2>&1; then
  echo "→ installing web dependencies and building the UI"
  (cd web && npm install --no-audit --no-fund --silent && npm run build --silent)
else
  echo "! npm not found — install Node.js 18+ to build the UI (API still works: http://localhost:8765/docs)"
fi

if command -v claude >/dev/null 2>&1; then
  echo "✔ Claude Code found: $(claude --version 2>/dev/null | head -1)"
else
  echo "! Claude Code CLI not found — agents will use the mock runner until you install it:"
  echo "    npm install -g @anthropic-ai/claude-code && claude   # log in once"
fi

cat <<'MSG'

Done. Start the panel with:
    ./scripts/start.sh            (or: make serve)
Optional — use the panel from any Claude Code session:
    .venv/bin/rp install-claude
MSG
