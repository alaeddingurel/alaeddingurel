"""Data-access layer: every read/write of panel state goes through here.

Used by the HTTP API, the run manager and the MCP server (a separate process),
so it must not depend on FastAPI or on the event loop. Changes are announced via
``Store.on_change`` which the web server wires to its live event bus.
"""
from __future__ import annotations

import re
import shutil
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

from .agents.pipelines import DEFAULT_PIPELINES
from .agents.roster import DEFAULT_AGENTS, default_agent
from .config import Config
from .db import Database, dumps

DEFAULT_SETTINGS: dict[str, Any] = {
    "runner": "auto",            # auto | claude | mock
    "claude_path": "claude",
    "default_model": "",          # empty = Claude Code's own default
    "default_effort": "",         # empty = default; low|medium|high|xhigh|max
    "permission_mode": "acceptEdits",
    "skip_permissions": False,    # --dangerously-skip-permissions (sandboxes only)
    "max_concurrent": 2,
    "max_budget_usd": 5.0,        # per run; 0 = unlimited
    "extra_args": "",
    "mock_speed": 1.0,
    "context_chars": 6000,        # chars of each referenced item inlined in prompts
}

IDEA_STATUSES = ["new", "exploring", "promising", "adopted", "rejected"]
EXPERIMENT_STATUSES = ["planned", "running", "succeeded", "failed", "abandoned"]
PAPER_STATUSES = ["to_read", "reading", "read", "key"]
PROJECT_STATUSES = ["active", "paused", "done", "archived"]
ACTIVE_RUN_STATUSES = ("queued", "running")

WORKSPACE_DIRS = ["literature", "plans", "code", "experiments", "reports", "notes"]


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug[:48] or "project"


class NotFound(LookupError):
    pass


