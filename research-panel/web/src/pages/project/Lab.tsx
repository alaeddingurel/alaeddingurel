import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { api } from "../../api/client";
import type { Agent, Project, Run } from "../../api/types";
import { QUICK_TASKS } from "../../components/LaunchDialog";
import { Card, StatusBadge } from "../../components/ui";
import { useDialogs } from "../../lib/dialogs";
import { duration, elapsed, money, sum, timeAgo } from "../../lib/format";
import { useAgents } from "../../lib/queries";
import { PixelCanvas, Station } from "../../pixel/PixelCanvas";
import { drawPlant, drawShelf, type SpriteState } from "../../pixel/sprites";

const RECENT_MS = 15 * 60 * 1000;

function agentState(run?: Run): { state: SpriteState; bubble?: string; tone?: string } {
  if (!run) return { state: "idle" };
  if (run.status === "running") return { state: "working", bubble: run.activity || "Working…" };
  if (run.status === "queued") return { state: "idle", bubble: "Queued…", tone: "queued" };
  const recent = run.finished_at && Date.now() - new Date(run.finished_at).getTime() < RECENT_MS;
  if (recent && run.status === "succeeded") return { state: "done", bubble: "Report ready ✓", tone: "done" };
  if (recent && run.status === "failed") return { state: "error", bubble: "Run failed", tone: "error" };
  return { state: "idle" };
}

export function Lab() {
  const { pid = "" } = useParams();
  const project = useOutletContext<Project>();
  const { agents } = useAgents();
  const runs = useQuery({ queryKey: ["runs", pid, "lab"], queryFn: () => api.runs(pid, {}) });
  const dialogs = useDialogs();
  const navigate = useNavigate();
  const night = new Date().getHours() >= 19 || new Date().getHours() < 7;

  const latest = useMemo(() => {
    const m: Record<string, Run> = {};
    for (const r of runs.data ?? []) {
      const cur = m[r.agent_key];
      // prefer an active run, otherwise the newest
      if (!cur || ((r.status === "running" || r.status === "queued") && cur.status !== "running")) m[r.agent_key] = r;
    }
    return m;
  }, [runs.data]);

  const enabled = agents.filter((a) => a.enabled);
  const working = enabled.filter((a) => latest[a.key]?.status === "running").length;
  const st = project.stats;

  const click = (a: Agent) => {
    const run = latest[a.key];
    if (run && (run.status === "running" || run.status === "queued")) navigate(`/projects/${pid}/runs/${run.id}`);
    else dialogs.launch({ pid, agentKey: a.key });
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="lab">
        <div className="lab-decor" style={{ left: 24 }}>
          <div className={`lab-window ${night ? "night" : ""}`} />
          <PixelCanvas width={14} height={8} scale={5} animated={false} draw={(ctx) => drawShelf(ctx)} />
        </div>
        <div className="lab-board">
          <b>QUESTION:</b> {project.question || project.name}
          <div style={{ marginTop: 4, color: "#475569" }}>
            💡{sum(st?.ideas)} 🧪{sum(st?.experiments)} 📄{sum(st?.papers)} 📑{st?.reports ?? 0} · {working ? `${working} working` : "team idle"}
          </div>
        </div>
        <div className="lab-decor" style={{ right: 24 }}>
          <PixelCanvas width={9} height={8} scale={6} draw={(ctx, f) => drawPlant(ctx, f)} />
        </div>
        <div className="lab-floor">
          {enabled.map((a) => {
            const run = latest[a.key];
            const { state, bubble, tone } = agentState(run);
            return (
              <div key={a.key} className="station" onClick={() => click(a)} title={run?.status === "running" ? "Open live run" : `Assign a task to ${a.name}`}>
                {bubble && <div className={`bubble ${tone ?? ""}`}>{bubble}</div>}
                <Station agent={a} state={state} scale={4} />
                <div className="nameplate"><span style={{ width: 8, height: 8, background: a.color, display: "inline-block" }} />{a.name}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-auto">
        {enabled.map((a) => {
          const run = latest[a.key];
          return (
            <Card key={a.key} title={<span className="row"><span style={{ color: a.color }}>■</span>{a.name} <span className="muted small" style={{ fontWeight: 400 }}>{a.role}</span></span>}
              actions={<button className="btn sm primary" onClick={() => dialogs.launch({ pid, agentKey: a.key })}>Assign</button>}>
              <div className="muted small clamp-2" style={{ minHeight: 36 }}>{a.description}</div>
              {run ? (
                <Link to={`/projects/${pid}/runs/${run.id}`} className="row small" style={{ marginTop: 10, color: "inherit" }}>
                  <StatusBadge status={run.status} />
                  <span className="ellipsis grow">{run.title}</span>
                  <span className="muted">{run.status === "running" ? duration(elapsed(run.started_at)) : timeAgo(run.created_at)}</span>
                </Link>
              ) : <div className="muted small" style={{ marginTop: 10 }}>No runs in this project yet.</div>}
              <div className="row wrap" style={{ marginTop: 10 }}>
                {(QUICK_TASKS[a.key] ?? []).slice(0, 2).map((t) => (
                  <span key={t} className="chip" onClick={() => dialogs.launch({ pid, agentKey: a.key, prompt: t })}>{t}</span>
                ))}
              </div>
              {a.stats && a.stats.runs > 0 && <div className="muted small" style={{ marginTop: 8 }}>{a.stats.runs} runs overall · {money(a.stats.cost)}</div>}
            </Card>
          );
        })}
        <Card title="⛓ Run a pipeline">
          <div className="muted small">Chain agents: literature → ideas → plan → review → code → experiments → write-up, with approval gates where you want them.</div>
          <button className="btn primary" style={{ marginTop: 12 }} onClick={() => dialogs.pipeline(pid)}>Choose a pipeline</button>
        </Card>
      </div>
    </div>
  );
}
