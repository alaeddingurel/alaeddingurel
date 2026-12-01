"""Built-in pipeline templates: ordered stages, each run by one agent.

A stage with ``approval: true`` pauses the pipeline after it finishes until a
human clicks "Approve & continue" in the panel (human-in-the-loop gate).
"""
from __future__ import annotations

DEFAULT_PIPELINES: list[dict] = [
    {
        "key": "full_cycle",
        "name": "Full research cycle",
        "description": "Literature → ideas → plan (approval) → plan review → code → experiments → results review → draft.",
        "stages": [
            {"agent": "scout", "instruction": "Survey the literature for the goal and register the key papers.", "approval": False},
            {"agent": "ideator", "instruction": "Propose and score research ideas that fill the gaps found in the literature review.", "approval": False},
            {"agent": "planner", "instruction": "Write a concrete research plan for the top-ranked idea and register the planned experiments.", "approval": True},
            {"agent": "critic", "instruction": "Review the research plan. Focus on hypotheses, baselines, metrics and feasibility.", "approval": False},
            {"agent": "engineer", "instruction": "Implement the code for the planned experiments, addressing the reviewer's major issues.", "approval": True},
            {"agent": "experimenter", "instruction": "Run the planned experiments, log metrics and analyse the results.", "approval": False},
            {"agent": "critic", "instruction": "Review the experiment results and their analysis.", "approval": False},
            {"agent": "writer", "instruction": "Write a paper-style draft of the whole study.", "approval": False},
        ],
    },
    {
        "key": "lit_ideas",
        "name": "Literature → ideas",
        "description": "Survey the field, brainstorm ideas and get them critiqued.",
        "stages": [
            {"agent": "scout", "instruction": "Survey the literature for the goal and register the key papers.", "approval": False},
            {"agent": "ideator", "instruction": "Propose and score research ideas based on the literature review.", "approval": False},
            {"agent": "critic", "instruction": "Critique the proposed ideas: novelty, feasibility, risks. Rank them.", "approval": False},
        ],
    },
    {
        "key": "plan_review",
        "name": "Plan & critique",
        "description": "Plan a study for the goal, then have it reviewed.",
        "stages": [
            {"agent": "planner", "instruction": "Write a concrete research plan for the goal and register the planned experiments.", "approval": False},
            {"agent": "critic", "instruction": "Review the research plan.", "approval": False},
        ],
    },
    {
        "key": "build_run",
        "name": "Build & run",
        "description": "Implement, run and review an experiment.",
        "stages": [
            {"agent": "engineer", "instruction": "Implement the code needed for the goal.", "approval": True},
            {"agent": "experimenter", "instruction": "Run the experiments, log metrics and analyse the results.", "approval": False},
            {"agent": "critic", "instruction": "Review the code and the results.", "approval": False},
        ],
    },
    {
        "key": "write_up",
        "name": "Write-up",
        "description": "Draft a paper or progress report, then review it.",
        "stages": [
            {"agent": "writer", "instruction": "Write a draft for the goal using everything in the project.", "approval": False},
            {"agent": "critic", "instruction": "Review the draft as a conference reviewer.", "approval": False},
        ],
    },
]
