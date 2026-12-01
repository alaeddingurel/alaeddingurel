"""Process-level configuration (paths, host, port).

User-editable runtime settings (runner backend, model, budgets...) live in the
database (see ``store.get_settings``) so they can be changed from the panel.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

PACKAGE_DIR = Path(__file__).resolve().parent
REPO_DIR = PACKAGE_DIR.parent


def _default_home() -> Path:
    return Path(os.environ.get("RP_HOME", Path.home() / ".research-panel")).expanduser()


@dataclass
class Config:
    home: Path
    host: str = "127.0.0.1"
    port: int = 8765

    @property
    def db_path(self) -> Path:
        return self.home / "panel.db"

    @property
    def projects_dir(self) -> Path:
        return self.home / "projects"

    @property
    def base_url(self) -> str:
        return f"http://{self.host}:{self.port}"

    def ensure(self) -> "Config":
        self.home.mkdir(parents=True, exist_ok=True)
        self.projects_dir.mkdir(parents=True, exist_ok=True)
        return self


def load_config() -> Config:
    return Config(
        home=_default_home(),
        host=os.environ.get("RP_HOST", "127.0.0.1"),
        port=int(os.environ.get("RP_PORT", "8765")),
    ).ensure()


def static_dir() -> Path | None:
    """Built web UI (``web/dist``), if present."""
    for candidate in (PACKAGE_DIR / "static", REPO_DIR / "web" / "dist"):
        if (candidate / "index.html").exists():
            return candidate
    return None
