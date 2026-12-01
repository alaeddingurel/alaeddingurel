"""FastAPI application factory."""
from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from ..bus import EventBus
from ..config import Config, load_config, static_dir
from ..runner.manager import RunManager
from ..store import NotFound, Store
from . import routes_agents, routes_projects, routes_system

NOT_BUILT = """<!doctype html><meta charset=utf-8><title>Research Panel</title>
<body style="font-family:system-ui;background:#0b0d14;color:#e5e7eb;display:grid;place-items:center;height:100vh">
<div><h1>🔬 Research Panel API is running</h1><p>The web UI is not built yet. Run <code>make build</code>
(or <code>cd web && npm install && npm run build</code>) and reload, or use the dev server: <code>make dev</code>.</p>
<p>API docs: <a style="color:#a78bfa" href="/docs">/docs</a></p></div>"""


def create_app(cfg: Config | None = None) -> FastAPI:
    cfg = cfg or load_config()
    store = Store(cfg)
    bus = EventBus()
    store.on_change = bus.publish

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        bus.bind(asyncio.get_running_loop())
        manager = RunManager(store, cfg)
        app.state.manager = manager
        manager.start()
        yield
        await manager.stop()

    app = FastAPI(title="Research Panel", version="0.1.0", lifespan=lifespan)
    app.state.cfg, app.state.store, app.state.bus = cfg, store, bus

    @app.exception_handler(NotFound)
    async def not_found(_: Request, exc: NotFound):
        return JSONResponse({"detail": str(exc)}, status_code=404)

    @app.exception_handler(ValueError)
    async def bad_request(_: Request, exc: ValueError):
        return JSONResponse({"detail": str(exc)}, status_code=400)

    app.include_router(routes_system.router)
    app.include_router(routes_projects.router)
    app.include_router(routes_agents.router)

    static = static_dir()
    if static:
        if (static / "assets").is_dir():
            app.mount("/assets", StaticFiles(directory=static / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        async def spa(path: str):
            if path.startswith("api/"):
                return JSONResponse({"detail": "Not found"}, status_code=404)
            candidate = (static / path).resolve()
            if path and candidate.is_file() and static in candidate.parents:
                return FileResponse(candidate)
            return FileResponse(static / "index.html")
    else:
        @app.get("/", include_in_schema=False)
        async def index():
            return HTMLResponse(NOT_BUILT)

    logging.getLogger("research_panel").setLevel(logging.INFO)
    return app
