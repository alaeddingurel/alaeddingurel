"""Request bodies for the HTTP API (responses are plain dicts from the store)."""
from __future__ import annotations

from typing import Any, Optional

from pydantic import BaseModel, Field


class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = ""
    question: str = ""
    color: str = "#8b5cf6"
    icon: str = "🧪"
    tags: list[str] = []
    workspace: Optional[str] = None


class ProjectPatch(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    question: Optional[str] = None
    status: Optional[str] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    tags: Optional[list[str]] = None


class IdeaIn(BaseModel):
    title: str = Field(min_length=1)
    body: str = ""
    status: str = "new"
    priority: int = 2
    tags: list[str] = []


class IdeaPatch(BaseModel):
    title: Optional[str] = None
    body: Optional[str] = None
    status: Optional[str] = None
    priority: Optional[int] = None
    tags: Optional[list[str]] = None


class ExperimentIn(BaseModel):
    name: str = Field(min_length=1)
    hypothesis: str = ""
    status: str = "planned"
    config: dict[str, Any] = {}
    idea_id: Optional[int] = None
    notes: str = ""
    code_path: str = ""


class ExperimentPatch(BaseModel):
    name: Optional[str] = None
    hypothesis: Optional[str] = None
    status: Optional[str] = None
    config: Optional[dict[str, Any]] = None
    results: Optional[dict[str, Any]] = None
    notes: Optional[str] = None
    code_path: Optional[str] = None
    idea_id: Optional[int] = None


class MetricIn(BaseModel):
    key: str
    value: float
    step: Optional[int] = None


class PaperIn(BaseModel):
    title: str = Field(min_length=1)
    authors: str = ""
    year: Optional[int] = None
    venue: str = ""
    url: str = ""
    summary: str = ""
    notes: str = ""
    status: str = "to_read"
    relevance: int = 3
    tags: list[str] = []


class PaperPatch(BaseModel):
    title: Optional[str] = None
    authors: Optional[str] = None
    year: Optional[int] = None
    venue: Optional[str] = None
    url: Optional[str] = None
    summary: Optional[str] = None
    notes: Optional[str] = None
    status: Optional[str] = None
    relevance: Optional[int] = None
    tags: Optional[list[str]] = None


class NoteIn(BaseModel):
    title: str = Field(min_length=1)
    body: str = ""
    pinned: bool = False


class NotePatch(BaseModel):
    title: Optional[str] = None
    body: Optional[str] = None
    pinned: Optional[bool] = None


class ReportIn(BaseModel):
    title: str = Field(min_length=1)
    content: str
    kind: str = "report"
    tags: list[str] = []


class ReportPatch(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    kind: Optional[str] = None
    tags: Optional[list[str]] = None
    pinned: Optional[bool] = None


class ContextRef(BaseModel):
    type: str
    id: int


class RunIn(BaseModel):
    agent_key: str
    prompt: str = Field(min_length=1)
    title: str = ""
    context: list[ContextRef] = []
    model: str = ""


class FollowUpIn(BaseModel):
    message: str = Field(min_length=1)


class AgentIn(BaseModel):
    key: Optional[str] = None
    name: str
    role: str
    description: str = ""
    system_prompt: str
    allowed_tools: list[str] = []
    model: str = ""
    effort: str = ""
    report_kind: str = "report"
    sprite: dict[str, Any] = {}
    color: str = "#8b5cf6"


class AgentPatch(BaseModel):
    name: Optional[str] = None
    role: Optional[str] = None
    description: Optional[str] = None
    system_prompt: Optional[str] = None
    allowed_tools: Optional[list[str]] = None
    model: Optional[str] = None
    effort: Optional[str] = None
    report_kind: Optional[str] = None
    sprite: Optional[dict[str, Any]] = None
    color: Optional[str] = None
    enabled: Optional[bool] = None


class StageIn(BaseModel):
    agent: str
    instruction: str
    approval: bool = False


class PipelineTemplateIn(BaseModel):
    key: Optional[str] = None
    name: str
    description: str = ""
    stages: list[StageIn]


class PipelineStartIn(BaseModel):
    template_key: str
    goal: str = Field(min_length=1)
    context: list[ContextRef] = []


class ApproveIn(BaseModel):
    feedback: str = ""


class ChangedIn(BaseModel):
    kind: str
    payload: dict[str, Any] = {}
