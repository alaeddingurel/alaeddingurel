"""Seed a demo project so the panel has something to show on first launch."""
from __future__ import annotations

import math
import random

from .store import Store

DEMO_REPORT = """# Literature review: robustness of LLM evaluation

> _Seeded demo content. Run the Lit Scout to produce a real review._

## Key papers
| Paper | Year | Contribution | Relevance |
|---|---|---|---|
| Holistic Evaluation of Language Models | 2022 | Broad multi-metric benchmark | 5/5 |
| Benchmark contamination studies | 2024 | Measures train/test leakage | 4/5 |

## Open problems and gaps
- Variance across seeds and prompts is rarely reported.
- Contamination makes leaderboard gains hard to interpret.

## Opportunities for this project
- A multi-seed, contamination-aware re-evaluation of popular claims.
"""


def seed_demo(store: Store) -> dict:
    project = store.create_project(
        "Demo: Robust LLM evaluation",
        description="Seeded example project. Explore the tabs, then launch agents from the Lab.",
        question="How much of reported LLM benchmark progress survives multi-seed, contamination-aware evaluation?",
        color="#8b5cf6", icon="🔬", tags=["demo", "evaluation", "nlp"],
    )
    pid = project["id"]
    for title, body, status, prio in [
        ("Multi-seed robustness audit", "Re-run top baselines with 5 seeds; report mean ± std.", "promising", 1),
        ("Contamination-aware split", "Build a post-cutoff held-out split to measure leakage.", "exploring", 1),
        ("Prompt sensitivity index", "Quantify score change under paraphrased prompts.", "new", 2),
        ("Cheap proxy metric", "Find a 5-minute metric that predicts the full benchmark.", "new", 3),
        ("Leaderboard re-ranking", "Re-rank a public leaderboard with confidence intervals.", "rejected", 3),
    ]:
        store.create_idea(pid, title, body, status=status, priority=prio, tags=["demo"])
    for title, year, url, rel in [
        ("Holistic Evaluation of Language Models", 2022, "https://arxiv.org/abs/2211.09110", 5),
        ("Proving Test Set Contamination in Black Box Language Models", 2023, "https://arxiv.org/abs/2310.17623", 4),
        ("Quantifying Language Models' Sensitivity to Spurious Features in Prompt Design", 2023, "https://arxiv.org/abs/2310.11324", 4),
    ]:
        store.create_paper(pid, title, year=year, url=url, relevance=rel, status="read",
                           summary="Seeded demo entry.", venue="arXiv")
    rng = random.Random(7)
    for name, hyp, status, final in [
        ("baseline-reproduction", "Published baselines reproduce within 1 point.", "succeeded", 0.84),
        ("seed-variance", "Seed variance exceeds reported gaps between methods.", "running", 0.79),
        ("contamination-check", "Scores drop on post-cutoff data.", "planned", None),
    ]:
        exp = store.create_experiment(pid, name, hypothesis=hyp, status=status, config={"seeds": 5, "model": "demo-7b"})
        if final is None:
            continue
        steps = 20 if status == "succeeded" else 12
        for step in range(1, steps + 1):
            store.log_metric(exp["id"], "loss", round(1.1 * math.exp(-step / 6) + rng.uniform(0, 0.04), 4), step)
            store.log_metric(exp["id"], "accuracy", round(final - 0.2 * math.exp(-step / 5) + rng.uniform(-0.01, 0.01), 4), step)
        if status == "succeeded":
            store.update_experiment(exp["id"], {"results": {"accuracy": final, "accuracy_std": 0.012}})
    store.create_note(pid, "Kick-off", "Goal for this month: finish the multi-seed audit and write a workshop paper.", pinned=True)
    store.create_report(pid, "Literature review: robustness of LLM evaluation", DEMO_REPORT, agent_key="scout",
                        kind="literature_review")
    return store.get_project(pid)
