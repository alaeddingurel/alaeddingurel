import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { StackBar } from "../components/charts";
import { ActivityFeed, ReportList, RunList } from "../components/feeds";
import { Card, Empty, Kpi, Loading, StatusBadge } from "../components/ui";
import { useDialogs } from "../lib/dialogs";
import { money, sum, timeAgo } from "../lib/format";
import { useAgents } from "../lib/queries";
import { AgentSprite } from "../pixel/PixelCanvas";

const IDEA_COLORS: Record<string, string> = { new: "#3b82f6", exploring: "#06b6d4", promising: "#8b5cf6", adopted: "#22c55e", rejected: "#64748b" };

export function Overview() {
  const { data, isLoading } = useQuery({ queryKey: ["overview"], queryFn: api.overview });
  const { byKey, agents } = useAgents();
  const dialogs = useDialogs();
  const navigate = useNavigate();
  if (isLoading || !data) return <div className="page"><Loading /></div>;
  const names = Object.fromEntries(data.projects.map((p) => [p.id, p.name]));
  const visible = data.projects.filter((p) => p.status !== "archived");
  const hour = new Date().getHours();

  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <h1>{hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"} 👋</h1>
          <p>
            {data.totals.active_runs > 0 ? `${data.totals.active_runs} agent run(s) in progress. ` : "All agents are idle. "}
            {data.waiting_pipelines.length > 0 && <b style={{ color: "var(--amber)" }}>{data.waiting_pipelines.length} pipeline(s) waiting for your approval. </b>}
          </p>
        </div>
        <button className="btn primary" onClick={dialogs.newProject}>＋ New project</button>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <Kpi label="Research projects" value={visible.length} sub={`${data.totals.projects - visible.length} archived`} accent="#8b5cf6" />
        <Kpi label="Agents working" value={data.totals.active_runs} sub={`${data.totals.runs} runs total`} accent="#22c55e" />
        <Kpi label="Reports" value={data.totals.reports} sub={`${data.totals.reports_7d} this week`} accent="#3b82f6" />
        <Kpi label="Agent spend" value={money(data.totals.cost)} sub={`${data.totals.experiments_running} experiments running`} accent="#f59e0b" />
      </div>

      {data.waiting_pipelines.length > 0 && (
        <div className="callout warn" style={{ marginBottom: 16 }}>
          {data.waiting_pipelines.map((p) => (
            <div key={p.id} className="row">
              ⏸ <b>{p.name}</b> in <Link to={`/projects/${p.project_id}/pipelines`}>{names[p.project_id]}</Link> finished stage {p.current_stage + 1}/{p.stages.length} and needs your approval.
            </div>
          ))}
        </div>
      )}

      {visible.length === 0 ? (
        <Card>
          <Empty title="Start your first research project" action={<button className="btn primary" onClick={dialogs.newProject}>＋ New project</button>}>
            Each project gets its own workspace, idea board, experiment tracker, literature library and agent team.
          </Empty>
          <div className="row" style={{ justifyContent: "center", gap: 6, paddingBottom: 16 }}>
            {agents.map((a) => <AgentSprite key={a.key} sprite={a.sprite} state="idle" scale={3} title={a.name} />)}
          </div>
        </Card>
      ) : (
        <div className="grid grid-auto" style={{ marginBottom: 16 }}>
          {visible.map((p) => {
            const st = p.stats!;
            const active = p.active_runs ?? [];
            return (
              <div key={p.id} className="card hoverable card-pad" onClick={() => navigate(`/projects/${p.id}`)} style={{ borderTop: `3px solid ${p.color}` }}>
                <div className="row" style={{ marginBottom: 8 }}>
                  <div className="proj-icon" style={{ background: `${p.color}22` }}>{p.icon || "🧪"}</div>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="ellipsis" style={{ fontWeight: 600 }}>{p.name}</div>
                    <div className="muted small">updated {timeAgo(st.last_activity ?? p.updated_at)}</div>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
                <div className="muted small clamp-2" style={{ minHeight: 36 }}>{p.question || p.description || "No research question yet."}</div>
                <div className="row small" style={{ margin: "12px 0 8px", gap: 14, color: "var(--text-2)" }}>
                  <span>💡 {sum(st.ideas)}</span>
                  <span>🧪 {sum(st.experiments)}</span>
                  <span>📄 {sum(st.papers)}</span>
                  <span>📑 {st.reports}</span>
                  <span className="grow" />
                  <span className="muted">{money(st.runs.cost)}</span>
                </div>
                <StackBar parts={Object.entries(st.ideas).map(([k, v]) => ({ label: k, value: v, color: IDEA_COLORS[k] ?? "#64748b" }))} />
                <div className="row" style={{ marginTop: 10, minHeight: 32 }}>
                  {active.length ? active.slice(0, 4).map((r) => byKey[r.agent_key] && (
                    <span key={r.id} className="row small" title={r.activity}>
                      <AgentSprite sprite={byKey[r.agent_key].sprite} state="working" scale={1.5} />
                    </span>
                  )) : <span className="muted small">No agents working</span>}
                  {active.length > 0 && <span className="small ellipsis" style={{ color: "var(--accent-2)" }}>{active[0].activity}</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="grid grid-3">
        <Card title="Working now" pad={false}><RunList runs={data.active_runs} agents={byKey} empty="Nobody is working right now" /></Card>
        <Card title="Latest reports" pad={false}><ReportList reports={data.recent_reports} agents={byKey} showProject projectNames={names} /></Card>
        <Card title="Activity" pad={false}>
          <div className="scroll-y" style={{ maxHeight: 420 }}><ActivityFeed items={data.activity} agents={byKey} showProject projectNames={names} /></div>
        </Card>
      </div>
    </div>
  );
}
