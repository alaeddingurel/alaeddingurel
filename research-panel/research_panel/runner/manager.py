"""Run scheduling, execution, cancellation, follow-ups and pipelines.

Queued runs live in the database, so the queue survives restarts. A dispatcher
starts the oldest queued runs while fewer than ``max_concurrent`` are running.
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from pathlib import Path
from typing import Any

from ..config import Config
from ..store import NotFound, Store, now
from ..workspace import ensure_workspace
from .base import RunOutcome, RunSpec
from .claude_cli import ClaudeCLIBackend, find_claude
from .mock import MockBackend
from .prompts import system_prompt, task_prompt

log = logging.getLogger("research_panel.runner")

VERDICT_RE = re.compile(r"VERDICT:\s*\**\s*(ACCEPT|REVISE|REJECT)", re.I)
TITLE_RE = re.compile(r"^\s*#\s+(.+)$", re.M)


def extract_title(text: str, fallback: str) -> str:
    match = TITLE_RE.search(text or "")
    return (match.group(1).strip() if match else fallback)[:200]


class RunManager:
    def __init__(self, store: Store, cfg: Config):
        self.store = store
        self.cfg = cfg
        self.tasks: dict[int, asyncio.Task] = {}
        self._wake = asyncio.Event()
        self._dispatcher: asyncio.Task | None = None
        self.backends = {"claude": ClaudeCLIBackend(cfg), "mock": MockBackend(store)}

    # ------------------------------------------------------------ lifecycle
    def start(self) -> None:
        orphaned = self.store.fail_orphaned_runs()
        if orphaned:
            log.warning("marked %s orphaned runs as failed", orphaned)
        self._dispatcher = asyncio.create_task(self._dispatch_loop())
        self._wake.set()

    async def stop(self) -> None:
        if self._dispatcher:
            self._dispatcher.cancel()
        for task in list(self.tasks.values()):
            task.cancel()
        if self.tasks:
            await asyncio.wait(list(self.tasks.values()), timeout=8)

    def backend_name(self, settings: dict[str, Any]) -> str:
        choice = settings.get("runner", "auto")
        if choice == "auto":
            return "claude" if find_claude(settings.get("claude_path", "claude")) else "mock"
        return choice if choice in self.backends else "mock"

    # ------------------------------------------------------------ dispatch
    def kick(self) -> None:
        self._wake.set()

    async def _dispatch_loop(self) -> None:
        while True:
            await self._wake.wait()
            self._wake.clear()
            try:
                self._start_ready_runs()
            except Exception:  # keep the dispatcher alive no matter what
                log.exception("dispatcher error")

    def _start_ready_runs(self) -> None:
        limit = max(1, int(self.store.get_settings().get("max_concurrent") or 1))
        free = limit - len(self.tasks)
        if free <= 0:
            return
        queued = self.store.db.all("SELECT id FROM runs WHERE status = 'queued' ORDER BY id LIMIT ?", (free,))
        for row in queued:
            run_id = row["id"]
            if run_id in self.tasks:
                continue
            task = asyncio.create_task(self._execute(run_id))
            self.tasks[run_id] = task
            task.add_done_callback(lambda _t, rid=run_id: self._finished(rid))

    def _finished(self, run_id: int) -> None:
        self.tasks.pop(run_id, None)
        self._wake.set()

    # ------------------------------------------------------------ public API
    def submit(self, project_id: str, agent_key: str, prompt: str, title: str = "", context: list[dict] | None = None,
               model: str = "", **extra: Any) -> dict:
        agent = self.store.get_agent(agent_key)
        if not agent["enabled"]:
            raise ValueError(f"agent {agent['name']} is disabled")
        run = self.store.create_run(project_id, agent_key, prompt, title=title, context=context, model=model, **extra)
        self.kick()
        return run

    def follow_up(self, run_id: int, message: str) -> dict:
        parent = self.store.get_run(run_id)
        if parent["status"] in ("queued", "running"):
            raise ValueError("wait for the run to finish before sending a follow-up")
        if not parent["session_id"]:
            raise ValueError("this run has no session to continue")
        return self.submit(parent["project_id"], parent["agent_key"], message, title=f"↳ {message[:100]}",
                           model=parent["model"] if parent["backend"] == "claude" else "",
                           parent_run_id=run_id, session_id=parent["session_id"])

    def retry(self, run_id: int) -> dict:
        old = self.store.get_run(run_id)
        return self.submit(old["project_id"], old["agent_key"], old["prompt"], title=old["title"],
                           context=old["context"], model=old["model"] if old["backend"] == "claude" else "",
                           pipeline_run_id=old["pipeline_run_id"], stage_index=old["stage_index"])

    def cancel(self, run_id: int) -> dict:
        run = self.store.get_run(run_id)
        if run["status"] == "queued":
            run = self.store.update_run(run_id, status="cancelled", finished_at=now(), activity="Cancelled")
            self._after_run(run)
        elif run_id in self.tasks:
            self.tasks[run_id].cancel()
        return self.store.get_run(run_id)

    # ------------------------------------------------------------ execution
    async def _execute(self, run_id: int) -> None:
        store = self.store
        run = store.get_run(run_id)
        settings = store.get_settings()
        backend_name = self.backend_name(settings)
        backend = self.backends[backend_name]
        project = store.get_project(run["project_id"])
        agent = store.get_agent(run["agent_key"])
        pid = project["id"]
        ensure_workspace(project, self.cfg, {a["key"]: a for a in store.list_agents()})

        model = run["model"] or agent["model"] or settings.get("default_model") or ""
        spec = RunSpec(
            run_id=run_id, project=project, agent=agent,
            system_prompt=system_prompt(agent, project),
            prompt=run["prompt"] if run["session_id"] else task_prompt(store, run, project, settings),
            cwd=str(Path(project["workspace"])),
            allowed_tools=list(agent["allowed_tools"] or []),
            model=model, effort=agent.get("effort") or settings.get("default_effort") or "",
            resume_session=run["session_id"],
        )
        store.update_run(run_id, status="running", backend=backend_name, model=model, started_at=now(),
                         activity="Getting started")
        store.add_run_event(run_id, "system", f"Prompt sent to {agent['name']} via {backend_name}",
                            body=spec.prompt, data={"system_prompt": spec.system_prompt}, project_id=pid)
        last_activity = {"value": ""}
        t0 = time.monotonic()

        async def emit(step: dict[str, Any]) -> None:
            data = step.get("data") or {}
            activity = data.pop("activity", "") or ""
            store.add_run_event(run_id, step["kind"], step.get("title", ""), step.get("body", ""), data, project_id=pid)
            if data.get("session_id"):
                store.update_run(run_id, session_id=data["session_id"])
            if activity and activity != last_activity["value"]:
                last_activity["value"] = activity
                store.update_run(run_id, activity=activity)

        try:
            outcome: RunOutcome = await backend.execute(spec, settings, emit)
        except asyncio.CancelledError:
            run = store.update_run(run_id, status="cancelled", finished_at=now(), activity="Cancelled",
                                   error="Cancelled by user")
            store.add_run_event(run_id, "error", "Cancelled by user", project_id=pid)
            self._after_run(run)
            return
        except Exception as exc:  # backend crashed
            log.exception("run %s crashed", run_id)
            outcome = RunOutcome(ok=False, error=f"{type(exc).__name__}: {exc}")

        fields: dict[str, Any] = dict(
            cost_usd=outcome.cost_usd, duration_ms=outcome.duration_ms or int((time.monotonic() - t0) * 1000),
            num_turns=outcome.num_turns,
            input_tokens=outcome.input_tokens, output_tokens=outcome.output_tokens, finished_at=now())
        if outcome.session_id:
            fields["session_id"] = outcome.session_id
        if outcome.model and not model:
            fields["model"] = outcome.model
        if outcome.ok:
            report = store.create_report(pid, extract_title(outcome.final_text, run["title"]), outcome.final_text,
                                         agent_key=agent["key"], kind=agent["report_kind"], run_id=run_id)
            run = store.update_run(run_id, status="succeeded", report_id=report["id"], activity="Done ✓", **fields)
        else:
            store.add_run_event(run_id, "error", "Run failed", body=outcome.error, project_id=pid)
            run = store.update_run(run_id, status="failed", error=outcome.error[:4000], activity="Failed", **fields)
            store.log(pid, "run", f"failed: {run['title']}", actor=agent["key"], ref={"run_id": run_id})
        self._after_run(run)

    # ------------------------------------------------------------ pipelines
    def start_pipeline(self, project_id: str, template_key: str, goal: str, context: list[dict] | None = None) -> dict:
        tpl = self.store.get_pipeline_template(template_key)
        self.store.get_project(project_id)
        stages = [{**s, "status": "pending", "run_id": None, "report_id": None} for s in tpl["stages"]]
        prid = self.store.db.execute(
            "INSERT INTO pipeline_runs(project_id, template_key, name, goal, status, current_stage, stages, created_at)"
            " VALUES (?,?,?,?, 'running', 0, ?, ?)",
            (project_id, template_key, tpl["name"], goal, json.dumps(stages), now()))
        self.store.log(project_id, "pipeline", f"Pipeline started: {tpl['name']}", ref={"pipeline_run_id": prid})
        self._launch_stage(prid, 0, extra_context=context or [])
        return self.store.get_pipeline_run(prid)

    def _launch_stage(self, prid: int, index: int, extra_context: list[dict] | None = None, feedback: str = "") -> None:
        pr = self.store.get_pipeline_run(prid)
        stages = pr["stages"]
        stage = stages[index]
        context = list(extra_context or [])
        context += [{"type": "report", "id": s["report_id"]} for s in stages[:index] if s.get("report_id")]
        prompt = f"{stage['instruction']}\n\nPipeline goal: {pr['goal']}"
        if feedback:
            prompt += f"\n\nHuman feedback from the approval gate:\n{feedback}"
        run = self.submit(pr["project_id"], stage["agent"], prompt, title=f"[{pr['name']} {index + 1}/{len(stages)}] {stage['instruction'][:80]}",
                          context=context, pipeline_run_id=prid, stage_index=index)
        stage.update(status="running", run_id=run["id"])
        self.store.update_pipeline_run(prid, stages=stages, current_stage=index, status="running")

    def _after_run(self, run: dict) -> None:
        prid = run.get("pipeline_run_id")
        if not prid:
            return
        try:
            pr = self.store.get_pipeline_run(prid)
        except NotFound:
            return
        index = run.get("stage_index") or 0
        stages = pr["stages"]
        if pr["status"] not in ("running",) or index >= len(stages) or stages[index].get("run_id") != run["id"]:
            return
        stage = stages[index]
        stage["status"] = run["status"]
        if run["status"] == "succeeded":
            stage["report_id"] = run["report_id"]
            if run["report_id"]:
                match = VERDICT_RE.search(self.store.get_report(run["report_id"])["content"])
                if match:
                    stage["verdict"] = match.group(1).upper()
            if index + 1 >= len(stages):
                self.store.update_pipeline_run(prid, stages=stages, status="succeeded", finished_at=now())
                self.store.log(pr["project_id"], "pipeline", f"Pipeline finished: {pr['name']}", ref={"pipeline_run_id": prid})
            elif stage.get("approval"):
                self.store.update_pipeline_run(prid, stages=stages, status="waiting_approval")
                self.store.log(pr["project_id"], "pipeline", f"Pipeline “{pr['name']}” waits for your approval",
                               ref={"pipeline_run_id": prid})
            else:
                self.store.update_pipeline_run(prid, stages=stages)
                self._launch_stage(prid, index + 1)
        else:
            status = "cancelled" if run["status"] == "cancelled" else "failed"
            self.store.update_pipeline_run(prid, stages=stages, status=status, finished_at=now())
            self.store.log(pr["project_id"], "pipeline", f"Pipeline {status}: {pr['name']}", ref={"pipeline_run_id": prid})

    def approve_pipeline(self, prid: int, feedback: str = "") -> dict:
        pr = self.store.get_pipeline_run(prid)
        if pr["status"] != "waiting_approval":
            raise ValueError("pipeline is not waiting for approval")
        self.store.log(pr["project_id"], "pipeline", f"Approved stage {pr['current_stage'] + 1} of {pr['name']}",
                       ref={"pipeline_run_id": prid})
        self._launch_stage(prid, pr["current_stage"] + 1, feedback=feedback)
        return self.store.get_pipeline_run(prid)

    def retry_pipeline_stage(self, prid: int) -> dict:
        pr = self.store.get_pipeline_run(prid)
        if pr["status"] not in ("failed", "cancelled"):
            raise ValueError("only failed or cancelled pipelines can be retried")
        self._launch_stage(prid, pr["current_stage"])
        return self.store.get_pipeline_run(prid)

    def cancel_pipeline(self, prid: int) -> dict:
        pr = self.store.get_pipeline_run(prid)
        stage = pr["stages"][pr["current_stage"]] if pr["stages"] else {}
        self.store.update_pipeline_run(prid, status="cancelled", finished_at=now())
        if stage.get("run_id"):
            try:
                self.cancel(stage["run_id"])
            except NotFound:
                pass
        return self.store.get_pipeline_run(prid)
