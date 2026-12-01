# 🔬 Research Panel

**A local, multi-agent research lab powered by your own Claude Code.**
A team of specialized agents reviews the literature, comes up with ideas, plans studies, critiques them, writes code, runs experiments and drafts the paper. You watch it all in one modern dashboard, or in a pixel-art lab if you prefer.

![The pixel lab: agents at their desks, speech bubbles show what each one is doing](docs/img/lab.png)

| Project monitor | Live run timeline | Overview |
|---|---|---|
| ![monitor](docs/img/monitor.png) | ![run](docs/img/run.png) | ![overview](docs/img/overview.png) |

| | |
|---|---|
| 🧑‍🔬 **Agent team** | Lit Scout (literature) · Idea Smith (ideas) · Planner · Reviewer 2 (critic) · Engineer (code) · Experimenter (runs + metrics) · Scribe (writing). Fully editable, and you can add your own. |
| 📁 **Many projects** | Each research project has its own workspace folder, idea board, experiment tracker, literature library, reports, journal and monitor. |
| 👀 **See every step** | Live timeline of every agent run: tool calls, commands, files, web searches, thinking and results. Follow-up questions resume the same Claude Code session. |
| 📑 **Report archive** | Every deliverable is saved as a report (and as a Markdown file in the workspace), searchable and filterable by agent. |
| ⛓ **Pipelines** | Chain agents (literature → ideas → plan → review → code → experiments → review → draft) with **human approval gates**. |
| 📈 **Monitoring** | Live experiment metric charts, run status, cost and token usage per agent, activity timeline per project and across projects. |
| 🔌 **Claude Code native** | Agents run through `claude -p` with your login. Workspaces come with `CLAUDE.md`, `.mcp.json` and slash commands. The `research-panel` MCP server lets *any* Claude Code session log papers, ideas, metrics and reports into the panel. |
| 👾 **Pixel mode** | An animated pixel office shows who's working on what. Toggle a retro pixel theme for the whole UI (dark or light). |

---

## Quick start

Requirements: **Python 3.10+**, **Node 18+** (to build the UI once), and **[Claude Code](https://code.claude.com)** installed and logged in (`npm i -g @anthropic-ai/claude-code && claude`).

```bash
git clone <this repo> && cd <repo>/research-panel
./scripts/setup.sh          # venv + deps + UI build (idempotent)
./scripts/start.sh          # → http://localhost:8765
```

Or with make: `make setup && make serve`. Seed a demo project with `make demo` (or `.venv/bin/rp demo`).

> **No Claude Code yet?** The panel falls back to a **mock runner** that simulates agents (no tokens spent), so you can explore everything first. Switch the runner under **Settings**.

### On Windows with WSL (recommended setup)

1. Clone and run `./scripts/setup.sh` **inside WSL** (Ubuntu). Install Claude Code inside WSL too.
2. `./scripts/start.sh` opens your Windows browser at `http://localhost:8765`. WSL2 forwards localhost automatically.
3. For a desktop app feel: in Chrome or Edge, open the panel → ⋮ → *Install Research Panel*. It then gets its own window and taskbar icon (it's a PWA).
4. Optional: copy `scripts/windows/ResearchPanel.bat` to your desktop (edit `RP_DIR`) to start it with a double-click, or use `scripts/systemd/research-panel.service` to keep it running in the background.

### On macOS / Linux desktop

Same commands; `start.sh` opens your browser. Install as a PWA from Chrome/Edge for a standalone window.

---

## How it works

```
 Browser UI (React)  ⇄  FastAPI server (rp serve)  ⇄  SQLite (~/.research-panel/panel.db)
        ▲ SSE live updates        │
        │                         ├─ spawns  claude -p --output-format stream-json …  (one per agent run)
        │                         │      cwd = project workspace · role prompt · tool allowlist
        │                         │      └─ research-panel MCP server ─┐
        └──────────── pinged on changes ◀──────────────────────────────┘ writes papers/ideas/metrics/reports
```

* Every **run** is a headless Claude Code session in the project's workspace. Its stream of events becomes the step timeline you see.
* The agent's **final message is its report**. It is stored in the panel and written to `workspace/reports/`.
* Agents use the **`research-panel` MCP tools** to register structured results (`add_paper`, `add_idea`, `create_experiment`, `log_metric`, …), so boards and charts update live.
* **Pipelines** pass each stage's report to the next stage and can pause for your approval.

Details: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Using the panel

1. **Create a project** (＋ in the sidebar) with a research question. A workspace folder is created (or point it at an existing repo under *Advanced*).
2. Open the **Lab** and click an agent (or press **N**) to assign a task. Pick context (previous reports, ideas, experiments, papers) to hand over.
3. Watch the **live timeline**. When it's done, the report appears under **Reports**, and papers, ideas and experiments show up in their tabs.
4. Use **Pipelines** for multi-step work. Approve gates after reading the report, optionally with feedback for the next agent.
5. Monitor everything on the project **Monitor** tab or across projects on the **Overview**.

Shortcuts: **Ctrl/⌘+K** or **/** command palette and global search · **N** assign task · **Ctrl+Enter** launch/send · **Esc** close.

## Claude Code integration

* **Agents run on your Claude Code** with your auth (subscription or API key). Model, effort, permission mode, budget per run (`--max-budget-usd`) and concurrency are configurable globally and per agent.
* **Every workspace is a Claude Code project**: `cd <workspace> && claude` gives you `CLAUDE.md` context, the `research-panel` MCP tools (`.mcp.json`) and slash commands `/lit-review`, `/ideas`, `/plan`, `/review`, `/implement`, `/run-experiment`, `/write-up`, `/panel-status`.
* **Anywhere**: `rp install-claude` (or *Settings → Install into Claude Code*) registers the MCP server at user scope and installs `/rp-lit-review`, `/rp-plan`, … in `~/.claude/commands`. Then you can tell any Claude Code session things like *“log accuracy 0.91 at step 3 for experiment 4”* or *“add this paper to my research panel”*.
* **Resume any run in your terminal**: the run page has a copy button for `claude --resume <session>`.

## CLI

```
rp serve [--open] [--port 8765]   start the panel
rp demo                           seed a demo project
rp new "Name" --question "…"      create a project
rp run <project> <agent> "task"   queue a run on the running panel
rp status                         projects and active runs
rp doctor                         check Claude Code, paths, UI build
rp install-claude                 slash commands + MCP server for Claude Code
rp mcp [--project id]             the MCP server (used by Claude Code)
```

Environment: `RP_HOME` (data dir, default `~/.research-panel`), `RP_HOST` (default `127.0.0.1`), `RP_PORT` (default `8765`).

## Safety notes

* The server binds to **127.0.0.1** only. Don't expose it to a network: it can start processes on your machine.
* Agents run with `--permission-mode acceptEdits` and a **per-agent tool allowlist** by default. Only the Engineer and Experimenter may use `Bash`. Tighten rules (e.g. `Bash(python *)`) on the Agents page.
* *Skip permissions* (`--dangerously-skip-permissions`) is off by default. Only enable it in a VM or container.
* A per-run budget (default $5) caps spend via `--max-budget-usd`.

## Development

See [`CLAUDE.md`](CLAUDE.md) for the codebase map and conventions, and [`UPDATES.md`](UPDATES.md) for what has been implemented.

```bash
make test        # backend tests (pytest, uses the mock runner)
make typecheck   # web type-check
make dev         # API on :8765 + Vite HMR on :5173
```
