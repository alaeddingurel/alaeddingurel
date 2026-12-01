from __future__ import annotations

from fastapi import Request

from ..bus import EventBus
from ..config import Config
from ..runner.manager import RunManager
from ..store import Store


def get_store(request: Request) -> Store:
    return request.app.state.store


def get_manager(request: Request) -> RunManager:
    return request.app.state.manager


def get_bus(request: Request) -> EventBus:
    return request.app.state.bus


def get_cfg(request: Request) -> Config:
    return request.app.state.cfg
