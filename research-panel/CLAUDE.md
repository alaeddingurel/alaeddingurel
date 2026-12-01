# CLAUDE.md — Research Panel (development guide)

Local multi-agent research dashboard. **Python/FastAPI + SQLite** backend that runs agents through the
**Claude Code CLI** (`claude -p --output-format stream-json`), plus a **React/Vite/TypeScript** UI.
Track progress in `UPDATES.md`. User docs: `README.md`. Design: `docs/ARCHITECTURE.md`. Next steps: `docs/ROADMAP.md`.

## Commands (run from `research-panel/`)
| Task | Command |
|---|---|
| Setup (venv, deps, UI build) | `./scripts/setup.sh` |
| Backend tests (fast, mock runner) | `.venv/bin/pytest -q` (or `python -m pytest -q` if installed globally) |
| Web type-check / build | `cd web && npx tsc -b --noEmit` / `npm run build` |
| Everything | `make check` |
| Run the panel | `rp serve` → http://localhost:8765 (serves `web/dist`) |
| UI dev with HMR | `rp serve` + `cd web && npm run dev` → http://localhost:5173 (proxies `/api`) |
| Throwaway data dir | prefix with `RP_HOME=/tmp/rp-dev RP_PORT=8790` |
| Demo data | `rp demo` |

Always run `pytest` and `tsc` after changes. For UI changes, build and look at the page (Playwright screenshot is fine).

## Code map
```
research_panel/
  config.py        paths/host/port (RP_HOME, RP_HOST, RP_PORT); static_dir() finds web/dist
  db.py            SQLite schema (single SCHEMA string) + Database helper (one connection per op, WAL)
  store.py         ALL reads/writes. Store.on_change(kind, payload) → live events. DEFAULT_SETTINGS here.
  workspace.py     per-project folder: CLAUDE.md (managed block), .mcp.json, .claude/commands, report files
  bus.py           thread-safe pub/sub → SSE (/api/events)
  agents/roster.py default agents (role prompt, tools, sprite) — the core "product" text
  agents/pipelines.py default pipeline templates
  runner/manager.py  queue/dispatch (DB-backed), execute, cancel, follow-up (--resume), pipelines + gates
  runner/claude_cli.py  builds the `claude -p` argv, streams stdout → StreamParser → steps
  runner/events.py   stream-json → steps {kind,title,body,data}; tool_label() = timeline titles + pixel bubbles
  runner/prompts.py  system prompt (role + PANEL_RULES) and task prompt (task, project, pipeline, context refs)
  runner/mock.py     simulated agents (demo + tests); mutates the store like real agents would
  mcp_server.py    dependency-free stdio MCP server (JSON-RPC) exposing panel tools to Claude Code
  integration.py   doctor, `claude mcp add`, ~/.claude/commands install, open folder/VS Code (WSL aware)
  api/app.py       FastAPI factory, lifespan starts RunManager, SPA fallback, NotFound→404, ValueError→400
  api/routes_*.py  projects/ideas/experiments/papers/notes/reports · agents/runs/pipelines · system/SSE
  cli.py           `rp` entry point; demo.py seeds the demo project
tests/             pytest: API (mock runner end-to-end), stream parser (real captured fixture), MCP
web/src/
  api/client.ts    typed fetch wrapper (one function per endpoint) · api/types.ts mirrors backend rows
  api/live.ts      SSE → React Query invalidation (KIND_TO_KEYS) + per-run step listeners
  lib/             queries (hooks), dialogs (global Launch/Pipeline/NewProject), prefs (theme+pixel), toast, markdown
  pixel/           sprites.ts (character maps, accessories, desk/monitor), PixelCanvas.tsx (shared animation clock)
  components/      Layout (sidebar), CommandPalette, LaunchDialog, PipelineDialog, ContextPicker, charts, feeds, ui
  pages/           Overview, Agents, PipelineTemplates, Settings, ProjectLayout + project/* tabs
  styles/index.css single design system: CSS variables, [data-theme=light], [data-pixel=on]
```

## Conventions
- **Backend**: no ORM; SQL lives in `store.py` only. JSON columns are listed in `db.JSON_COLUMNS` (auto-decoded).
  Every mutation calls `self._emit(kind, payload)` and user-visible events call `self.log(...)` (activity feed).
  Raise `NotFound` / `ValueError`; the API maps them to 404 / 400. Keep `store.py` free of FastAPI/asyncio.
- **Schema changes**: edit `SCHEMA` (use `CREATE TABLE IF NOT EXISTS`). For new columns on existing tables add an
  `ALTER TABLE` migration in `Database.init()` guarded by `PRAGMA table_info`, and bump `SCHEMA_VERSION`.
- **Live UI**: a new event kind needs a `KIND_TO_KEYS` entry in `web/src/api/live.ts`. Query keys start with the
  entity name (`["ideas", pid]`, `["experiment", id]`) so prefix invalidation works.
- **Frontend**: React Query for server state; no global store. Styling via classes in `index.css` (no CSS-in-JS
  libs). Reuse `Card`, `Modal`, `Drawer`, `StatusBadge`, `Field`, `Empty` from `components/ui.tsx`.
- **Agents**: role prompts end with an explicit "Deliverable (final message, Markdown)" outline. The panel rules
  (workspace, MCP tools, final message = report) are appended automatically in `runner/prompts.py`.
- Keep it dependency-light: backend needs only fastapi/uvicorn/pydantic; MCP server is hand-rolled on purpose.

## Recipes
- **New agent (built-in)**: add to `agents/roster.py` (key, prompt, tools, sprite, report_kind) → appears after
  restart (seeded if missing). Add quick tasks in `web/src/components/LaunchDialog.tsx::QUICK_TASKS`, a mock
  behaviour in `runner/mock.py` (`_<key>` method) and optionally a slash command in `workspace.COMMANDS`.
- **New MCP tool**: register in `PanelMCP._register()` with a JSON schema; implement via `Store`. Add a test in
  `tests/test_mcp.py`, mention it in `workspace.claude_md()`.
- **New API endpoint**: route in the matching `api/routes_*.py`, body model in `api/schemas.py`, client fn in
  `web/src/api/client.ts`, test in `tests/test_api.py`.
- **New project tab**: page in `web/src/pages/project/`, route in `main.tsx`, tab in `ProjectLayout.tsx`.
- **Sprite accessory**: add a pixel map to `ACCESSORIES` in `pixel/sprites.ts` (rows are 16 wide, `.` = transparent,
  letters map to `characterPalette`).

## Gotchas
- Claude Code stream-json evolves: `events.py` ignores unknown types. Keep the parser defensive and update
  `tests/fixtures/stream_sample.jsonl` from a real run (`claude -p … --output-format stream-json --verbose`).
- The task prompt goes through **stdin** (argv has a 128 KB per-arg limit). The MCP server is passed as
  `--mcp-config <json>`; its tools are deferred, so agents may call `ToolSearch` first (normal).
- Child `claude` processes inherit the env minus `CLAUDECODE*` vars (`claude_cli.STRIP_ENV`).
- Runs left `running` when the server stops are marked failed on next start (`fail_orphaned_runs`).
- `useParams` in layout components can't see child params; use `useCurrentPid()` (lib/queries.ts).
- The server must stay bound to 127.0.0.1 by default: it can spawn processes.
- Never commit `web/dist`, `.venv`, or data directories.
