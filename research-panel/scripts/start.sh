#!/usr/bin/env bash
# Start the Research Panel and open it in the browser.
# In WSL the browser on Windows reaches it at http://localhost:8765 automatically.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -x .venv/bin/rp ] || ./scripts/setup.sh
if grep -qi microsoft /proc/version 2>/dev/null && command -v cmd.exe >/dev/null 2>&1; then
  # WSL: open the Windows default browser once the server is up
  (sleep 2 && cmd.exe /c start "" "http://localhost:${RP_PORT:-8765}" >/dev/null 2>&1) &
  exec .venv/bin/rp serve "$@"
fi
exec .venv/bin/rp serve --open "$@"
