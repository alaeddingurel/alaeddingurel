import time

import pytest
from fastapi.testclient import TestClient

from research_panel.api.app import create_app
from research_panel.config import Config
from research_panel.store import Store


@pytest.fixture()
def cfg(tmp_path):
    return Config(home=tmp_path / "home", port=0).ensure()


@pytest.fixture()
def store(cfg):
    return Store(cfg)


@pytest.fixture()
def client(cfg):
    app = create_app(cfg)
    with TestClient(app) as c:
        c.put("/api/settings", json={"runner": "mock", "mock_speed": 50, "max_concurrent": 2})
        yield c


def wait_for(fn, timeout=15.0, interval=0.05):
    deadline = time.time() + timeout
    while time.time() < deadline:
        value = fn()
        if value:
            return value
        time.sleep(interval)
    raise AssertionError("condition not met in time")
