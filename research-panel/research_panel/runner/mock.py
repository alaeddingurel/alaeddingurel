"""A simulated backend for demos, UI development and tests.

It produces realistic-looking steps, touches the panel the same way a real agent
would (papers, ideas, experiments, metrics) and returns a Markdown report that is
clearly labeled as a demo. No tokens are spent.
"""
from __future__ import annotations

import asyncio
import math
import random
import uuid
from typing import Any, Awaitable, Callable

from ..store import Store
from .base import RunOutcome, RunSpec

Emit = Callable[[dict[str, Any]], Awaitable[None]]

DEMO_NOTE = "> _Demo output from the mock runner. Switch the runner to **claude** in Settings for real agents._"


def _task(spec: RunSpec) -> str:
    """The user's task text (the prompt minus the panel's context sections)."""
    if spec.prompt.startswith("# Task"):
        parts = spec.prompt.split("\n\n")
        return parts[1] if len(parts) > 1 else spec.prompt
    return spec.prompt


class MockBackend:
    name = "mock"

    def __init__(self, store: Store):
        self.store = store

    async def execute(self, spec: RunSpec, settings: dict[str, Any], emit: Emit) -> RunOutcome:
        speed = max(0.05, float(settings.get("mock_speed") or 1.0))
        rng = random.Random(spec.run_id)
        session = spec.resume_session or str(uuid.uuid4())
        topic = (spec.project.get("question") or spec.project["name"]).rstrip("?")
        role = spec.agent["key"]
        pid = spec.project["id"]

        async def step(kind: str, title: str, body: str = "", activity: str = "", pause: float = 0.6, **data: Any) -> None:
            await asyncio.sleep(pause / speed)
            await emit({"kind": kind, "title": title, "body": body, "data": {**data, "activity": activity or title[:50]}})

        await step("system", "Session started · mock", activity="Getting started", pause=0.2, session_id=session)
        await step("thinking", f"Planning how to approach: {_task(spec)[:100]}", activity="Thinking…")
        await step("tool_use", "Panel · get project context", "{}", "Panel: get project context", tool="mcp__research-panel__get_project_context")
        await step("tool_result", "Project context loaded", "{…}", "Reading context", tool="mcp")

        handler = getattr(self, f"_{role}", self._generic)
        report = await handler(spec, step, rng, topic, pid)
        await step("text", report.splitlines()[0], report, "Writing the report", pause=0.5)
        cost = round(rng.uniform(0.05, 0.6), 4)
        await step("result", "Finished", "", "Done", pause=0.2, cost_usd=cost)
        return RunOutcome(ok=True, final_text=report, session_id=session, model="mock", cost_usd=cost,
                          num_turns=rng.randint(4, 18),
                          input_tokens=rng.randint(20_000, 120_000), output_tokens=rng.randint(1_500, 9_000))

    # ------------------------------------------------------------- roles
    async def _scout(self, spec, step, rng, topic, pid) -> str:
        queries = [f"{topic} survey", f"{topic} benchmark", f"recent advances {topic}"]
        papers = []
        for q in queries:
            await step("tool_use", f"Web search: {q}", f'{{"query": "{q}"}}', f"Searching “{q[:30]}”", tool="WebSearch")
            await step("tool_result", "10 results", "…", "Skimming results", tool="WebSearch")
        for n in range(1, 5):
            title = f"[Demo] {topic.title()} — study {n}"
            await step("tool_use", f"Fetch https://arxiv.org/abs/demo.{n:04d}", "", "Reading arxiv.org", tool="WebFetch")
            paper = self.store.create_paper(pid, title, authors="A. Example et al.", year=2026 - n % 3, venue="arXiv (demo)",
                                            url=f"https://arxiv.org/abs/demo.{n:04d}",
                                            summary="Placeholder paper produced by the mock runner.",
                                            relevance=5 - n % 3, source="scout")
            papers.append(paper)
            await step("tool_use", f"Panel · add paper: {title}", "", "Panel: add paper", tool="mcp__research-panel__add_paper")
        rows = "\n".join(f"| {p['title']} | {p['year']} | demo contribution | {p['relevance']}/5 |" for p in papers)
        return f"""# Literature review: {topic}

{DEMO_NOTE}

## Scope and search queries
{chr(10).join('- ' + q for q in queries)}

## Key papers
| Paper | Year | Contribution | Relevance |
|---|---|---|---|
{rows}

## Themes and taxonomy
1. Scaling behaviour and data efficiency
2. Evaluation methodology and benchmark contamination
3. Robustness under distribution shift

## Open problems and gaps
- Few studies report variance across seeds.
- Little work on low-resource settings.

## Opportunities for this project
- A careful, multi-seed comparison of the two dominant approaches.
"""

    async def _ideator(self, spec, step, rng, topic, pid) -> str:
        ideas = [
            ("Multi-seed robustness audit", "Re-run the top-3 published baselines with 5 seeds each and report variance."),
            ("Curriculum for low-resource regimes", "Order training data by difficulty to improve sample efficiency."),
            ("Contamination-aware evaluation", "Build a held-out split from post-cutoff data to measure leakage."),
            ("Cheap proxy metric", "Find a metric computable in minutes that predicts final performance."),
        ]
        lines = []
        for n, (title, body) in enumerate(ideas):
            await step("thinking", f"Considering idea: {title}", activity="Brainstorming…", pause=0.4)
            self.store.create_idea(pid, title, body + "\n\n_(demo)_", priority=1 + n % 3, tags=["demo"], source="ideator")
            await step("tool_use", f"Panel · add idea: {title}", "", "Panel: add idea", tool="mcp__research-panel__add_idea")
            lines.append(f"### {n + 1}. {title}\n{body}\n- Novelty {rng.randint(2, 5)} · Feasibility {rng.randint(2, 5)} · Impact {rng.randint(2, 5)}")
        return f"# Idea slate: {topic}\n\n{DEMO_NOTE}\n\n## Ideas\n\n" + "\n\n".join(lines) + \
            "\n\n## Ranking and recommendation\nStart with **Multi-seed robustness audit**: cheapest and informative."

    async def _planner(self, spec, step, rng, topic, pid) -> str:
        exps = [("baseline-reproduction", "Published baselines reproduce within 1 point."),
                ("seed-variance", "Seed variance exceeds the reported gaps between methods.")]
        for name, hyp in exps:
            self.store.create_experiment(pid, name, hypothesis=hyp, config={"seeds": 5, "dataset": "demo"}, source="planner")
            await step("tool_use", f"Panel · create experiment: {name}", "", "Panel: create experiment",
                       tool="mcp__research-panel__create_experiment")
        await step("tool_use", "Write plans/plan.md", "", "Writing plan.md", tool="Write")
        return f"""# Research plan: {topic}

{DEMO_NOTE}

## Objective and success criteria
Quantify how much of the reported progress survives multi-seed evaluation.

## Hypotheses
- H1: {exps[0][1]}
- H2: {exps[1][1]}

## Experiments
| id | hypothesis | setup | metric | baseline | cost |
|---|---|---|---|---|---|
| E1 | H1 | 3 baselines × 1 seed | accuracy | paper numbers | 2 GPU-h |
| E2 | H2 | 3 baselines × 5 seeds | accuracy ± std | E1 | 10 GPU-h |

## Milestones
1. Week 1 — reproduce baselines
2. Week 2 — multi-seed runs and analysis

## Risks and mitigations
- Missing hyper-parameters → contact authors / grid search.
"""

    async def _critic(self, spec, step, rng, topic, pid) -> str:
        await step("tool_use", "Read plans/plan.md", "", "Reading plan.md", tool="Read")
        await step("tool_result", "plan loaded", "", "Reading", tool="Read")
        await step("thinking", "Checking baselines, metrics and statistical validity", activity="Scrutinizing…")
        verdict = rng.choice(["REVISE", "ACCEPT", "REVISE"])
        return f"""# Review: {_task(spec)[:60]}

{DEMO_NOTE}

## Strengths
- Clear, falsifiable hypotheses.

## Major issues
1. No power analysis for the number of seeds — **fix:** estimate the variance from a pilot.
2. Only one dataset — **fix:** add a second, out-of-domain dataset.

## Minor issues
- Report compute in GPU-hours per experiment.

## Scores
Soundness 6 · Novelty 5 · Clarity 8 · Reproducibility 7

VERDICT: {verdict}
"""

    async def _engineer(self, spec, step, rng, topic, pid) -> str:
        for f in ["code/README.md", "code/requirements.txt", "code/train.py", "code/configs/base.yaml"]:
            await step("tool_use", f"Write {f}", "", f"Writing {f.split('/')[-1]}", tool="Write")
        await step("tool_use", "$ python code/train.py --smoke", "", "Running smoke test", tool="Bash")
        await step("tool_result", "smoke test passed (12.3s)", "epoch 1 loss 0.693\nOK", "Checking output", tool="Bash")
        return f"""# Implementation: training pipeline

{DEMO_NOTE}

## File tree
```
code/
  README.md
  requirements.txt
  train.py
  configs/base.yaml
```

## How to run
```bash
python -m venv .venv && . .venv/bin/activate
pip install -r code/requirements.txt
python code/train.py --config code/configs/base.yaml --seed 0
```
"""

    async def _experimenter(self, spec, step, rng, topic, pid) -> str:
        exps = self.store.list_experiments(pid)
        exp = next((e for e in exps if e["status"] in ("planned", "running")), None)
        if exp is None:
            exp = self.store.create_experiment(pid, "demo-experiment", hypothesis="Demo hypothesis.", source="experimenter")
        self.store.update_experiment(exp["id"], {"status": "running"}, actor="experimenter")
        await step("tool_use", f"$ python code/train.py --exp {exp['id']}", "", "Training…", tool="Bash")
        base_acc = rng.uniform(0.62, 0.7)
        for epoch in range(1, 11):
            loss = 1.2 * math.exp(-epoch / 3.5) + rng.uniform(0, 0.05)
            acc = min(0.97, base_acc + 0.25 * (1 - math.exp(-epoch / 3)) + rng.uniform(-0.01, 0.01))
            self.store.log_metric(exp["id"], "loss", round(loss, 4), epoch)
            self.store.log_metric(exp["id"], "accuracy", round(acc, 4), epoch)
            await step("tool_result", f"epoch {epoch}: loss={loss:.3f} acc={acc:.3f}", "", f"Epoch {epoch}/10 · acc {acc:.2f}",
                       pause=0.35, tool="Bash")
        self.store.update_experiment(exp["id"], {"status": "succeeded", "results": {"accuracy": round(acc, 4), "loss": round(loss, 4)}},
                                     actor="experimenter")
        return f"""# Experiment report: {exp['name']}

{DEMO_NOTE}

## Setup
Config: `{exp['config']}` · 10 epochs · seed 0

## Results
| metric | final |
|---|---|
| accuracy | {acc:.4f} |
| loss | {loss:.4f} |

## Analysis
The hypothesis is {'supported' if acc > 0.85 else 'not supported'} on this demo run. Repeat with more seeds.
"""

    async def _writer(self, spec, step, rng, topic, pid) -> str:
        reports = self.store.list_reports(pid, limit=5)
        await step("tool_use", "Panel · list reports", "", "Collecting reports", tool="mcp__research-panel__list_reports")
        await step("tool_use", "Write reports/drafts/draft.md", "", "Drafting the paper", tool="Write")
        refs = "\n".join(f"- {r['title']}" for r in reports) or "- (no reports yet)"
        return f"""# {topic.title()}: a careful look

{DEMO_NOTE}

## Abstract
We study {topic.lower()} and find that seed variance explains part of the reported gains.

## 1. Introduction
…

## 5. Results
See the experiment reports.

## Sources used
{refs}
"""

    async def _generic(self, spec, step, rng, topic, pid) -> str:
        await step("thinking", "Working on the task", activity="Working…")
        return f"# {spec.agent['name']}: {_task(spec)[:60]}\n\n{DEMO_NOTE}\n\nTask completed."
