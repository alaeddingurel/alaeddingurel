"""Projects and everything stored inside them: ideas, experiments, papers, notes, reports."""
from __future__ import annotations

import io
import json
import zipfile
from typing import Optional

from fastapi import APIRouter, Depends, Response

from ..integration import open_path
from ..store import Store
from ..workspace import ensure_workspace
from . import schemas as s
from .deps import get_store

router = APIRouter(prefix="/api")
D = Depends(get_store)


# ----------------------------------------------------------------- projects
@router.get("/projects")
def list_projects(store: Store = D):
    out = []
    for p in store.list_projects():
        p["stats"] = store.project_stats(p["id"])
        out.append(p)
    return out


@router.post("/projects", status_code=201)
def create_project(body: s.ProjectIn, store: Store = D):
    return store.create_project(**body.model_dump())


@router.get("/projects/{pid}")
def get_project(pid: str, store: Store = D):
    project = store.get_project(pid)
    project["stats"] = store.project_stats(pid)
    return project


@router.patch("/projects/{pid}")
def update_project(pid: str, body: s.ProjectPatch, store: Store = D):
    return store.update_project(pid, body.model_dump(exclude_unset=True))


@router.delete("/projects/{pid}", status_code=204)
def delete_project(pid: str, delete_files: bool = False, store: Store = D):
    store.delete_project(pid, delete_files=delete_files)


@router.get("/projects/{pid}/monitor")
def monitor(pid: str, store: Store = D):
    """Everything the Monitor dashboard needs in one request."""
    project = store.get_project(pid)
    experiments = store.list_experiments(pid)
    series = {}
    for exp in experiments[:12]:
        if exp["metric_keys"]:
            series[exp["id"]] = {k: [{"step": m["step"], "value": m["value"]} for m in store.get_metrics(exp["id"], k)]
                                 for k in exp["metric_keys"][:4]}
    cost_by_agent = store.db.all(
        "SELECT agent_key, COUNT(*) AS runs, COALESCE(SUM(cost_usd),0) AS cost, SUM(status='succeeded') AS ok"
        " FROM runs WHERE project_id = ? GROUP BY agent_key ORDER BY cost DESC", (pid,))
    daily = store.db.all(
        "SELECT substr(ts,1,10) AS day, COUNT(*) AS n FROM activity WHERE project_id = ?"
        " AND ts >= strftime('%Y-%m-%dT%H:%M:%S','now','-30 days') GROUP BY day ORDER BY day", (pid,))
    return {
        "project": project,
        "stats": store.project_stats(pid),
        "active_runs": store.list_runs(pid, status="active", limit=20),
        "recent_runs": store.list_runs(pid, limit=8),
        "experiments": experiments,
        "series": series,
        "reports": store.list_reports(pid, limit=6),
        "pipelines": store.list_pipeline_runs(pid)[:5],
        "activity": store.list_activity(pid, limit=40),
        "cost_by_agent": cost_by_agent,
        "daily_activity": daily,
    }


@router.get("/projects/{pid}/activity")
def activity(pid: str, limit: int = 100, store: Store = D):
    return store.list_activity(pid, limit=limit)


@router.post("/projects/{pid}/workspace/sync")
def sync_workspace(pid: str, store: Store = D):
    project = store.get_project(pid)
    path = ensure_workspace(project, store.cfg, {a["key"]: a for a in store.list_agents()})
    return {"workspace": str(path), "message": "CLAUDE.md, .mcp.json and slash commands regenerated"}


@router.post("/projects/{pid}/open")
def open_workspace(pid: str, app: str = "folder", store: Store = D):
    project = store.get_project(pid)
    try:
        return {"message": open_path(project["workspace"], app)}
    except (RuntimeError, OSError) as exc:
        raise ValueError(str(exc)) from exc


