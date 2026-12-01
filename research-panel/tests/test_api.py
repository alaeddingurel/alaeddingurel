from conftest import wait_for


def make_project(client, name="Graph transformers"):
    r = client.post("/api/projects", json={"name": name, "question": "Do graph transformers beat GNNs?"})
    assert r.status_code == 201
    return r.json()


def test_health_and_agents(client):
    assert client.get("/api/health").json()["runner"] == "mock"
    agents = client.get("/api/agents").json()
    assert {a["key"] for a in agents} >= {"scout", "ideator", "planner", "critic", "engineer", "experimenter", "writer"}


def test_project_crud_and_workspace(client, cfg):
    p = make_project(client)
    assert p["id"] == "graph-transformers"
    assert (cfg.projects_dir / p["id"] / "CLAUDE.md").exists()
    assert (cfg.projects_dir / p["id"] / ".claude" / "commands" / "lit-review.md").exists()
    assert make_project(client)["id"] == "graph-transformers-2"  # unique ids
    r = client.patch(f"/api/projects/{p['id']}", json={"status": "paused", "question": "New question?"})
    assert r.json()["status"] == "paused"
    assert "New question?" in (cfg.projects_dir / p["id"] / "CLAUDE.md").read_text()
    assert client.get("/api/projects/nope").status_code == 404


def test_ideas_experiments_metrics_papers_notes(client):
    pid = make_project(client)["id"]
    idea = client.post(f"/api/projects/{pid}/ideas", json={"title": "Positional encodings"}).json()
    assert client.patch(f"/api/ideas/{idea['id']}", json={"status": "promising"}).json()["status"] == "promising"
    assert client.patch(f"/api/ideas/{idea['id']}", json={"status": "bogus"}).status_code == 400
    exp = client.post(f"/api/projects/{pid}/experiments", json={"name": "pe-ablation", "idea_id": idea["id"]}).json()
    for step, v in enumerate([0.5, 0.6, 0.7], 1):
        client.post(f"/api/experiments/{exp['id']}/metrics", json={"key": "acc", "value": v, "step": step})
    client.post(f"/api/experiments/{exp['id']}/metrics", json={"key": "acc", "value": 0.75})  # auto step
    detail = client.get(f"/api/experiments/{exp['id']}").json()
    assert [m["step"] for m in detail["metrics"]] == [1, 2, 3, 4]
    client.patch(f"/api/experiments/{exp['id']}", json={"results": {"acc": 0.75}})
    client.patch(f"/api/experiments/{exp['id']}", json={"results": {"f1": 0.7}})
    assert client.get(f"/api/experiments/{exp['id']}").json()["results"] == {"acc": 0.75, "f1": 0.7}
    paper = client.post(f"/api/projects/{pid}/papers", json={"title": "Graphormer", "year": 2021}).json()
    dup = client.post(f"/api/projects/{pid}/papers", json={"title": "graphormer"}).json()
    assert dup["id"] == paper["id"]
    client.post(f"/api/projects/{pid}/notes", json={"title": "Meeting", "body": "positional encodings matter"})
    hits = client.get("/api/search", params={"q": "positional"}).json()
    assert {h["type"] for h in hits} >= {"idea", "note"}
    monitor = client.get(f"/api/projects/{pid}/monitor").json()
    assert str(exp["id"]) in {str(k) for k in monitor["series"]}
    assert client.get(f"/api/projects/{pid}/export").headers["content-type"] == "application/zip"


def test_run_produces_steps_report_and_side_effects(client):
    pid = make_project(client)["id"]
    run = client.post(f"/api/projects/{pid}/runs", json={"agent_key": "scout", "prompt": "Survey graph transformers"}).json()
    done = wait_for(lambda: (r := client.get(f"/api/runs/{run['id']}").json())["status"] == "succeeded" and r)
    kinds = {e["kind"] for e in done["events"]}
    assert {"system", "tool_use", "result"} <= kinds
    assert done["report_id"] and done["session_id"] and done["cost_usd"] > 0
    report = client.get(f"/api/reports/{done['report_id']}").json()
    assert report["title"].startswith("Literature review")
    assert report["file_path"].endswith(".md")
    assert len(client.get(f"/api/projects/{pid}/papers").json()) >= 3  # agent registered papers

    follow = client.post(f"/api/runs/{run['id']}/followup", json={"message": "Add two more papers"}).json()
    assert follow["parent_run_id"] == run["id"] and follow["session_id"] == done["session_id"]
    wait_for(lambda: client.get(f"/api/runs/{follow['id']}").json()["status"] == "succeeded")


def test_cancel_queued_run(client):
    pid = make_project(client)["id"]
    client.put("/api/settings", json={"max_concurrent": 1, "mock_speed": 0.2})
    first = client.post(f"/api/projects/{pid}/runs", json={"agent_key": "critic", "prompt": "slow"}).json()
    second = client.post(f"/api/projects/{pid}/runs", json={"agent_key": "critic", "prompt": "queued"}).json()
    assert client.post(f"/api/runs/{second['id']}/cancel").json()["status"] == "cancelled"
    wait_for(lambda: client.get(f"/api/runs/{first['id']}").json()["status"] == "running")
    client.post(f"/api/runs/{first['id']}/cancel")
    wait_for(lambda: client.get(f"/api/runs/{first['id']}").json()["status"] == "cancelled")


def test_disabled_agent_cannot_run(client):
    pid = make_project(client)["id"]
    client.patch("/api/agents/writer", json={"enabled": False})
    assert client.post(f"/api/projects/{pid}/runs", json={"agent_key": "writer", "prompt": "x"}).status_code == 400
    client.post("/api/agents/writer/reset")
    assert client.get("/api/agents").json()[-1]["enabled"] == 1


def test_pipeline_with_approval_gate(client):
    pid = make_project(client)["id"]
    tpl = client.post("/api/pipelines", json={"name": "Mini", "stages": [
        {"agent": "planner", "instruction": "Plan it", "approval": True},
        {"agent": "critic", "instruction": "Review it"},
    ]}).json()
    pr = client.post(f"/api/projects/{pid}/pipeline-runs", json={"template_key": tpl["key"], "goal": "Test goal"}).json()
    waiting = wait_for(lambda: (p := client.get(f"/api/pipeline-runs/{pr['id']}").json())["status"] == "waiting_approval" and p)
    assert waiting["stages"][0]["report_id"]
    client.post(f"/api/pipeline-runs/{pr['id']}/approve", json={"feedback": "Focus on baselines"})
    final = wait_for(lambda: (p := client.get(f"/api/pipeline-runs/{pr['id']}").json())["status"] == "succeeded" and p)
    assert final["stages"][1]["verdict"] in {"ACCEPT", "REVISE", "REJECT"}
    critic_run = client.get(f"/api/runs/{final['stages'][1]['run_id']}").json()
    assert critic_run["context"][0]["id"] == waiting["stages"][0]["report_id"]  # previous report passed along
    assert "Focus on baselines" in critic_run["prompt"]


def test_overview_and_doctor(client):
    make_project(client)
    ov = client.get("/api/overview").json()
    assert ov["totals"]["projects"] == 1 and ov["activity"]
    assert client.get("/api/doctor").json()["checks"]