class Store:
    def __init__(self, cfg: Config, db: Database | None = None):
        self.cfg = cfg
        self.db = db or Database(cfg.db_path)
        self.on_change: Callable[[str, dict[str, Any]], None] | None = None
        self.seed_defaults()

    # ------------------------------------------------------------------ util
    def _emit(self, kind: str, payload: dict[str, Any]) -> None:
        if self.on_change:
            try:
                self.on_change(kind, payload)
            except Exception:  # never let UI notifications break a write
                pass

    def log(self, project_id: str | None, kind: str, message: str, actor: str = "user", ref: dict | None = None) -> None:
        item = {"project_id": project_id, "ts": now(), "actor": actor, "kind": kind, "message": message, "ref": ref or {}}
        item["id"] = self.db.execute(
            "INSERT INTO activity(project_id, ts, actor, kind, message, ref) VALUES (?,?,?,?,?,?)",
            (project_id, item["ts"], actor, kind, message, dumps(item["ref"])),
        )
        self._emit("activity", item)

    def _update(self, table: str, key_col: str, key: Any, fields: dict[str, Any], allowed: set[str], json_cols: set[str] = frozenset()) -> None:
        sets, params = [], []
        for name, value in fields.items():
            if name not in allowed or value is None:
                continue
            sets.append(f"{name} = ?")
            params.append(dumps(value) if name in json_cols else value)
        if not sets:
            return
        if table in {"projects", "ideas", "experiments", "notes", "agents", "pipeline_templates"}:
            sets.append("updated_at = ?")
            params.append(now())
        params.append(key)
        self.db.execute(f"UPDATE {table} SET {', '.join(sets)} WHERE {key_col} = ?", params)

    # -------------------------------------------------------------- seeding
    def seed_defaults(self) -> None:
        for agent in DEFAULT_AGENTS:
            if not self.db.one("SELECT key FROM agents WHERE key = ?", (agent["key"],)):
                self._insert_agent(agent, builtin=True, sort=DEFAULT_AGENTS.index(agent))
        for tpl in DEFAULT_PIPELINES:
            if not self.db.one("SELECT key FROM pipeline_templates WHERE key = ?", (tpl["key"],)):
                self.db.execute(
                    "INSERT INTO pipeline_templates(key, name, description, stages, builtin, updated_at) VALUES (?,?,?,?,1,?)",
                    (tpl["key"], tpl["name"], tpl["description"], dumps(tpl["stages"]), now()),
                )

    # ------------------------------------------------------------- settings
    def get_settings(self) -> dict[str, Any]:
        import json

        out = dict(DEFAULT_SETTINGS)
        for row in self.db.all("SELECT key, value FROM settings"):
            try:
                out[row["key"]] = json.loads(row["value"])
            except Exception:
                out[row["key"]] = row["value"]
        return out

    def update_settings(self, values: dict[str, Any]) -> dict[str, Any]:
        for key, value in values.items():
            if key not in DEFAULT_SETTINGS:
                continue
            self.db.execute(
                "INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, dumps(value)),
            )
        settings = self.get_settings()
        self._emit("settings", {})
        return settings

    # ------------------------------------------------------------- projects
    def list_projects(self, include_archived: bool = True) -> list[dict]:
        sql = "SELECT * FROM projects"
        if not include_archived:
            sql += " WHERE status != 'archived'"
        return self.db.all(sql + " ORDER BY updated_at DESC")

    def get_project(self, pid: str) -> dict:
        project = self.db.one("SELECT * FROM projects WHERE id = ?", (pid,))
        if not project:
            raise NotFound(f"project {pid!r} not found")
        return project

    def create_project(self, name: str, description: str = "", question: str = "", color: str = "#8b5cf6",
                       icon: str = "🧪", tags: list[str] | None = None, workspace: str | None = None) -> dict:
        base = slugify(name)
        pid, n = base, 2
        while self.db.one("SELECT id FROM projects WHERE id = ?", (pid,)):
            pid, n = f"{base}-{n}", n + 1
        ws = Path(workspace).expanduser().resolve() if workspace else self.cfg.projects_dir / pid
        ts = now()
        self.db.execute(
            "INSERT INTO projects(id, name, description, question, status, color, icon, tags, workspace, created_at, updated_at)"
            " VALUES (?,?,?,?, 'active', ?,?,?,?,?,?)",
            (pid, name, description, question, color, icon, dumps(tags or []), str(ws), ts, ts),
        )
        project = self.get_project(pid)
        from .workspace import ensure_workspace

        ensure_workspace(project, self.cfg, {a["key"]: a for a in self.list_agents()})
        self.log(pid, "project", f"Project “{name}” created")
        self._emit("project", {"project_id": pid})
        return project

    def update_project(self, pid: str, fields: dict[str, Any]) -> dict:
        self.get_project(pid)
        self._update("projects", "id", pid, fields,
                     {"name", "description", "question", "status", "color", "icon", "tags"}, {"tags"})
        project = self.get_project(pid)
        try:
            from .workspace import write_claude_md

            write_claude_md(project)  # keep the workspace CLAUDE.md in sync
        except OSError:
            pass
        self._emit("project", {"project_id": pid})
        return project

    def touch_project(self, pid: str) -> None:
        self.db.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now(), pid))

    def delete_project(self, pid: str, delete_files: bool = False) -> None:
        project = self.get_project(pid)
        self.db.execute("DELETE FROM projects WHERE id = ?", (pid,))
        self.db.execute("DELETE FROM activity WHERE project_id = ?", (pid,))
        ws = Path(project["workspace"])
        if delete_files and ws.is_dir() and self.cfg.projects_dir in ws.parents:
            shutil.rmtree(ws, ignore_errors=True)
        self._emit("project", {"project_id": pid, "deleted": True})

    def project_stats(self, pid: str) -> dict[str, Any]:
        q = self.db.scalar
        by = lambda table: {r["status"]: r["n"] for r in self.db.all(
            f"SELECT status, COUNT(*) AS n FROM {table} WHERE project_id = ? GROUP BY status", (pid,))}
        runs = self.db.one(
            "SELECT COUNT(*) AS total, SUM(status='succeeded') AS ok, SUM(status='failed') AS failed,"
            " SUM(status IN ('queued','running')) AS active, COALESCE(SUM(cost_usd),0) AS cost,"
            " COALESCE(SUM(input_tokens),0) AS input_tokens, COALESCE(SUM(output_tokens),0) AS output_tokens"
            " FROM runs WHERE project_id = ?", (pid,))
        return {
            "ideas": by("ideas"),
            "experiments": by("experiments"),
            "papers": by("papers"),
            "reports": q("SELECT COUNT(*) FROM reports WHERE project_id = ?", (pid,)),
            "notes": q("SELECT COUNT(*) FROM notes WHERE project_id = ?", (pid,)),
            "runs": {k: (v or 0) for k, v in (runs or {}).items()},
            "last_activity": q("SELECT MAX(ts) FROM activity WHERE project_id = ?", (pid,)),
        }

    # ---------------------------------------------------------------- ideas
    def list_ideas(self, pid: str) -> list[dict]:
        return self.db.all("SELECT * FROM ideas WHERE project_id = ? ORDER BY priority, id DESC", (pid,))

    def get_idea(self, iid: int) -> dict:
        idea = self.db.one("SELECT * FROM ideas WHERE id = ?", (iid,))
        if not idea:
            raise NotFound(f"idea {iid} not found")
        return idea

    def create_idea(self, pid: str, title: str, body: str = "", status: str = "new", priority: int = 2,
                    tags: list[str] | None = None, source: str = "user") -> dict:
        self.get_project(pid)
        ts = now()
        iid = self.db.execute(
            "INSERT INTO ideas(project_id, title, body, status, priority, tags, source, created_at, updated_at)"
            " VALUES (?,?,?,?,?,?,?,?,?)",
            (pid, title, body, status if status in IDEA_STATUSES else "new", int(priority), dumps(tags or []), source, ts, ts),
        )
        self.log(pid, "idea", f"Idea added: {title}", actor=source, ref={"idea_id": iid})
        self.touch_project(pid)
        return self.get_idea(iid)

    def update_idea(self, iid: int, fields: dict[str, Any], actor: str = "user") -> dict:
        idea = self.get_idea(iid)
        if fields.get("status") and fields["status"] not in IDEA_STATUSES:
            raise ValueError(f"status must be one of {IDEA_STATUSES}")
        self._update("ideas", "id", iid, fields, {"title", "body", "status", "priority", "tags"}, {"tags"})
        if fields.get("status") and fields["status"] != idea["status"]:
            self.log(idea["project_id"], "idea", f"Idea “{idea['title']}” → {fields['status']}", actor=actor, ref={"idea_id": iid})
        self._emit("idea", {"project_id": idea["project_id"]})
        return self.get_idea(iid)

    def delete_idea(self, iid: int) -> None:
        idea = self.get_idea(iid)
        self.db.execute("DELETE FROM ideas WHERE id = ?", (iid,))
        self._emit("idea", {"project_id": idea["project_id"]})

    # ---------------------------------------------------------- experiments
    def list_experiments(self, pid: str) -> list[dict]:
        rows = self.db.all("SELECT * FROM experiments WHERE project_id = ? ORDER BY id DESC", (pid,))
        keys = self.db.all(
            "SELECT m.experiment_id, m.key, COUNT(*) AS n FROM metrics m JOIN experiments e ON e.id = m.experiment_id"
            " WHERE e.project_id = ? GROUP BY m.experiment_id, m.key", (pid,))
        by_exp: dict[int, list[str]] = {}
        for k in keys:
            by_exp.setdefault(k["experiment_id"], []).append(k["key"])
        for row in rows:
            row["metric_keys"] = sorted(by_exp.get(row["id"], []))
        return rows

    def get_experiment(self, eid: int) -> dict:
        exp = self.db.one("SELECT * FROM experiments WHERE id = ?", (eid,))
        if not exp:
            raise NotFound(f"experiment {eid} not found")
        exp["metric_keys"] = [r["key"] for r in self.db.all(
            "SELECT DISTINCT key FROM metrics WHERE experiment_id = ? ORDER BY key", (eid,))]
        return exp

    def create_experiment(self, pid: str, name: str, hypothesis: str = "", status: str = "planned",
                          config: dict | None = None, idea_id: int | None = None, notes: str = "",
                          code_path: str = "", source: str = "user") -> dict:
        self.get_project(pid)
        ts = now()
        eid = self.db.execute(
            "INSERT INTO experiments(project_id, idea_id, name, hypothesis, status, config, notes, code_path, source, created_at, updated_at)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (pid, idea_id, name, hypothesis, status if status in EXPERIMENT_STATUSES else "planned",
             dumps(config or {}), notes, code_path, source, ts, ts),
        )
        self.log(pid, "experiment", f"Experiment planned: {name}", actor=source, ref={"experiment_id": eid})
        self.touch_project(pid)
        return self.get_experiment(eid)

    def update_experiment(self, eid: int, fields: dict[str, Any], actor: str = "user") -> dict:
        exp = self.get_experiment(eid)
        if fields.get("status") and fields["status"] not in EXPERIMENT_STATUSES:
            raise ValueError(f"status must be one of {EXPERIMENT_STATUSES}")
        if isinstance(fields.get("results"), dict):
            fields = {**fields, "results": {**(exp.get("results") or {}), **fields["results"]}}
        self._update("experiments", "id", eid, fields,
                     {"name", "hypothesis", "status", "config", "results", "notes", "code_path", "idea_id"},
                     {"config", "results"})
        if fields.get("status") and fields["status"] != exp["status"]:
            self.log(exp["project_id"], "experiment", f"Experiment “{exp['name']}” → {fields['status']}",
                     actor=actor, ref={"experiment_id": eid})
        self._emit("experiment", {"project_id": exp["project_id"], "experiment_id": eid})
        return self.get_experiment(eid)

    def delete_experiment(self, eid: int) -> None:
        exp = self.get_experiment(eid)
        self.db.execute("DELETE FROM experiments WHERE id = ?", (eid,))
        self._emit("experiment", {"project_id": exp["project_id"]})

    def log_metric(self, eid: int, key: str, value: float, step: int | None = None) -> dict:
        exp = self.get_experiment(eid)
        if step is None:
            step = (self.db.scalar("SELECT MAX(step) FROM metrics WHERE experiment_id = ? AND key = ?", (eid, key)) or 0) + 1
        ts = now()
        mid = self.db.execute("INSERT INTO metrics(experiment_id, key, value, step, ts) VALUES (?,?,?,?,?)",
                              (eid, key, float(value), step, ts))
        self._emit("metric", {"project_id": exp["project_id"], "experiment_id": eid, "key": key, "value": value, "step": step})
        return {"id": mid, "experiment_id": eid, "key": key, "value": float(value), "step": step, "ts": ts}

    def get_metrics(self, eid: int, key: str | None = None) -> list[dict]:
        if key:
            return self.db.all("SELECT * FROM metrics WHERE experiment_id = ? AND key = ? ORDER BY step, id", (eid, key))
        return self.db.all("SELECT * FROM metrics WHERE experiment_id = ? ORDER BY key, step, id", (eid,))

    # --------------------------------------------------------------- papers
    def list_papers(self, pid: str) -> list[dict]:
        return self.db.all("SELECT * FROM papers WHERE project_id = ? ORDER BY relevance DESC, id DESC", (pid,))

    def get_paper(self, paper_id: int) -> dict:
        paper = self.db.one("SELECT * FROM papers WHERE id = ?", (paper_id,))
        if not paper:
            raise NotFound(f"paper {paper_id} not found")
        return paper

    def create_paper(self, pid: str, title: str, authors: str = "", year: int | None = None, venue: str = "",
                     url: str = "", summary: str = "", notes: str = "", status: str = "to_read",
                     relevance: int = 3, tags: list[str] | None = None, source: str = "user") -> dict:
        self.get_project(pid)
        existing = self.db.one("SELECT * FROM papers WHERE project_id = ? AND lower(title) = lower(?)", (pid, title.strip()))
        if existing:
            return existing
        paper_id = self.db.execute(
            "INSERT INTO papers(project_id, title, authors, year, venue, url, summary, notes, status, relevance, tags, source, created_at)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (pid, title.strip(), authors, year, venue, url, summary, notes,
             status if status in PAPER_STATUSES else "to_read", max(1, min(5, int(relevance))), dumps(tags or []), source, now()),
        )
        self.log(pid, "paper", f"Paper added: {title}", actor=source, ref={"paper_id": paper_id})
        self.touch_project(pid)
        return self.get_paper(paper_id)

    def update_paper(self, paper_id: int, fields: dict[str, Any]) -> dict:
        paper = self.get_paper(paper_id)
        self._update("papers", "id", paper_id, fields,
                     {"title", "authors", "year", "venue", "url", "summary", "notes", "status", "relevance", "tags"}, {"tags"})
        self._emit("paper", {"project_id": paper["project_id"]})
        return self.get_paper(paper_id)

    def delete_paper(self, paper_id: int) -> None:
        paper = self.get_paper(paper_id)
        self.db.execute("DELETE FROM papers WHERE id = ?", (paper_id,))
        self._emit("paper", {"project_id": paper["project_id"]})

    # ---------------------------------------------------------------- notes
    def list_notes(self, pid: str) -> list[dict]:
        return self.db.all("SELECT * FROM notes WHERE project_id = ? ORDER BY pinned DESC, updated_at DESC", (pid,))

    def get_note(self, nid: int) -> dict:
        note = self.db.one("SELECT * FROM notes WHERE id = ?", (nid,))
        if not note:
            raise NotFound(f"note {nid} not found")
        return note

    def create_note(self, pid: str, title: str, body: str = "", pinned: bool = False, actor: str = "user") -> dict:
        self.get_project(pid)
        ts = now()
        nid = self.db.execute("INSERT INTO notes(project_id, title, body, pinned, created_at, updated_at) VALUES (?,?,?,?,?,?)",
                              (pid, title, body, int(pinned), ts, ts))
        self.log(pid, "note", f"Note: {title}", actor=actor, ref={"note_id": nid})
        return self.get_note(nid)

    def update_note(self, nid: int, fields: dict[str, Any]) -> dict:
        note = self.get_note(nid)
        if "pinned" in fields and fields["pinned"] is not None:
            fields = {**fields, "pinned": int(bool(fields["pinned"]))}
        self._update("notes", "id", nid, fields, {"title", "body", "pinned"})
        self._emit("note", {"project_id": note["project_id"]})
        return self.get_note(nid)

    def delete_note(self, nid: int) -> None:
        note = self.get_note(nid)
        self.db.execute("DELETE FROM notes WHERE id = ?", (nid,))
        self._emit("note", {"project_id": note["project_id"]})

    # -------------------------------------------------------------- reports
    def list_reports(self, pid: str | None = None, agent: str | None = None, kind: str | None = None,
                     q: str | None = None, limit: int = 200) -> list[dict]:
        sql = ("SELECT id, project_id, run_id, agent_key, kind, title, file_path, tags, pinned, created_at,"
               " substr(content, 1, 400) AS excerpt, length(content) AS size FROM reports WHERE 1=1")
        params: list[Any] = []
        if pid:
            sql += " AND project_id = ?"; params.append(pid)
        if agent:
            sql += " AND agent_key = ?"; params.append(agent)
        if kind:
            sql += " AND kind = ?"; params.append(kind)
        if q:
            sql += " AND (title LIKE ? OR content LIKE ?)"; params += [f"%{q}%", f"%{q}%"]
        sql += " ORDER BY pinned DESC, id DESC LIMIT ?"
        params.append(limit)
        return self.db.all(sql, params)

    def get_report(self, rid: int) -> dict:
        report = self.db.one("SELECT * FROM reports WHERE id = ?", (rid,))
        if not report:
            raise NotFound(f"report {rid} not found")
        return report

    def create_report(self, pid: str, title: str, content: str, agent_key: str = "user", kind: str = "report",
                      run_id: int | None = None, tags: list[str] | None = None) -> dict:
        project = self.get_project(pid)
        ts = now()
        rid = self.db.execute(
            "INSERT INTO reports(project_id, run_id, agent_key, kind, title, content, tags, created_at) VALUES (?,?,?,?,?,?,?,?)",
            (pid, run_id, agent_key, kind, title, content, dumps(tags or []), ts),
        )
        from .workspace import write_report_file

        path = write_report_file(project, rid, agent_key, title, content, ts)
        if path:
            self.db.execute("UPDATE reports SET file_path = ? WHERE id = ?", (str(path), rid))
        self.log(pid, "report", f"Report: {title}", actor=agent_key, ref={"report_id": rid, "run_id": run_id})
        self.touch_project(pid)
        return self.get_report(rid)

    def update_report(self, rid: int, fields: dict[str, Any]) -> dict:
        report = self.get_report(rid)
        if "pinned" in fields and fields["pinned"] is not None:
            fields = {**fields, "pinned": int(bool(fields["pinned"]))}
        self._update("reports", "id", rid, fields, {"title", "content", "kind", "tags", "pinned"}, {"tags"})
        self._emit("report", {"project_id": report["project_id"]})
        return self.get_report(rid)

    def delete_report(self, rid: int) -> None:
        report = self.get_report(rid)
        self.db.execute("DELETE FROM reports WHERE id = ?", (rid,))
        self.db.execute("UPDATE runs SET report_id = NULL WHERE report_id = ?", (rid,))
        self._emit("report", {"project_id": report["project_id"]})

    # --------------------------------------------------------------- agents
    def _insert_agent(self, agent: dict, builtin: bool, sort: int = 100) -> None:
        self.db.execute(
            "INSERT INTO agents(key, name, role, description, system_prompt, allowed_tools, model, effort, report_kind,"
            " sprite, color, enabled, builtin, sort, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?,?,?)",
            (agent["key"], agent["name"], agent["role"], agent.get("description", ""), agent["system_prompt"],
             dumps(agent.get("allowed_tools", [])), agent.get("model", ""), agent.get("effort", ""),
             agent.get("report_kind", "report"), dumps(agent.get("sprite", {})), agent.get("color", "#8b5cf6"),
             int(builtin), sort, now()),
        )

    def list_agents(self) -> list[dict]:
        return self.db.all("SELECT * FROM agents ORDER BY sort, name")

    def get_agent(self, key: str) -> dict:
        agent = self.db.one("SELECT * FROM agents WHERE key = ?", (key,))
        if not agent:
            raise NotFound(f"agent {key!r} not found")
        return agent

    def create_agent(self, data: dict) -> dict:
        key = slugify(data.get("key") or data["name"]).replace("-", "_")
        if self.db.one("SELECT key FROM agents WHERE key = ?", (key,)):
            raise ValueError(f"agent {key!r} already exists")
        self._insert_agent({**data, "key": key}, builtin=False)
        self._emit("agent", {})
        return self.get_agent(key)

    def update_agent(self, key: str, fields: dict[str, Any]) -> dict:
        self.get_agent(key)
        if "enabled" in fields and fields["enabled"] is not None:
            fields = {**fields, "enabled": int(bool(fields["enabled"]))}
        self._update("agents", "key", key, fields,
                     {"name", "role", "description", "system_prompt", "allowed_tools", "model", "effort",
                      "report_kind", "sprite", "color", "enabled"}, {"allowed_tools", "sprite"})
        self._emit("agent", {})
        return self.get_agent(key)

    def reset_agent(self, key: str) -> dict:
        default = default_agent(key)
        if not default:
            raise ValueError("only built-in agents can be reset")
        self.db.execute("DELETE FROM agents WHERE key = ?", (key,))
        self._insert_agent(default, builtin=True, sort=DEFAULT_AGENTS.index(default))
        self._emit("agent", {})
        return self.get_agent(key)

    def delete_agent(self, key: str) -> None:
        agent = self.get_agent(key)
        if agent["builtin"]:
            raise ValueError("built-in agents can be disabled but not deleted")
        self.db.execute("DELETE FROM agents WHERE key = ?", (key,))
        self._emit("agent", {})

    # ------------------------------------------------------------ pipelines
    def list_pipeline_templates(self) -> list[dict]:
        return self.db.all("SELECT * FROM pipeline_templates ORDER BY builtin DESC, name")

    def get_pipeline_template(self, key: str) -> dict:
        tpl = self.db.one("SELECT * FROM pipeline_templates WHERE key = ?", (key,))
        if not tpl:
            raise NotFound(f"pipeline template {key!r} not found")
        return tpl

    def save_pipeline_template(self, key: str | None, name: str, description: str, stages: list[dict]) -> dict:
        if not stages:
            raise ValueError("a pipeline needs at least one stage")
        for stage in stages:
            self.get_agent(stage["agent"])
        key = key or slugify(name).replace("-", "_")
        if self.db.one("SELECT key FROM pipeline_templates WHERE key = ?", (key,)):
            self._update("pipeline_templates", "key", key, {"name": name, "description": description, "stages": stages},
                         {"name", "description", "stages"}, {"stages"})
        else:
            self.db.execute(
                "INSERT INTO pipeline_templates(key, name, description, stages, builtin, updated_at) VALUES (?,?,?,?,0,?)",
                (key, name, description, dumps(stages), now()))
        self._emit("pipeline_template", {})
        return self.get_pipeline_template(key)

    def delete_pipeline_template(self, key: str) -> None:
        self.get_pipeline_template(key)
        self.db.execute("DELETE FROM pipeline_templates WHERE key = ?", (key,))
        self._emit("pipeline_template", {})

    def list_pipeline_runs(self, pid: str | None = None, active_only: bool = False) -> list[dict]:
        sql, params = "SELECT * FROM pipeline_runs WHERE 1=1", []
        if pid:
            sql += " AND project_id = ?"; params.append(pid)
        if active_only:
            sql += " AND status IN ('running', 'waiting_approval')"
        return self.db.all(sql + " ORDER BY id DESC", params)

    def get_pipeline_run(self, prid: int) -> dict:
        pr = self.db.one("SELECT * FROM pipeline_runs WHERE id = ?", (prid,))
        if not pr:
            raise NotFound(f"pipeline run {prid} not found")
        return pr

    def update_pipeline_run(self, prid: int, **fields: Any) -> dict:
        pr = self.get_pipeline_run(prid)
        self._update("pipeline_runs", "id", prid, fields, {"status", "current_stage", "stages", "finished_at"}, {"stages"})
        self._emit("pipeline", {"project_id": pr["project_id"], "pipeline_run_id": prid})
        return self.get_pipeline_run(prid)

    # ----------------------------------------------------------------- runs
    def list_runs(self, pid: str | None = None, status: str | None = None, agent: str | None = None,
                  limit: int = 100) -> list[dict]:
        sql = "SELECT * FROM runs WHERE 1=1"
        params: list[Any] = []
        if pid:
            sql += " AND project_id = ?"; params.append(pid)
        if status == "active":
            sql += " AND status IN ('queued', 'running')"
        elif status:
            sql += " AND status = ?"; params.append(status)
        if agent:
            sql += " AND agent_key = ?"; params.append(agent)
        sql += " ORDER BY id DESC LIMIT ?"
        params.append(limit)
        return self.db.all(sql, params)

    def get_run(self, run_id: int) -> dict:
        run = self.db.one("SELECT * FROM runs WHERE id = ?", (run_id,))
        if not run:
            raise NotFound(f"run {run_id} not found")
        return run

    def create_run(self, pid: str, agent_key: str, prompt: str, title: str = "", context: list[dict] | None = None,
                   model: str = "", parent_run_id: int | None = None, session_id: str = "",
                   pipeline_run_id: int | None = None, stage_index: int | None = None) -> dict:
        self.get_project(pid)
        agent = self.get_agent(agent_key)
        title = title or (prompt.strip().splitlines() or [agent["role"]])[0][:120]
        run_id = self.db.execute(
            "INSERT INTO runs(project_id, agent_key, title, prompt, status, model, session_id, parent_run_id,"
            " pipeline_run_id, stage_index, context, created_at) VALUES (?,?,?,?, 'queued', ?,?,?,?,?,?,?)",
            (pid, agent_key, title, prompt, model, session_id, parent_run_id, pipeline_run_id, stage_index,
             dumps(context or []), now()),
        )
        self.log(pid, "run", f"got a task: {title}", actor=agent_key, ref={"run_id": run_id})
        self._emit("run", {"project_id": pid, "run_id": run_id})
        return self.get_run(run_id)

    def update_run(self, run_id: int, **fields: Any) -> dict:
        self._update("runs", "id", run_id, fields,
                     {"status", "backend", "model", "session_id", "activity", "cost_usd", "input_tokens", "output_tokens",
                      "num_turns", "duration_ms", "error", "report_id", "started_at", "finished_at"})
        run = self.get_run(run_id)
        self._emit("run", {"project_id": run["project_id"], "run_id": run_id, "status": run["status"], "activity": run["activity"]})
        return run

    def add_run_event(self, run_id: int, kind: str, title: str = "", body: str = "", data: dict | None = None,
                      project_id: str | None = None) -> dict:
        ts = now()
        with self.db.tx() as conn:
            seq = (conn.execute("SELECT MAX(seq) FROM run_events WHERE run_id = ?", (run_id,)).fetchone()[0] or 0) + 1
            cur = conn.execute("INSERT INTO run_events(run_id, seq, ts, kind, title, body, data) VALUES (?,?,?,?,?,?,?)",
                               (run_id, seq, ts, kind, title, body, dumps(data or {})))
        event = {"id": cur.lastrowid, "run_id": run_id, "seq": seq, "ts": ts, "kind": kind, "title": title, "body": body,
                 "data": data or {}}
        self._emit("run_event", {"project_id": project_id, **event})
        return event

    def list_run_events(self, run_id: int, after_seq: int = 0) -> list[dict]:
        return self.db.all("SELECT * FROM run_events WHERE run_id = ? AND seq > ? ORDER BY seq", (run_id, after_seq))

    def fail_orphaned_runs(self) -> int:
        """Runs left 'running' by a previous server process can never finish."""
        rows = self.db.all("SELECT id FROM runs WHERE status = 'running'")
        for row in rows:
            self.update_run(row["id"], status="failed", error="Server restarted while the run was in progress.", finished_at=now())
        return len(rows)

    # ------------------------------------------------------------- activity
    def list_activity(self, pid: str | None = None, limit: int = 50) -> list[dict]:
        if pid:
            return self.db.all("SELECT * FROM activity WHERE project_id = ? ORDER BY id DESC LIMIT ?", (pid, limit))
        return self.db.all("SELECT * FROM activity ORDER BY id DESC LIMIT ?", (limit,))

    # --------------------------------------------------------------- search
    def search(self, q: str, pid: str | None = None, limit: int = 30) -> list[dict]:
        like = f"%{q}%"
        scope, params = ("AND project_id = ?", [pid]) if pid else ("", [])
        out: list[dict] = []
        specs = [
            ("report", "SELECT id, project_id, title, substr(content,1,200) AS snippet FROM reports WHERE (title LIKE ? OR content LIKE ?) "),
            ("idea", "SELECT id, project_id, title, substr(body,1,200) AS snippet FROM ideas WHERE (title LIKE ? OR body LIKE ?) "),
            ("experiment", "SELECT id, project_id, name AS title, substr(hypothesis,1,200) AS snippet FROM experiments WHERE (name LIKE ? OR hypothesis LIKE ?) "),
            ("paper", "SELECT id, project_id, title, substr(summary,1,200) AS snippet FROM papers WHERE (title LIKE ? OR summary LIKE ?) "),
            ("note", "SELECT id, project_id, title, substr(body,1,200) AS snippet FROM notes WHERE (title LIKE ? OR body LIKE ?) "),
        ]
        for kind, sql in specs:
            for row in self.db.all(sql + scope + " ORDER BY id DESC LIMIT ?", [like, like, *params, limit]):
                out.append({"type": kind, **row})
        return out[:limit * 2]

    def overview(self) -> dict[str, Any]:
        projects = []
        for p in self.list_projects():
            p["stats"] = self.project_stats(p["id"])
            p["active_runs"] = self.list_runs(p["id"], status="active", limit=10)
            projects.append(p)
        totals = self.db.one(
            "SELECT COUNT(*) AS runs, COALESCE(SUM(cost_usd),0) AS cost, SUM(status IN ('queued','running')) AS active FROM runs")
        return {
            "projects": projects,
            "totals": {
                "projects": len(projects),
                "runs": totals["runs"] or 0,
                "cost": totals["cost"] or 0,
                "active_runs": totals["active"] or 0,
                "reports": self.db.scalar("SELECT COUNT(*) FROM reports") or 0,
                "reports_7d": self.db.scalar("SELECT COUNT(*) FROM reports WHERE created_at >= strftime('%Y-%m-%dT%H:%M:%S', 'now', '-7 days')") or 0,
                "experiments_running": self.db.scalar("SELECT COUNT(*) FROM experiments WHERE status = 'running'") or 0,
            },
            "activity": self.list_activity(limit=30),
        }
