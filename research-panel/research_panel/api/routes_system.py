"""Health, settings, overview, Claude Code integration and the live event stream."""
from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse

from .. import __version__
from ..bus import EventBus
from ..config import Config
from ..integration import doctor, install_claude_integration, mcp_add_command
from ..runner.manager import RunManager
from ..store import Store
from . import schemas as s
from .deps import get_bus, get_cfg, get_manager, get_store

router = APIRouter(prefix="/api")
D = Depends(get_store)


@router.get("/health")
def health(manager: RunManager = Depends(get_manager), store: Store = D):
    settings = store.get_settings()
    return {"ok": True, "version": __version__, "runner": manager.backend_name(settings),
            "running": len(manager.tasks)}


@router.get("/doctor")
def run_doctor(store: Store = D, cfg: Config = Depends(get_cfg), manager: RunManager = Depends(get_manager)):
    settings = store.get_settings()
    return {**doctor(cfg, settings), "runner": manager.backend_name(settings)}


@router.get("/settings")
def get_settings(store: Store = D):
    return store.get_settings()


@router.put("/settings")
def put_settings(values: dict, store: Store = D, manager: RunManager = Depends(get_manager)):
    settings = store.update_settings(values)
    manager.kick()  # concurrency may have changed
    return settings


@router.get("/overview")
def overview(store: Store = D):
    data = store.overview()
    data["active_runs"] = store.list_runs(status="active", limit=30)
    data["recent_reports"] = store.list_reports(limit=8)
    data["waiting_pipelines"] = [p for p in store.list_pipeline_runs(active_only=True) if p["status"] == "waiting_approval"]
    return data


@router.get("/claude/integration")
def claude_integration(cfg: Config = Depends(get_cfg)):
    return {"mcp_add_command": mcp_add_command(cfg), "home": str(cfg.home), "url": cfg.base_url}


@router.post("/claude/install")
def claude_install(store: Store = D, cfg: Config = Depends(get_cfg)):
    return install_claude_integration(cfg, {a["key"]: a for a in store.list_agents()})


@router.post("/internal/changed")
def changed(body: s.ChangedIn, bus: EventBus = Depends(get_bus)):
    """Called by the MCP server process after it wrote to the database."""
    bus.publish(body.kind, body.payload)
    return {"ok": True}


@router.get("/events")
async def events(request: Request, bus: EventBus = Depends(get_bus)):
    queue = bus.subscribe()

    async def stream():
        try:
            yield "retry: 2000\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    message = await asyncio.wait_for(queue.get(), timeout=15)
                    yield f"data: {message}\n\n"
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            bus.unsubscribe(queue)

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