@router.get("/projects/{pid}/export")
def export_project(pid: str, store: Store = D):
    project = store.get_project(pid)
    data = {
        "project": project,
        "ideas": store.list_ideas(pid),
        "experiments": [{**e, "metrics": store.get_metrics(e["id"])} for e in store.list_experiments(pid)],
        "papers": store.list_papers(pid),
        "notes": store.list_notes(pid),
        "reports": [store.get_report(r["id"]) for r in store.list_reports(pid, limit=10_000)],
        "runs": store.list_runs(pid, limit=10_000),
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("project.json", json.dumps(data, indent=2, default=str))
        for r in data["reports"]:
            zf.writestr(f"reports/{r['id']:04d}-{r['agent_key']}.md", r["content"])
        for n in data["notes"]:
            zf.writestr(f"notes/{n['id']:04d}.md", f"# {n['title']}\n\n{n['body']}")
    return Response(buf.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{pid}-export.zip"'})


# -------------------------------------------------------------------- ideas
@router.get("/projects/{pid}/ideas")
def list_ideas(pid: str, store: Store = D):
    return store.list_ideas(pid)


@router.post("/projects/{pid}/ideas", status_code=201)
def create_idea(pid: str, body: s.IdeaIn, store: Store = D):
    return store.create_idea(pid, **body.model_dump())


@router.patch("/ideas/{iid}")
def update_idea(iid: int, body: s.IdeaPatch, store: Store = D):
    return store.update_idea(iid, body.model_dump(exclude_unset=True))


@router.delete("/ideas/{iid}", status_code=204)
def delete_idea(iid: int, store: Store = D):
    store.delete_idea(iid)


# -------------------------------------------------------------- experiments
@router.get("/projects/{pid}/experiments")
def list_experiments(pid: str, store: Store = D):
    return store.list_experiments(pid)


@router.post("/projects/{pid}/experiments", status_code=201)
def create_experiment(pid: str, body: s.ExperimentIn, store: Store = D):
    return store.create_experiment(pid, **body.model_dump())


@router.get("/experiments/{eid}")
def get_experiment(eid: int, store: Store = D):
    exp = store.get_experiment(eid)
    exp["metrics"] = store.get_metrics(eid)
    exp["runs"] = store.db.all(
        "SELECT id, agent_key, title, status, created_at FROM runs WHERE project_id = ? AND (prompt LIKE ? OR context LIKE ?)"
        " ORDER BY id DESC LIMIT 20",
        (exp["project_id"], f"%experiment #{eid}%", f'%"id": {eid}, "type": "experiment"%'))
    return exp


@router.patch("/experiments/{eid}")
def update_experiment(eid: int, body: s.ExperimentPatch, store: Store = D):
    return store.update_experiment(eid, body.model_dump(exclude_unset=True))


@router.delete("/experiments/{eid}", status_code=204)
def delete_experiment(eid: int, store: Store = D):
    store.delete_experiment(eid)


@router.post("/experiments/{eid}/metrics", status_code=201)
def log_metric(eid: int, body: s.MetricIn, store: Store = D):
    return store.log_metric(eid, body.key, body.value, body.step)


@router.get("/experiments/{eid}/metrics")
def get_metrics(eid: int, key: Optional[str] = None, store: Store = D):
    return store.get_metrics(eid, key)


# ------------------------------------------------------------------- papers
@router.get("/projects/{pid}/papers")
def list_papers(pid: str, store: Store = D):
    return store.list_papers(pid)


@router.post("/projects/{pid}/papers", status_code=201)
def create_paper(pid: str, body: s.PaperIn, store: Store = D):
    return store.create_paper(pid, **body.model_dump())


@router.patch("/papers/{paper_id}")
def update_paper(paper_id: int, body: s.PaperPatch, store: Store = D):
    return store.update_paper(paper_id, body.model_dump(exclude_unset=True))


@router.delete("/papers/{paper_id}", status_code=204)
def delete_paper(paper_id: int, store: Store = D):
    store.delete_paper(paper_id)


# -------------------------------------------------------------------- notes
@router.get("/projects/{pid}/notes")
def list_notes(pid: str, store: Store = D):
    return store.list_notes(pid)


@router.post("/projects/{pid}/notes", status_code=201)
def create_note(pid: str, body: s.NoteIn, store: Store = D):
    return store.create_note(pid, **body.model_dump())


@router.patch("/notes/{nid}")
def update_note(nid: int, body: s.NotePatch, store: Store = D):
    return store.update_note(nid, body.model_dump(exclude_unset=True))


@router.delete("/notes/{nid}", status_code=204)
def delete_note(nid: int, store: Store = D):
    store.delete_note(nid)


# ------------------------------------------------------------------ reports
@router.get("/reports")
def all_reports(agent: Optional[str] = None, kind: Optional[str] = None, q: Optional[str] = None, store: Store = D):
    return store.list_reports(None, agent=agent, kind=kind, q=q)


@router.get("/projects/{pid}/reports")
def list_reports(pid: str, agent: Optional[str] = None, kind: Optional[str] = None, q: Optional[str] = None,
                 store: Store = D):
    return store.list_reports(pid, agent=agent, kind=kind, q=q)


@router.post("/projects/{pid}/reports", status_code=201)
def create_report(pid: str, body: s.ReportIn, store: Store = D):
    return store.create_report(pid, body.title, body.content, kind=body.kind, tags=body.tags)


@router.get("/reports/{rid}")
def get_report(rid: int, store: Store = D):
    return store.get_report(rid)


@router.get("/reports/{rid}/download")
def download_report(rid: int, store: Store = D):
    r = store.get_report(rid)
    return Response(r["content"], media_type="text/markdown",
                    headers={"Content-Disposition": f'attachment; filename="report-{rid}.md"'})


@router.patch("/reports/{rid}")
def update_report(rid: int, body: s.ReportPatch, store: Store = D):
    return store.update_report(rid, body.model_dump(exclude_unset=True))


@router.delete("/reports/{rid}", status_code=204)
def delete_report(rid: int, store: Store = D):
    store.delete_report(rid)


# ------------------------------------------------------------------- search
@router.get("/search")
def search(q: str, project_id: Optional[str] = None, store: Store = D):
    return store.search(q, project_id) if q.strip() else []
