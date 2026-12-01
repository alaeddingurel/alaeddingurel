"""Glue with the local machine: Claude Code setup, opening folders, health checks."""
from __future__ import annotations

import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

from .config import Config, static_dir
from .runner.claude_cli import find_claude
from .workspace import write_commands


def is_wsl() -> bool:
    try:
        return "microsoft" in Path("/proc/version").read_text().lower()
    except OSError:
        return False


def claude_version(binary: str | None) -> str | None:
    if not binary:
        return None
    try:
        out = subprocess.run([binary, "--version"], capture_output=True, text=True, timeout=15)
        return (out.stdout or out.stderr).strip().splitlines()[0] if (out.stdout or out.stderr) else None
    except (OSError, subprocess.TimeoutExpired):
        return None


def doctor(cfg: Config, settings: dict[str, Any]) -> dict[str, Any]:
    binary = find_claude(settings.get("claude_path", "claude"))
    checks = [
        {"name": "Claude Code CLI", "ok": bool(binary), "detail": binary or "not found on PATH — agents fall back to the mock runner"},
        {"name": "Claude Code version", "ok": bool(binary), "detail": claude_version(binary) or "-"},
        {"name": "Data folder", "ok": cfg.home.exists(), "detail": str(cfg.home)},
        {"name": "Web UI build", "ok": static_dir() is not None,
         "detail": str(static_dir() or "not built — run `make build` (or use the Vite dev server)")},
        {"name": "Python", "ok": sys.version_info >= (3, 10), "detail": sys.version.split()[0]},
    ]
    return {
        "checks": checks,
        "platform": {"system": platform.system(), "release": platform.release(), "wsl": is_wsl()},
        "claude_path": binary,
        "mcp_add_command": mcp_add_command(cfg),
    }


def mcp_add_command(cfg: Config) -> str:
    env = f"-e RP_HOME={cfg.home} -e RP_URL={cfg.base_url} " if os.environ.get("RP_HOME") else ""
    return f"claude mcp add --scope user {env}research-panel -- {sys.executable} -m research_panel mcp"


def install_claude_integration(cfg: Config, agents: dict[str, dict], register_mcp: bool = True) -> dict[str, Any]:
    """Install user-level slash commands (/rp-lit-review, ...) and register the MCP server."""
    commands_dir = Path.home() / ".claude" / "commands"
    written = write_commands(commands_dir, agents, prefix="rp-")
    result: dict[str, Any] = {"commands": [str(p) for p in written], "mcp": None}
    if register_mcp:
        binary = find_claude("claude")
        if not binary:
            result["mcp"] = "Claude Code CLI not found; run manually: " + mcp_add_command(cfg)
        else:
            cmd = [binary, "mcp", "add", "--scope", "user", "-e", f"RP_HOME={cfg.home}", "-e", f"RP_URL={cfg.base_url}",
                   "research-panel", "--", sys.executable, "-m", "research_panel", "mcp"]
            try:
                out = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
                result["mcp"] = (out.stdout or out.stderr).strip() or "registered"
            except (OSError, subprocess.TimeoutExpired) as exc:
                result["mcp"] = f"failed: {exc}"
    return result


def open_path(path: str, app: str = "folder") -> str:
    """Open a workspace in VS Code, the file manager or a terminal (best effort)."""
    target = str(Path(path).expanduser())
    if app == "vscode":
        code = shutil.which("code")
        if not code:
            raise RuntimeError("VS Code `code` command not found on PATH")
        subprocess.Popen([code, target])
        return "Opened in VS Code"
    if is_wsl() and shutil.which("explorer.exe"):
        win = subprocess.run(["wslpath", "-w", target], capture_output=True, text=True).stdout.strip()
        subprocess.Popen(["explorer.exe", win])
        return "Opened in Windows Explorer"
    opener = {"Darwin": "open", "Windows": "explorer"}.get(platform.system(), "xdg-open")
    if not shutil.which(opener):
        raise RuntimeError(f"{opener} not available; open {target} manually")
    subprocess.Popen([opener, target])
    return "Opened folder"
