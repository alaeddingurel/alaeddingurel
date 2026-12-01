"""Agents, runs (with their step timeline) and pipelines."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends

from ..runner.manager import RunManager
from ..store import Store
from . import schemas as s
from .deps import get_manager, get_store

router = APIRouter(prefix="/api")
D = Depends(get_store)
M = Depends(get_manager)


# ------------------------------------------------------------------- agents
@router.get("/agents")
def list_agents(store: Store = D):
    agents = store.list_agents()
    stats = {r["agent_key"]: r for r in store.db.all(
        "SELECT agent_key, COUNT(*) AS runs, SUM(status='succeeded') AS ok, COALESCE(SUM(cost_usd),0) AS cost,"
        " SUM(status IN ('queued','running')) AS active FROM runs GROUP BY agent_key")}
    for a in agents:
        a["stats"] = stats.get(a["key"], {"runs": 0, "ok": 0, "cost": 0, "active": 0})
    return agents


@router.post("/agents", status_code=201)
def create_agent(body: s.AgentIn, store: Store = D):
    return store.create_agent(body.model_dump())


@router.patch("/agents/{key}")
def update_agent(key: str, body: s.AgentPatch, store: Store = D):
    return store.update_agent(key, body.model_dump(exclude_unset=True))


@router.post("/agents/{key}/reset")
def reset_agent(key: str, store: Store = D):
    return store.reset_agent(key)


@router.delete("/agents/{key}", status_code=204)
def delete_agent(key: str, store: Store = D):
    store.delete_agent(key)


# --------------------------------------------------------------------- runs
@router.get("/runs")
def all_runs(status: Optional[str] = None, agent: Optional[str] = None, limit: int = 100, store: Store = D):
    return store.list_runs(None, status=status, agent=agent, limit=limit)


@router.get("/projects/{pid}/runs")
def project_runs(pid: str, status: Optional[str] = None, agent: Optional[str] = None, limit: int = 200, store: Store = D):
    return store.list_runs(pid, status=status, agent=agent, limit=limit)


@router.post("/projects/{pid}/runs", status_code=201)
def start_run(pid: str, body: s.RunIn, manager: RunManager = M):
    return manager.submit(pid, body.agent_key, body.prompt, title=body.title,
                          context=[c.model_dump() for c in body.context], model=body.model)


@router.get("/runs/{run_id}")
def get_run(run_id: int, store: Store = D):
    run = store.get_run(run_id)
    run["events"] = store.list_run_events(run_id)
    run["children"] = store.db.all("SELECT id, title, status, created_at FROM runs WHERE parent_run_id = ? ORDER BY id", (run_id,))
    return run


@router.get("/runs/{run_id}/events")
def run_events(run_id: int, after: int = 0, store: Store = D):
    return store.list_run_events(run_id, after)


@router.post("/runs/{run_id}/cancel")
def cancel_run(run_id: int, manager: RunManager = M):
    return manager.cancel(run_id)


@router.post("/runs/{run_id}/retry", status_code=201)
def retry_run(run_id: int, manager: RunManager = M):
    return manager.retry(run_id)


@router.post("/runs/{run_id}/followup", status_code=201)
def follow_up(run_id: int, body: s.FollowUpIn, manager: RunManager = M):
    return manager.follow_up(run_id, body.message)


# ---------------------------------------------------------------- pipelines
@router.get("/pipelines")
def list_templates(store: Store = D):
    return store.list_pipeline_templates()


@router.post("/pipelines", status_code=201)
def save_template(body: s.PipelineTemplateIn, store: Store = D):
    return store.save_pipeline_template(body.key, body.name, body.description, [st.model_dump() for st in body.stages])


@router.delete("/pipelines/{key}", status_code=204)
def delete_template(key: str, store: Store = D):
    store.delete_pipeline_template(key)


@router.get("/projects/{pid}/pipeline-runs")
def project_pipeline_runs(pid: str, store: Store = D):
    return store.list_pipeline_runs(pid)


@router.post("/projects/{pid}/pipeline-runs", status_code=201)
def start_pipeline(pid: str, body: s.PipelineStartIn, manager: RunManager = M):
    return manager.start_pipeline(pid, body.template_key, body.goal, [c.model_dump() for c in body.context])


@router.get("/pipeline-runs/{prid}")
def get_pipeline_run(prid: int, store: Store = D):
    return store.get_pipeline_run(prid)


@router.post("/pipeline-runs/{prid}/approve")
def approve(prid: int, body: s.ApproveIn, manager: RunManager = M):
    return manager.approve_pipeline(prid, body.feedback)


@router.post("/pipeline-runs/{prid}/retry")
def retry_stage(prid: int, manager: RunManager = M):
    return manager.retry_pipeline_stage(prid)


@router.post("/pipeline-runs/{prid}/cancel")
def cancel_pipeline(prid: int, manager: RunManager = M):
    return manager.cancel_pipeline(prid)
