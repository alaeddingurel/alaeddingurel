---
description: Run the full check (backend tests, web type-check and build) and summarize failures
---
From `research-panel/`, run in order and stop at the first failing step:
1. `.venv/bin/pytest -q` (fall back to `python -m pytest -q`)
2. `cd web && npx tsc -b --noEmit`
3. `cd web && npm run build`
Report pass/fail per step. For failures, show the relevant error lines and propose a fix.
