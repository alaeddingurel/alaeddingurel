"""A dependency-free MCP (Model Context Protocol) server over stdio.

Gives Claude Code — both the panel's own agents and your interactive sessions —
structured access to the Research Panel: register papers, ideas, experiments,
metrics, notes and reports, and read the project context.

    claude mcp add research-panel -- rp mcp                 # all projects (pass project_id)
    rp mcp --project my-project                              # pinned to one project

Writes go straight to the panel database; the running web server (if any) is
pinged so the browser updates live.
"""
from __future__ import annotations

import json
import os
import sys
import threading
import urllib.request
from pathlib import Path
from typing import Any, Callable

from . import __version__
from .config import load_config
from .store import NotFound, Store

PROTOCOL_VERSION = "2025-06-18"


def _obj(props: dict[str, Any], required: list[str] | None = None) -> dict[str, Any]:
    return {"type": "object", "properties": props, "required": required or [], "additionalProperties": False}


S = {"type": "string"}
I = {"type": "integer"}
N = {"type": "number"}
TAGS = {"type": "array", "items": {"type": "string"}}
PID = {"type": "string", "description": "Project id. Optional when the server is pinned to a project."}


class PanelMCP:
    def __init__(self, store: Store, project_id: str | None = None):
        self.store = store
        self.project_id = project_id
        self.actor = self._actor()
        self.tools: dict[str, tuple[str, dict, Callable[..., Any]]] = {}
        self._register()

    # ----------------------------------------------------------------- helpers
    def _actor(self) -> str:
        run_id = os.environ.get("RP_RUN_ID")
        if run_id:
            try:
                return self.store.get_run(int(run_id))["agent_key"]
            except (NotFound, ValueError):
                pass
        return "claude-code"

    def pid(self, project_id: str | None = None) -> str:
        pid = project_id or self.project_id or self._detect_project()
        if not pid:
            raise ValueError("No project selected: pass project_id (see list_projects).")
        self.store.get_project(pid)
        return pid

    def _detect_project(self) -> str | None:
        cwd = Path.cwd().resolve()
        for p in self.store.list_projects():
            ws = Path(p["workspace"]).resolve()
            if cwd == ws or ws in cwd.parents:
                return p["id"]
        return None

    def tool(self, name: str, description: str, schema: dict):
        def wrap(fn: Callable[..., Any]) -> Callable[..., Any]:
            self.tools[name] = (description, schema, fn)
            return fn
        return wrap

    # ------------------------------------------------------------------- tools
    def _register(self) -> None:
        st = self.store

        @self.tool("list_projects", "List all research projects in the panel.", _obj({}))
        def list_projects() -> Any:
            return [{"id": p["id"], "name": p["name"], "status": p["status"], "question": p["question"],
                     "workspace": p["workspace"]} for p in st.list_projects()]

        @self.tool("create_project", "Create a new research project (with its own workspace folder).",
                   _obj({"name": S, "question": S, "description": S, "tags": TAGS}, ["name"]))
        def create_project(name: str, question: str = "", description: str = "", tags: list[str] | None = None) -> Any:
            return st.create_project(name, description=description, question=question, tags=tags)

        @self.tool("get_project_context",
                   "Everything an agent needs to know about a project: question, ideas, experiments with latest "
                   "metrics, papers, latest reports (with file paths) and notes.", _obj({"project_id": PID}))
        def get_project_context(project_id: str | None = None) -> Any:
            pid = self.pid(project_id)
            project = st.get_project(pid)
            experiments = []
            for e in st.list_experiments(pid)[:40]:
                latest: dict[str, float] = {}
                for m in st.get_metrics(e["id"]):
                    latest[m["key"]] = m["value"]
                experiments.append({k: e[k] for k in ("id", "name", "status", "hypothesis", "config", "results", "code_path", "idea_id")}
                                   | {"latest_metrics": latest})
            return {
                "project": {k: project[k] for k in ("id", "name", "question", "description", "status", "tags", "workspace")},
                "ideas": [{k: i[k] for k in ("id", "title", "status", "priority", "body")} for i in st.list_ideas(pid)[:50]],
                "experiments": experiments,
                "papers": [{k: p[k] for k in ("id", "title", "authors", "year", "url", "relevance", "status")} for p in st.list_papers(pid)[:80]],
                "reports": [{k: r[k] for k in ("id", "title", "agent_key", "kind", "file_path", "created_at")} for r in st.list_reports(pid, limit=20)],
                "notes": [{k: n[k] for k in ("id", "title", "updated_at")} for n in st.list_notes(pid)[:20]],
            }

        @self.tool("add_paper", "Register a paper you actually found in the project's literature library.",
                   _obj({"project_id": PID, "title": S, "authors": S, "year": I, "venue": S, "url": S,
                         "summary": {"type": "string", "description": "2-3 sentences"},
                         "relevance": {"type": "integer", "minimum": 1, "maximum": 5}, "tags": TAGS}, ["title"]))
        def add_paper(title: str, project_id: str | None = None, **kw: Any) -> Any:
            return st.create_paper(self.pid(project_id), title, source=self.actor, **kw)

        @self.tool("add_idea", "Add a research idea to the project's idea board.",
                   _obj({"project_id": PID, "title": S, "body": S,
                         "priority": {"type": "integer", "enum": [1, 2, 3], "description": "1 = high"}, "tags": TAGS}, ["title"]))
        def add_idea(title: str, project_id: str | None = None, **kw: Any) -> Any:
            return st.create_idea(self.pid(project_id), title, source=self.actor, **kw)

        @self.tool("update_idea", "Update an idea (status: new, exploring, promising, adopted, rejected).",
                   _obj({"idea_id": I, "status": S, "body": S, "priority": I, "title": S}, ["idea_id"]))
        def update_idea(idea_id: int, **fields: Any) -> Any:
            return st.update_idea(idea_id, fields, actor=self.actor)

        @self.tool("create_experiment", "Register an experiment (status planned/running/...).",
                   _obj({"project_id": PID, "name": S, "hypothesis": S, "config": {"type": "object"},
                         "idea_id": I, "status": S, "code_path": S, "notes": S}, ["name"]))
        def create_experiment(name: str, project_id: str | None = None, **kw: Any) -> Any:
            return st.create_experiment(self.pid(project_id), name, source=self.actor, **kw)

        @self.tool("update_experiment",
                   "Update an experiment: status (planned, running, succeeded, failed, abandoned), results "
                   "(merged into existing), notes, code_path, config.",
                   _obj({"experiment_id": I, "status": S, "results": {"type": "object"}, "notes": S, "code_path": S,
                         "config": {"type": "object"}, "hypothesis": S}, ["experiment_id"]))
        def update_experiment(experiment_id: int, **fields: Any) -> Any:
            return st.update_experiment(experiment_id, fields, actor=self.actor)

        @self.tool("log_metric", "Log one metric value for an experiment (charts update live in the panel).",
                   _obj({"experiment_id": I, "key": S, "value": N, "step": I}, ["experiment_id", "key", "value"]))
        def log_metric(experiment_id: int, key: str, value: float, step: int | None = None) -> Any:
            return st.log_metric(experiment_id, key, value, step)

        @self.tool("log_metrics", "Log several metrics at once, e.g. {\"loss\": 0.4, \"acc\": 0.91}.",
                   _obj({"experiment_id": I, "metrics": {"type": "object", "additionalProperties": {"type": "number"}}, "step": I},
                        ["experiment_id", "metrics"]))
        def log_metrics(experiment_id: int, metrics: dict[str, float], step: int | None = None) -> Any:
            return [st.log_metric(experiment_id, k, v, step) for k, v in metrics.items()]

        @self.tool("add_note", "Add a note to the project journal.", _obj({"project_id": PID, "title": S, "body": S}, ["title"]))
        def add_note(title: str, body: str = "", project_id: str | None = None) -> Any:
            return st.create_note(self.pid(project_id), title, body, actor=self.actor)

        @self.tool("add_report", "Save a finished deliverable (Markdown) as a report in the panel.",
                   _obj({"project_id": PID, "title": S, "content": S, "agent_key": S, "kind": S, "tags": TAGS}, ["title", "content"]))
        def add_report(title: str, content: str, project_id: str | None = None, agent_key: str | None = None,
                       kind: str = "report", tags: list[str] | None = None) -> Any:
            r = st.create_report(self.pid(project_id), title, content, agent_key=agent_key or self.actor, kind=kind, tags=tags)
            return {"id": r["id"], "title": r["title"], "file_path": r["file_path"]}

        @self.tool("list_reports", "List the project's reports (newest first).",
                   _obj({"project_id": PID, "agent": S, "kind": S, "query": S, "limit": I}))
        def list_reports(project_id: str | None = None, agent: str | None = None, kind: str | None = None,
                         query: str | None = None, limit: int = 20) -> Any:
            return st.list_reports(self.pid(project_id), agent=agent, kind=kind, q=query, limit=limit)

        @self.tool("read_report", "Read the full Markdown of a report.", _obj({"report_id": I}, ["report_id"]))
        def read_report(report_id: int) -> Any:
            return st.get_report(report_id)

        @self.tool("search", "Search reports, ideas, experiments, papers and notes.",
                   _obj({"query": S, "project_id": PID}, ["query"]))
        def search(query: str, project_id: str | None = None) -> Any:
            pid = project_id or self.project_id
            return st.search(query, pid)

    # --------------------------------------------------------------- protocol
    def handle(self, msg: dict[str, Any]) -> dict[str, Any] | None:
        method, mid = msg.get("method"), msg.get("id")
        if mid is None:  # notification
            return None
        try:
            if method == "initialize":
                version = (msg.get("params") or {}).get("protocolVersion") or PROTOCOL_VERSION
                result: Any = {"protocolVersion": version, "capabilities": {"tools": {}},
                               "serverInfo": {"name": "research-panel", "version": __version__},
                               "instructions": "Research Panel: register papers, ideas, experiments, metrics and reports."}
            elif method == "ping":
                result = {}
            elif method == "tools/list":
                result = {"tools": [{"name": n, "description": d, "inputSchema": s} for n, (d, s, _) in self.tools.items()]}
            elif method == "tools/call":
                params = msg.get("params") or {}
                result = self.call(params.get("name", ""), params.get("arguments") or {})
            else:
                return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": f"Method not found: {method}"}}
        except Exception as exc:
            return {"jsonrpc": "2.0", "id": mid, "error": {"code": -32603, "message": str(exc)}}
        return {"jsonrpc": "2.0", "id": mid, "result": result}

    def call(self, name: str, args: dict[str, Any]) -> dict[str, Any]:
        if name not in self.tools:
            return {"content": [{"type": "text", "text": f"Unknown tool {name}"}], "isError": True}
        _, _, fn = self.tools[name]
        try:
            value = fn(**args)
            text = json.dumps(value, ensure_ascii=False, default=str, indent=1)
            return {"content": [{"type": "text", "text": text}]}
        except (NotFound, ValueError, TypeError) as exc:
            return {"content": [{"type": "text", "text": f"Error: {exc}"}], "isError": True}


def _notify_server(url: str) -> Callable[[str, dict[str, Any]], None]:
    def notify(kind: str, payload: dict[str, Any]) -> None:
        body = json.dumps({"kind": kind, "payload": payload}, default=str).encode()

        def post() -> None:
            try:
                req = urllib.request.Request(f"{url}/api/internal/changed", data=body,
                                             headers={"Content-Type": "application/json"}, method="POST")
                urllib.request.urlopen(req, timeout=1).close()
            except Exception:
                pass

        threading.Thread(target=post, daemon=True).start()
    return notify


def serve(project_id: str | None = None) -> None:
    cfg = load_config()
    store = Store(cfg)
    store.on_change = _notify_server(os.environ.get("RP_URL", cfg.base_url))
    server = PanelMCP(store, project_id or os.environ.get("RP_PROJECT") or None)
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except json.JSONDecodeError:
            continue
        reply = server.handle(msg) if isinstance(msg, dict) else None
        if reply is not None:
            sys.stdout.write(json.dumps(reply, default=str) + "\n")
            sys.stdout.flush()
