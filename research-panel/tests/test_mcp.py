import json
import os
import subprocess
import sys

from research_panel.mcp_server import PanelMCP


def call(server, tool, **args):
    reply = server.handle({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": tool, "arguments": args}})
    result = reply["result"]
    text = result["content"][0]["text"]
    return result.get("isError", False), (json.loads(text) if not result.get("isError") else text)


def test_protocol_and_tools(store):
    project = store.create_project("MCP test")
    server = PanelMCP(store, project["id"])
    init = server.handle({"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}})
    assert init["result"]["serverInfo"]["name"] == "research-panel"
    assert server.handle({"jsonrpc": "2.0", "method": "notifications/initialized"}) is None
    names = {t["name"] for t in server.handle({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})["result"]["tools"]}
    assert {"get_project_context", "add_paper", "log_metric", "add_report"} <= names

    err, idea = call(server, "add_idea", title="Try curriculum", priority=1)
    assert not err and idea["source"] == "claude-code"
    _, exp = call(server, "create_experiment", name="curriculum-v1", idea_id=idea["id"])
    call(server, "log_metrics", experiment_id=exp["id"], metrics={"loss": 0.4, "acc": 0.8}, step=1)
    call(server, "update_experiment", experiment_id=exp["id"], status="succeeded", results={"acc": 0.8})
    _, report = call(server, "add_report", title="Result", content="# Result\nok")
    assert report["file_path"].endswith(".md")
    _, ctx = call(server, "get_project_context")
    assert ctx["experiments"][0]["latest_metrics"] == {"acc": 0.8, "loss": 0.4}
    assert ctx["reports"][0]["title"] == "Result"
    err, msg = call(server, "update_idea", idea_id=idea["id"], status="nonsense")
    assert err and "status" in msg
    unknown = server.handle({"jsonrpc": "2.0", "id": 9, "method": "nope"})
    assert unknown["error"]["code"] == -32601


def test_unpinned_server_requires_project(store):
    server = PanelMCP(store, None)
    err, msg = call(server, "add_idea", title="x")
    assert err and "project" in msg.lower()
    project = store.create_project("Second")
    err, _ = call(server, "add_idea", title="x", project_id=project["id"])
    assert not err


def test_stdio_roundtrip(cfg):
    env = {**os.environ, "RP_HOME": str(cfg.home), "RP_URL": "http://127.0.0.1:9"}
    msgs = [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "list_projects", "arguments": {}}},
    ]
    out = subprocess.run([sys.executable, "-m", "research_panel", "mcp"], input="\n".join(json.dumps(m) for m in msgs) + "\n",
                         capture_output=True, text=True, env=env, timeout=30)
    replies = [json.loads(line) for line in out.stdout.splitlines()]
    assert [r["id"] for r in replies] == [1, 2]
