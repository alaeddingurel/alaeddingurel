# Plan & roadmap

## Plan (v0.1, implemented — see UPDATES.md)
1. **Core**: SQLite store, project workspaces, FastAPI, SSE live updates, `rp` CLI.
2. **Agents**: 7-role roster with role prompts, tool allowlists and pixel sprites; editable from the UI.
3. **Runner**: Claude Code headless backend (stream-json → step timeline), mock backend, queue with
   concurrency limit, cancel, retry, follow-up via `--resume`, budget cap.
4. **Structure**: ideas board, experiments + metrics, literature library, reports, journal, activity feed.
5. **Pipelines** with approval gates and reviewer verdicts.
6. **Claude Code integration**: MCP server, workspace `CLAUDE.md` / `.mcp.json` / slash commands, user-level install.
7. **UI**: overview, project monitor, pixel lab, run timeline, command palette, dark/light + pixel mode, PWA.
8. **Repo hygiene**: tests, CLAUDE.md, UPDATES.md, docs, setup scripts for desktop/WSL.

## Next ideas (prioritized)
- [ ] **Auto-revise loop**: when Reviewer 2 says `VERDICT: REVISE`, optionally re-run the previous stage with the review as feedback (max N rounds).
- [ ] **Scheduled runs** (e.g. weekly literature watch per project; nightly progress report).
- [ ] **Desktop notifications** when a run finishes or a pipeline needs approval (Notification API + PWA).
- [ ] **Run comparison**: diff two reports / two experiment runs side by side; metric overlay across experiments.
- [ ] **Paper import**: paste an arXiv/DOI link → fetch metadata (and PDF into `literature/`).
- [ ] **Git awareness**: show workspace git status, commits made by the Engineer, one-click branch per experiment.
- [ ] **Cost dashboard**: spend per day/project/agent with budgets and alerts.
- [ ] **Agent memory**: per-project "lessons learned" note automatically included in prompts.
- [ ] **Sub-agent view**: group steps of Task/sub-agent calls in the timeline.
- [ ] **Remote GPU runners**: run Experimenter commands over SSH on a GPU box and stream logs back.
- [ ] **Multi-user/LAN mode** with a token (currently localhost only by design).
- [ ] Optional **Claude Agent SDK** backend (typed messages, in-process hooks) alongside the CLI backend.
