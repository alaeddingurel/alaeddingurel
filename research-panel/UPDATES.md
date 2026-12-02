# Updates

What has been implemented, newest first. Each entry lists what changed, how it was verified and what's next.
(Claude Code: use `/log-update` to append an entry.)

---

## 2026-12-02 — UI fix

### Fixed
- Pipeline stepper: the "GATE" badges were clipped at the top (`.stepper` padding in `web/src/styles/index.css`).

### Verification
- Rebuilt the UI and checked the Pipelines page in a screenshot.

---

## 2026-12-01 — v0.1.0: first release of the Research Panel

### Plan that was followed
1. Backend core: SQLite store, project workspaces, FastAPI API, live event stream, `rp` CLI
2. Agent roster plus a runner that drives the **Claude Code CLI** headless (with a mock runner for demos and tests)
3. Research structure: ideas, experiments and metrics, literature, reports, journal, activity
4. Pipelines with human approval gates
5. Claude Code integration both ways: agents run on Claude Code, and Claude Code writes into the panel via MCP
6. Modern UI with pixel-art lab, monitoring dashboards, command palette, themes
7. Repo hygiene: tests, CLAUDE.md, docs, setup scripts for desktop and WSL

### Added — agents & runner
- [x] 7 built-in agents with role prompts, tool allowlists, report kinds and pixel sprites (`agents/roster.py`):
  **Lit Scout** (literature), **Idea Smith** (ideas), **Planner**, **Reviewer 2** (critic with `VERDICT:`), **Engineer** (code),
  **Experimenter** (runs and metrics), **Scribe** (paper drafts)
- [x] Agents are editable in the UI: prompt, tools (including rules like `Bash(python *)`), model, effort, colors, accessory, enable/disable.
      Custom agents can be created; built-ins can be reset.
- [x] Claude Code backend: `claude -p --output-format stream-json --verbose`, role prompt via `--append-system-prompt`,
      task via stdin, `--allowedTools`, `--permission-mode`, `--model`, `--effort`, `--max-budget-usd`, `--mcp-config`
- [x] Stream parser turns Claude Code events into timeline steps (system, thinking, text, tool call, tool result, result, error)
      plus a short "activity" line for each agent
- [x] Run queue stored in the DB, with a concurrency limit, **cancel** (kills the whole process group), **retry**, and **follow-up** that resumes the same
      Claude session (`--resume`). Runs orphaned by a restart are marked failed.
- [x] The final message becomes a **report**, stored in the DB and as `workspace/reports/YYYYMMDD-id-agent-title.md`
- [x] Mock runner: realistic simulated agents that add papers, ideas, experiments and live metrics (no tokens spent)
- [x] Pipelines: 5 templates (Full research cycle, Literature → ideas, Plan & critique, Build & run, Write-up) plus a custom template editor.
      Each stage gets earlier stages' reports. **Approval gates** accept optional feedback. Reviewer verdicts are shown. Failed stages can be retried.

### Added — research data
- [x] Multiple projects, each with a question, description, tags, color, icon and status (active/paused/done/archived)
- [x] Workspace folder per project (or an existing repo) with `literature/ plans/ code/ experiments/ reports/ notes/`
- [x] Idea board (kanban with drag & drop, priority, "Critique" / "Plan it" handoff)
- [x] Experiments: hypothesis, config JSON, results, notes, code path, **metric time series** with live charts, manual metric logging
- [x] Literature library: relevance stars, reading status, search, **BibTeX export**
- [x] Reports: filter by agent, search, pin, edit, copy, download, hand off to another agent
- [x] Research journal (Markdown notes, pin, Ctrl+S)
- [x] Activity timeline per project and globally; global search across reports, ideas, experiments, papers and notes
- [x] Project export (zip with JSON plus Markdown)

### Added — Claude Code integration
- [x] Dependency-free **MCP server** (`rp mcp`) with 15 tools: `get_project_context`, `add_paper`, `add_idea`, `update_idea`,
      `create_experiment`, `update_experiment`, `log_metric(s)`, `add_note`, `add_report`, `list/read_report`, `search`,
      `list_projects`, `create_project`. It pings the server so the UI updates live.
- [x] Each workspace is a Claude Code project: managed `CLAUDE.md` block (your edits outside it are kept), `.mcp.json`,
      slash commands `/lit-review /ideas /plan /review /implement /run-experiment /write-up /panel-status`
- [x] `rp install-claude` (or a Settings button) installs `/rp-*` commands in `~/.claude/commands` and runs `claude mcp add --scope user`
- [x] "Open in Claude Code" copies `cd <workspace> && claude`; each run has a copyable `claude --resume <session>`

### Added — UI
- [x] Overview (all projects, who's working, latest reports, activity, approvals waiting)
- [x] Project **Monitor**: KPIs, live metric chart, active pipeline stepper, working agents, team cost, 14-day activity, timeline
- [x] **Pixel Lab**: animated agents at desks. Monitors light up while working, speech bubbles show the current step. Click an agent to assign a task or open its live run.
- [x] Run page with a live step timeline (SSE), filters, follow mode, details (cost, tokens, turns, duration), prompt, report, follow-up box
- [x] Assign-task dialog: agent picker, quick tasks, **context picker** (reports, ideas, experiments, papers, notes), model override
- [x] Command palette (Ctrl+K or `/`) with navigation, actions, assign-to-agent and full-text search. `N` opens the assign dialog.
- [x] Dark and light themes plus **pixel mode**. Collapsible sidebar. Installable as a **PWA** (desktop window).
- [x] Settings: runner (auto/claude/mock), CLI path, default model and effort, concurrency, budget per run, permission mode,
      extra args, system check (doctor), Claude Code install

### Added — repo & tooling
- [x] `scripts/setup.sh` (idempotent venv, deps, UI build), `scripts/start.sh` (opens the Windows browser from WSL),
      `scripts/windows/ResearchPanel.bat`, `scripts/systemd/research-panel.service`, `Makefile` (`make help`)
- [x] `CLAUDE.md` (code map, conventions, recipes, gotchas), `.claude/commands/` (`/verify`, `/add-agent`, `/log-update`)
- [x] `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, README with screenshots

### Verification
- `pytest`: **17 passed**. Covers the API, mock end-to-end runs, follow-ups, cancel, disabled agents, a pipeline with an approval gate
  and context hand-off, a stream parser test on a **real captured Claude Code stream**, and MCP over stdio.
- `tsc --noEmit` clean; `vite build` OK; every page was screenshotted with Playwright with **no console errors**
  (dark, light and pixel modes).
- **Real Claude Code runs** through the panel: Idea Smith called `get_project_context`, registered an idea with `add_idea`,
  and the report was saved (~$0.25). The follow-up resumed the session and remembered the idea. Cancelling a real
  running agent stopped the process.
- `scripts/setup.sh` ran from scratch successfully; `rp doctor` reports all checks green.

### Known limitations / next
- No auth: localhost only by design. Windows-native (non-WSL) is untested; WSL is the recommended path.
- See `docs/ROADMAP.md`: auto-revise loop on `VERDICT: REVISE`, scheduled runs, desktop notifications,
  run/report comparison, arXiv import, git awareness, cost budgets, remote GPU runner.
