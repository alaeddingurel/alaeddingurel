"""Shared types for run backends."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class RunSpec:
    run_id: int
    project: dict[str, Any]
    agent: dict[str, Any]
    system_prompt: str
    prompt: str
    cwd: str
    allowed_tools: list[str] = field(default_factory=list)
    model: str = ""
    effort: str = ""
    resume_session: str = ""


@dataclass
class RunOutcome:
    ok: bool
    final_text: str = ""
    session_id: str = ""
    model: str = ""
    error: str = ""
    cost_usd: float = 0.0
    duration_ms: int = 0
    num_turns: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
