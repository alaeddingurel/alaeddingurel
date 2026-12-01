"""`rp` command line: serve the panel, run the MCP server, set up Claude Code, inspect state."""
from __future__ import annotations

import argparse
import json
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser

from .config import load_config


def _api(cfg, method: str, path: str, body: dict | None = None):
    req = urllib.request.Request(cfg.base_url + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read() or b"null")


def cmd_serve(args) -> None:
    import uvicorn

    cfg = load_config()
    cfg.host, cfg.port = args.host or cfg.host, args.port or cfg.port
    from .api.app import create_app

    url = f"http://{'localhost' if cfg.host in ('127.0.0.1', '0.0.0.0') else cfg.host}:{cfg.port}"
    print(f"🔬 Research Panel → {url}   (data: {cfg.home})")
    if args.open:
        threading.Thread(target=lambda: (time.sleep(1.2), webbrowser.open(url)), daemon=True).start()
    uvicorn.run(create_app(cfg), host=cfg.host, port=cfg.port, log_level="warning")


def cmd_mcp(args) -> None:
    from .mcp_server import serve

    serve(args.project)


def cmd_install(args) -> None:
    from .integration import install_claude_integration
    from .store import Store

    cfg = load_config()
    store = Store(cfg)
    result = install_claude_integration(cfg, {a["key"]: a for a in store.list_agents()}, register_mcp=not args.no_mcp)
    print("Slash commands installed:")
    for path in result["commands"]:
        print("  ", path)
    if result["mcp"]:
        print("MCP:", result["mcp"])
    print("\nIn any Claude Code session you can now use /rp-lit-review, /rp-plan, /rp-review, ... and the research-panel tools.")


def cmd_doctor(_args) -> None:
    from .integration import doctor
    from .store import Store

    cfg = load_config()
    report = doctor(cfg, Store(cfg).get_settings())
    for check in report["checks"]:
        print(f"{'✔' if check['ok'] else '✖'} {check['name']}: {check['detail']}")
    print(f"Platform: {report['platform']['system']} {report['platform']['release']}"
          f"{' (WSL)' if report['platform']['wsl'] else ''}")
    print(f"Register MCP manually: {report['mcp_add_command']}")


def cmd_demo(_args) -> None:
    from .demo import seed_demo
    from .store import Store

    project = seed_demo(Store(load_config()))
    print(f"Demo project created: {project['name']} ({project['id']}) → {project['workspace']}")


def cmd_new(args) -> None:
    from .store import Store

    project = Store(load_config()).create_project(args.name, question=args.question or "", description=args.description or "")
    print(f"Created {project['id']} → {project['workspace']}\nOpen it in Claude Code:  cd {project['workspace']} && claude")


def cmd_status(_args) -> None:
    from .store import Store

    store = Store(load_config())
    for p in store.list_projects():
        st = store.project_stats(p["id"])
        active = st["runs"].get("active", 0)
        print(f"● {p['name']} [{p['status']}] ({p['id']})")
        print(f"    ideas {sum(st['ideas'].values())} · experiments {sum(st['experiments'].values())} · "
              f"papers {sum(st['papers'].values())} · reports {st['reports']} · runs {st['runs'].get('total', 0)}"
              f"{f' · {active} active' if active else ''} · ${st['runs'].get('cost', 0):.2f}")
    for r in store.list_runs(status="active"):
        print(f"  ▶ run #{r['id']} {r['agent_key']}: {r['title']} — {r['activity']}")


def cmd_run(args) -> None:
    cfg = load_config()
    try:
        run = _api(cfg, "POST", f"/api/projects/{args.project}/runs", {"agent_key": args.agent, "prompt": args.prompt})
    except urllib.error.URLError as exc:
        sys.exit(f"Panel server not reachable at {cfg.base_url} ({exc}). Start it with `rp serve`.")
    print(f"Queued run #{run['id']} → {cfg.base_url}/projects/{args.project}/runs/{run['id']}")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="rp", description="Research Panel — multi-agent research with Claude Code")
    sub = parser.add_subparsers(dest="command")

    p = sub.add_parser("serve", help="start the web panel (default)")
    p.add_argument("--host"); p.add_argument("--port", type=int)
    p.add_argument("--open", action="store_true", help="open the browser")
    p.set_defaults(func=cmd_serve)

    p = sub.add_parser("mcp", help="run the MCP server on stdio (used by Claude Code)")
    p.add_argument("--project", help="pin to a project id")
    p.set_defaults(func=cmd_mcp)

    p = sub.add_parser("install-claude", help="install /rp-* slash commands and register the MCP server in Claude Code")
    p.add_argument("--no-mcp", action="store_true", help="only install slash commands")
    p.set_defaults(func=cmd_install)

    sub.add_parser("doctor", help="check Claude Code, paths and the web build").set_defaults(func=cmd_doctor)
    sub.add_parser("demo", help="create a demo project with sample data").set_defaults(func=cmd_demo)
    sub.add_parser("status", help="print projects and active runs").set_defaults(func=cmd_status)

    p = sub.add_parser("new", help="create a project")
    p.add_argument("name"); p.add_argument("--question"); p.add_argument("--description")
    p.set_defaults(func=cmd_new)

    p = sub.add_parser("run", help="queue an agent run on the running panel")
    p.add_argument("project"); p.add_argument("agent"); p.add_argument("prompt")
    p.set_defaults(func=cmd_run)

    args = parser.parse_args(argv)
    if not getattr(args, "func", None):
        args = parser.parse_args(["serve", *(argv or sys.argv[1:])])
    args.func(args)


if __name__ == "__main__":
    main()
