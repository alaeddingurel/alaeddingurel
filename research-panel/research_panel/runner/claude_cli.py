"""Run an agent through the local Claude Code CLI in headless mode.

    claude -p --output-format stream-json --verbose \
        --append-system-prompt <role prompt> --allowedTools <tools> \
        --mcp-config <research-panel MCP server> [--resume <session>] < task prompt

This uses whatever authentication your Claude Code already has (subscription
login or API key), on your desktop or inside WSL.
"""
from __future__ import annotations

import asyncio
import json
import os
import shlex
import shutil
import signal
from typing import Any, Awaitable, Callable

from ..config import Config
from ..workspace import mcp_server_entry
from .base import RunOutcome, RunSpec
from .events import StreamParser

Emit = Callable[[dict[str, Any]], Awaitable[None]]

# Env vars set inside a Claude Code session that should not leak into child sessions.
STRIP_ENV = {"CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SSE_PORT"}
POSIX = hasattr(os, "killpg")


def find_claude(path_setting: str) -> str | None:
    candidate = os.path.expanduser(path_setting or "claude")
    if os.path.sep in candidate:
        return candidate if os.access(candidate, os.X_OK) else None
    return shutil.which(candidate)


def build_argv(binary: str, spec: RunSpec, settings: dict[str, Any], cfg: Config) -> list[str]:
    mcp = {"mcpServers": {"research-panel": mcp_server_entry(spec.project["id"], cfg)}}
    argv = [binary, "-p", "--output-format", "stream-json", "--verbose",
            "--append-system-prompt", spec.system_prompt,
            "--mcp-config", json.dumps(mcp)]
    if settings.get("skip_permissions"):
        argv.append("--dangerously-skip-permissions")
    else:
        argv += ["--permission-mode", settings.get("permission_mode") or "acceptEdits"]
        if spec.allowed_tools:
            argv += ["--allowedTools", ",".join(spec.allowed_tools)]
    if spec.model:
        argv += ["--model", spec.model]
    if spec.effort:
        argv += ["--effort", spec.effort]
    budget = float(settings.get("max_budget_usd") or 0)
    if budget > 0:
        argv += ["--max-budget-usd", f"{budget:g}"]
    if spec.resume_session:
        argv += ["--resume", spec.resume_session]
    if settings.get("extra_args"):
        argv += shlex.split(settings["extra_args"])
    return argv


class ClaudeCLIBackend:
    name = "claude"

    def __init__(self, cfg: Config):
        self.cfg = cfg

    async def execute(self, spec: RunSpec, settings: dict[str, Any], emit: Emit) -> RunOutcome:
        binary = find_claude(settings.get("claude_path", "claude"))
        if not binary:
            return RunOutcome(ok=False, error="Claude Code CLI not found. Install it (npm i -g @anthropic-ai/claude-code) "
                                               "or set its path in Settings, or switch the runner to 'mock'.")
        argv = build_argv(binary, spec, settings, self.cfg)
        env = {k: v for k, v in os.environ.items() if k not in STRIP_ENV}
        env.update({"RP_HOME": str(self.cfg.home), "RP_PROJECT": spec.project["id"], "RP_RUN_ID": str(spec.run_id)})
        proc = await asyncio.create_subprocess_exec(
            *argv, cwd=spec.cwd, env=env,
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
            limit=64 * 1024 * 1024,
            start_new_session=POSIX,  # own process group, so cancel also stops shells the agent spawned
        )
        parser = StreamParser()
        stderr_tail: list[str] = []

        async def pump_stderr() -> None:
            assert proc.stderr
            async for raw in proc.stderr:
                stderr_tail.append(raw.decode("utf-8", "replace").rstrip())
                del stderr_tail[:-40]

        stderr_task = asyncio.create_task(pump_stderr())
        try:
            assert proc.stdin and proc.stdout
            proc.stdin.write(spec.prompt.encode("utf-8"))
            await proc.stdin.drain()
            proc.stdin.close()
            async for raw in proc.stdout:
                for step in parser.feed_line(raw.decode("utf-8", "replace")):
                    step.setdefault("data", {})["activity"] = parser.activity
                    await emit(step)
            code = await proc.wait()
        except asyncio.CancelledError:
            await self._terminate(proc)
            raise
        finally:
            await asyncio.wait([stderr_task], timeout=2)

        ok = code == 0 and not parser.is_error and bool(parser.final_text.strip())
        error = ""
        if not ok:
            error = parser.final_text if parser.is_error and parser.final_text else ""
            if not error:
                error = "\n".join(stderr_tail[-15:]) or f"claude exited with code {code}"
        return RunOutcome(ok=ok, final_text=parser.final_text, session_id=parser.session_id, model=parser.model,
                          error=error, **{k: parser.result.get(k, 0) for k in
                                          ("cost_usd", "duration_ms", "num_turns", "input_tokens", "output_tokens")})

    @staticmethod
    async def _terminate(proc: asyncio.subprocess.Process) -> None:
        def signal_all(sig: int) -> None:
            try:
                if POSIX:
                    os.killpg(proc.pid, sig)
                else:
                    proc.send_signal(sig)
            except (ProcessLookupError, PermissionError):
                pass

        if proc.returncode is not None:
            signal_all(signal.SIGTERM)  # leftover background children
            return
        signal_all(signal.SIGTERM)
        try:
            await asyncio.wait_for(proc.wait(), timeout=5)
        except asyncio.TimeoutError:
            signal_all(signal.SIGKILL)
            await proc.wait()
