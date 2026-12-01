# Architecture

## Goals
1. Run a **team of research agents** on the user's own machine (desktop or WSL) using **their Claude Code**.
2. Make every agent step **visible** and every deliverable **persistent** (reports, papers, ideas, experiments, metrics).
3. Keep **many research projects** separate, each with its own workspace and monitor.
4. Stay **easy to install**: one Python package, one static UI build, SQLite, no external services.

## Components

```
┌──────────────── browser ────────────────┐
│ React UI (web/dist)                     │
│  React Query cache ◀── SSE /api/events  │
└───────────────┬─────────────────────────┘
                │ REST /api/*
┌───────────────▼──────────────────────────────────────────────┐
│ FastAPI (research_panel.api)          EventBus (bus.py)      │
│   routes_* ──▶ Store (store.py) ──on_change──▶ publish        │
│                  │                                            │
│ RunManager (runner/manager.py)                                │
│   dispatcher: queued runs (DB) → ≤ max_concurrent tasks       │
│   _execute: RunSpec → backend.execute(emit) → report          │
│   pipelines: stage done → next stage / approval gate          │
│     ├─ ClaudeCLIBackend: subprocess `claude -p … stream-json` │
│     └─ MockBackend: simulated steps (demo/tests)              │
└──────────────────┬───────────────────────────────────────────┘
                   │ SQLite WAL (~/.research-panel/panel.db)
┌──────────────────▼───────────────┐      ┌───────────────────────────────┐
│ claude (Claude Code CLI, headless)│─────▶│ rp mcp (mcp_server.py, stdio)  │
│ cwd = project workspace           │      │ writes via Store, pings server │
└───────────────────────────────────┘      └───────────────────────────────┘
```

## Data model (SQLite)

| Table | Purpose |
|---|---|
| `projects` | id (slug), name, question, description, status, color, icon, tags, **workspace** path |
| `ideas` | kanban items: status new/exploring/promising/adopted/rejected, priority 1–3, source (user/agent key) |
| `experiments` | name, hypothesis, status planned/running/succeeded/failed/abandoned, config JSON, results JSON, code_path |
| `metrics` | time series per experiment: key, value, step (charts) |
| `papers` | literature library: authors, year, venue, url, summary, status, relevance 1–5 |
| `notes` | project journal (Markdown) |
| `reports` | agent deliverables (Markdown), kind, pinned, file path in workspace |
| `agents` | roster: role prompt, allowed tools, model, effort, sprite, color, enabled |
| `runs` | one agent invocation: prompt, context refs, status, session_id, cost/tokens/turns/duration, activity, report_id |
| `run_events` | the step timeline of a run (kind, title, body, data) |
| `pipeline_templates` / `pipeline_runs` | stage lists; runs snapshot stages with per-stage status, run_id, report_id, verdict |
| `activity` | human-readable feed per project |
| `settings` | runtime settings (runner, model, budget, concurrency, …) |

## Run lifecycle

1. `POST /api/projects/{pid}/runs` → `runs` row with `status=queued` → dispatcher woken.
2. Dispatcher starts it when a slot is free → `status=running`.
3. `RunSpec` = role system prompt + panel rules (`--append-system-prompt`), task prompt (stdin) with the
   project, pipeline position and inlined context items, tool allowlist (`--allowedTools`), model/effort,
   budget (`--max-budget-usd`), MCP server (`--mcp-config`), `--resume <session>` for follow-ups.
4. Each stdout line → `StreamParser.feed_line` → 0..n steps → `run_events` + SSE; tool calls update
   `runs.activity` (the pixel speech bubble).
5. `result` event → cost/tokens/turns; final text → `reports` row + `workspace/reports/*.md`.
6. Pipeline hook `_after_run` advances, pauses (`waiting_approval`) or fails the pipeline.

Cancellation cancels the asyncio task → SIGTERM (then SIGKILL) to the `claude` process.
Queued runs persist across restarts; runs that were `running` during a shutdown are marked failed.

## Live updates
`Store._emit(kind, payload)` → `EventBus.publish` (thread-safe) → every SSE client. The UI batches
invalidations every 250 ms (`api/live.ts`). The MCP server runs in a separate process, so it POSTs
`/api/internal/changed` after each write (best effort; data is in SQLite either way).

## Claude Code integration points
* **Headless runs**: `runner/claude_cli.py`.
* **Workspace files**: `workspace.ensure_workspace` writes `CLAUDE.md` (managed block between markers, user
  edits preserved), `.mcp.json`, `.claude/commands/*.md` mirroring the agents.
* **User scope**: `rp install-claude` → `claude mcp add --scope user research-panel …` + `~/.claude/commands/rp-*.md`.
* **MCP tools**: `list_projects, create_project, get_project_context, add_paper, add_idea, update_idea,
  create_experiment, update_experiment, log_metric, log_metrics, add_note, add_report, list_reports, read_report, search`.

## Security model
Local single-user tool. Binds to 127.0.0.1; no auth. Agents are constrained by Claude Code's permission system
(per-agent `--allowedTools`, `acceptEdits` by default, cwd = workspace). Skipping permissions is opt-in.
Workspace deletion only removes folders inside `RP_HOME/projects`.
