from pathlib import Path

from research_panel.runner.claude_cli import build_argv
from research_panel.runner.base import RunSpec
from research_panel.runner.events import StreamParser, tool_label
from research_panel.runner.manager import VERDICT_RE, extract_title

FIXTURE = Path(__file__).parent / "fixtures" / "stream_sample.jsonl"


def test_parses_real_claude_stream():
    parser = StreamParser()
    steps = []
    for line in FIXTURE.read_text().splitlines():
        steps += parser.feed_line(line)
    kinds = [s["kind"] for s in steps]
    assert kinds[0] == "system"
    assert "tool_use" in kinds and "tool_result" in kinds and "text" in kinds
    assert kinds[-1] == "result"
    assert parser.session_id
    assert parser.final_text.strip()
    assert parser.result["cost_usd"] >= 0
    tool = next(s for s in steps if s["kind"] == "tool_use")
    assert tool["title"].startswith("$ ")


def test_ignores_unknown_and_garbage_lines():
    parser = StreamParser()
    assert parser.feed_line("") == []
    assert parser.feed_line('{"type": "something_new", "x": 1}') == []
    assert parser.feed_line("not json")[0]["kind"] == "system"


def test_error_result():
    parser = StreamParser()
    steps = parser.feed({"type": "result", "subtype": "error_max_turns", "is_error": True, "result": "too long"})
    assert steps[0]["kind"] == "error"
    assert parser.is_error


def test_tool_labels():
    assert tool_label("WebSearch", {"query": "graph neural nets"})[0] == "Web search: graph neural nets"
    assert "Reading" in tool_label("Read", {"file_path": "/x/y/train.py"})[1]
    assert tool_label("mcp__research-panel__add_paper", {"title": "Attention"})[0].startswith("Panel · add paper")


def test_title_and_verdict_helpers():
    assert extract_title("intro\n# My Report\nbody", "x") == "My Report"
    assert extract_title("no heading", "fallback") == "fallback"
    assert VERDICT_RE.search("...\nVERDICT: **REVISE**").group(1) == "REVISE"


def test_build_argv(cfg):
    spec = RunSpec(run_id=1, project={"id": "p"}, agent={}, system_prompt="sys", prompt="task", cwd="/tmp",
                   allowed_tools=["Read", "Bash"], model="sonnet", resume_session="abc")
    argv = build_argv("claude", spec, {"permission_mode": "acceptEdits", "max_budget_usd": 2}, cfg)
    assert argv[:2] == ["claude", "-p"]
    assert "--resume" in argv and "abc" in argv
    assert argv[argv.index("--allowedTools") + 1] == "Read,Bash"
    assert argv[argv.index("--max-budget-usd") + 1] == "2"
    skip = build_argv("claude", spec, {"skip_permissions": True}, cfg)
    assert "--dangerously-skip-permissions" in skip and "--allowedTools" not in skip
