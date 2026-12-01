"""Normalize Claude Code ``--output-format stream-json`` lines into panel steps.

A *step* is what the run timeline shows: ``{kind, title, body, data}`` where kind is
one of ``system | status | thinking | text | tool_use | tool_result | result | error``.
The parser is deliberately defensive: unknown event types are ignored, so newer
Claude Code versions with extra events keep working.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any

MAX_BODY = 8000
IGNORED_TYPES = {"stream_event", "rate_limit_event", "active_goal", "autocompact_state", "keep_alive"}


def clip(text: str, limit: int = MAX_BODY) -> str:
    if len(text) <= limit:
        return text
    return text[:limit] + f"\n… [{len(text) - limit} more characters]"


def short(text: str, limit: int = 90) -> str:
    text = " ".join(str(text).split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def tool_label(name: str, inp: dict[str, Any]) -> tuple[str, str]:
    """(timeline title, pixel speech-bubble activity) for a tool call."""
    get = lambda *keys: next((str(inp[k]) for k in keys if inp.get(k)), "")
    if name == "Bash":
        cmd = get("command")
        return f"$ {short(cmd, 120)}", f"Running {short(get('description') or cmd, 40)}"
    if name in {"Read", "Write", "Edit", "MultiEdit", "NotebookEdit"}:
        path = get("file_path", "notebook_path")
        base = path.rsplit("/", 1)[-1]
        verb = {"Read": "Reading", "Write": "Writing", "Edit": "Editing", "MultiEdit": "Editing"}.get(name, "Editing")
        return f"{name} {path}", f"{verb} {base}"
    if name in {"Glob", "Grep"}:
        return f"{name} {short(get('pattern'), 100)}", f"Searching files for {short(get('pattern'), 30)}"
    if name == "WebSearch":
        return f"Web search: {short(get('query'), 110)}", f"Searching “{short(get('query'), 34)}”"
    if name == "WebFetch":
        return f"Fetch {short(get('url'), 110)}", f"Reading {short(get('url').split('//')[-1], 36)}"
    if name in {"Task", "Agent"}:
        return f"Sub-agent: {short(get('description', 'prompt'), 100)}", "Delegating to a sub-agent"
    if name.startswith("mcp__research-panel__"):
        tool = name.split("__")[-1]
        what = get("title", "name", "key", "query")
        nice = tool.replace("_", " ")
        return f"Panel · {nice}{': ' + short(what, 80) if what else ''}", f"Panel: {nice}"
    if name == "TodoWrite":
        return "Updated todo list", "Planning next steps"
    return f"{name}", f"Using {name}"


def tool_result_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for block in content:
            if isinstance(block, dict):
                if block.get("type") == "text":
                    parts.append(block.get("text", ""))
                elif block.get("type") == "image":
                    parts.append("[image]")
                else:
                    parts.append(json.dumps(block)[:500])
            else:
                parts.append(str(block))
        return "\n".join(parts)
    return json.dumps(content)[:MAX_BODY] if content is not None else ""


@dataclass
class StreamParser:
    session_id: str = ""
    model: str = ""
    final_text: str = ""
    last_text: str = ""
    activity: str = ""
    result: dict[str, Any] = field(default_factory=dict)
    is_error: bool = False
    tool_names: dict[str, str] = field(default_factory=dict)

    def feed_line(self, line: str) -> list[dict[str, Any]]:
        line = line.strip()
        if not line:
            return []
        try:
            obj = json.loads(line)
        except json.JSONDecodeError:
            return [{"kind": "system", "title": "output", "body": clip(line), "data": {}}]
        return self.feed(obj) if isinstance(obj, dict) else []

    def feed(self, obj: dict[str, Any]) -> list[dict[str, Any]]:
        etype = obj.get("type")
        if obj.get("session_id") and not self.session_id:
            self.session_id = obj["session_id"]
        if etype in IGNORED_TYPES:
            return []
        if etype == "system":
            return self._system(obj)
        if etype == "assistant":
            return self._assistant(obj)
        if etype == "user":
            return self._user(obj)
        if etype == "result":
            return self._result(obj)
        return []

    # ------------------------------------------------------------------
    def _system(self, obj: dict[str, Any]) -> list[dict[str, Any]]:
        sub = obj.get("subtype")
        if sub == "init":
            self.model = obj.get("model", "")
            self.activity = "Getting started"
            mcp = [s.get("name") for s in obj.get("mcp_servers", []) if isinstance(s, dict)]
            return [{
                "kind": "system",
                "title": f"Session started · {self.model or 'default model'}",
                "body": "",
                "data": {"session_id": self.session_id, "model": self.model, "cwd": obj.get("cwd"),
                         "tools": len(obj.get("tools", [])), "mcp_servers": mcp,
                         "permission_mode": obj.get("permissionMode")},
            }]
        if sub in {"task_summary", "post_turn_summary"}:
            detail = obj.get("detail") or obj.get("status_detail")
            if detail:
                self.activity = short(detail, 60)
                return [{"kind": "status", "title": short(detail, 160), "body": "", "data": {"subtype": sub}}]
        return []

    def _assistant(self, obj: dict[str, Any]) -> list[dict[str, Any]]:
        steps = []
        message = obj.get("message") or {}
        for block in message.get("content") or []:
            btype = block.get("type")
            if btype == "text" and block.get("text", "").strip():
                text = block["text"]
                self.last_text = text
                steps.append({"kind": "text", "title": short(text, 140), "body": clip(text, 40000), "data": {}})
            elif btype == "thinking" and block.get("thinking", "").strip():
                steps.append({"kind": "thinking", "title": short(block["thinking"], 140), "body": clip(block["thinking"]), "data": {}})
            elif btype == "tool_use":
                name, inp = block.get("name", "tool"), block.get("input") or {}
                self.tool_names[block.get("id", "")] = name
                title, activity = tool_label(name, inp)
                self.activity = activity
                steps.append({"kind": "tool_use", "title": title, "body": clip(json.dumps(inp, indent=2, ensure_ascii=False)),
                              "data": {"tool": name, "id": block.get("id"), "subagent": bool(obj.get("parent_tool_use_id"))}})
        return steps

    def _user(self, obj: dict[str, Any]) -> list[dict[str, Any]]:
        steps = []
        content = (obj.get("message") or {}).get("content")
        if not isinstance(content, list):
            return steps
        for block in content:
            if not isinstance(block, dict) or block.get("type") != "tool_result":
                continue
            text = tool_result_text(block.get("content"))
            tool = self.tool_names.get(block.get("tool_use_id", ""), "tool")
            is_error = bool(block.get("is_error"))
            first = short(text.strip().splitlines()[0] if text.strip() else "(no output)", 140)
            steps.append({"kind": "tool_result", "title": ("⚠ " if is_error else "") + first, "body": clip(text),
                          "data": {"tool": tool, "tool_use_id": block.get("tool_use_id"), "is_error": is_error}})
        return steps

    def _result(self, obj: dict[str, Any]) -> list[dict[str, Any]]:
        usage = obj.get("usage") or {}
        self.is_error = bool(obj.get("is_error")) or obj.get("subtype", "success") != "success"
        self.final_text = obj.get("result") or self.last_text
        self.result = {
            "subtype": obj.get("subtype"),
            "cost_usd": float(obj.get("total_cost_usd") or obj.get("cost_usd") or 0),
            "duration_ms": int(obj.get("duration_ms") or 0),
            "num_turns": int(obj.get("num_turns") or 0),
            "input_tokens": int(usage.get("input_tokens") or 0) + int(usage.get("cache_read_input_tokens") or 0)
                            + int(usage.get("cache_creation_input_tokens") or 0),
            "output_tokens": int(usage.get("output_tokens") or 0),
            "stop_reason": obj.get("stop_reason"),
        }
        title = "Finished" if not self.is_error else f"Ended with error ({obj.get('subtype', 'error')})"
        return [{"kind": "result" if not self.is_error else "error", "title": title,
                 "body": "" if not self.is_error else clip(str(obj.get("result") or obj.get("errors") or "")),
                 "data": self.result}]
