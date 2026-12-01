"""Assemble the system prompt and task prompt for an agent run."""
from __future__ import annotations

import json
from typing import Any

from ..store import NotFound, Store

PANEL_RULES = """
## Research Panel rules
You are "{name}" ({role}), one agent of a research panel working on the project "{project}" (id `{pid}`).
- Your working directory is the project's workspace; see CLAUDE.md for the folder layout.
- Use the `research-panel` MCP tools to register structured results (papers, ideas, experiments, metrics, notes).
  The project id is preset, so you never need to pass it.
- You run non-interactively. Nobody can answer questions mid-run: make reasonable assumptions and state them.
- Your FINAL message is saved automatically as your report. It must be the complete deliverable in Markdown,
  starting with a `# ` title line — not a summary of what you did.
"""


def system_prompt(agent: dict, project: dict) -> str:
    return agent["system_prompt"].strip() + "\n" + PANEL_RULES.format(
        name=agent["name"], role=agent["role"], project=project["name"], pid=project["id"])


def _excerpt(text: str, limit: int) -> str:
    text = (text or "").strip()
    return text if len(text) <= limit else text[:limit] + f"\n… (truncated, {len(text) - limit} more characters)"


def render_context_item(store: Store, ref: dict[str, Any], limit: int) -> str | None:
    kind, item_id = ref.get("type"), ref.get("id")
    try:
        if kind == "report":
            r = store.get_report(int(item_id))
            path = f"\nFull text: `{r['file_path']}`" if r.get("file_path") else ""
            return f"### Report #{r['id']} · {r['title']} (by {r['agent_key']}, {r['created_at'][:10]}){path}\n\n{_excerpt(r['content'], limit)}"
        if kind == "idea":
            i = store.get_idea(int(item_id))
            return f"### Idea #{i['id']} · {i['title']} [{i['status']}, priority {i['priority']}]\n\n{_excerpt(i['body'], limit)}"
        if kind == "experiment":
            e = store.get_experiment(int(item_id))
            latest = {}
            for m in store.get_metrics(e["id"]):
                latest[m["key"]] = m["value"]
            return (f"### Experiment #{e['id']} · {e['name']} [{e['status']}]\n"
                    f"Hypothesis: {e['hypothesis']}\nConfig: {json.dumps(e['config'])}\nResults: {json.dumps(e['results'])}\n"
                    f"Latest metrics: {json.dumps(latest)}\nCode: {e['code_path'] or '-'}\nNotes: {_excerpt(e['notes'], limit)}")
        if kind == "paper":
            p = store.get_paper(int(item_id))
            return f"### Paper · {p['title']} ({p['authors']}, {p['year'] or 'n.d.'}) {p['url']}\n\n{_excerpt(p['summary'], limit)}"
        if kind == "note":
            n = store.get_note(int(item_id))
            return f"### Note · {n['title']}\n\n{_excerpt(n['body'], limit)}"
    except (NotFound, TypeError, ValueError):
        return None
    return None


def task_prompt(store: Store, run: dict, project: dict, settings: dict) -> str:
    limit = int(settings.get("context_chars") or 6000)
    parts = [f"# Task\n\n{run['prompt'].strip()}"]
    parts.append(
        "## Project\n\n"
        f"- Name: {project['name']}\n"
        f"- Research question: {project.get('question') or '(not set)'}\n"
        f"- Description: {project.get('description') or '-'}"
    )
    if run.get("pipeline_run_id"):
        try:
            pr = store.get_pipeline_run(run["pipeline_run_id"])
            stages = pr["stages"]
            idx = run.get("stage_index") or 0
            outline = "\n".join(
                f"{n + 1}. {s['agent']}: {s['instruction']}" + ("  ← you are here" if n == idx else "")
                for n, s in enumerate(stages))
            parts.append(f"## Pipeline “{pr['name']}” (stage {idx + 1}/{len(stages)})\n\nGoal: {pr['goal']}\n\n{outline}")
        except NotFound:
            pass
    rendered = [r for r in (render_context_item(store, ref, limit) for ref in run.get("context") or []) if r]
    if rendered:
        parts.append("## Context provided by the panel\n\n" + "\n\n".join(rendered))
    parts.append("Begin. Remember: your final message is the report.")
    return "\n\n".join(parts)
