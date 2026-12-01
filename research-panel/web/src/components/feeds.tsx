import { Link } from "react-router-dom";
import type { Activity, Agent, ReportSummary, Run } from "../api/types";
import { elapsed, duration, timeAgo, titleCase } from "../lib/format";
import { AgentAvatar } from "../pixel/PixelCanvas";
import { ACTIVITY_ICONS, Empty, StatusBadge } from "./ui";

function activityLink(a: Activity): string | null {
  if (!a.project_id) return null;
  const base = `/projects/${a.project_id}`;
  if (a.ref.report_id) return `${base}/reports/${a.ref.report_id}`;
  if (a.ref.run_id) return `${base}/runs/${a.ref.run_id}`;
  if (a.ref.experiment_id) return `${base}/experiments/${a.ref.experiment_id}`;
  if (a.ref.pipeline_run_id) return `${base}/pipelines`;
  if (a.ref.idea_id) return `${base}/ideas`;
  if (a.ref.paper_id) return `${base}/literature`;
  if (a.ref.note_id) return `${base}/journal`;
  return base;
}

export function ActivityFeed({ items, agents, showProject = false, projectNames = {} }: {
  items: Activity[]; agents: Record<string, Agent>; showProject?: boolean; projectNames?: Record<string, string>;
}) {
  if (!items.length) return <Empty title="No activity yet" sprite={false}>Things your agents and you do show up here.</Empty>;
  return (
    <div className="feed">
      {items.map((a) => {
        const agent = agents[a.actor];
        const link = activityLink(a);
        const body = (
          <>
            {agent ? <AgentAvatar agent={agent} size={26} state="off" /> : <span className="feed-icon">{ACTIVITY_ICONS[a.kind] ?? "•"}</span>}
            <span className="ellipsis">
              {agent && <b style={{ color: agent.color }}>{agent.name} </b>}
              {!agent && a.actor !== "user" && <b>{a.actor} </b>}
              {a.message}
              {showProject && a.project_id && <span className="muted"> · {projectNames[a.project_id] ?? a.project_id}</span>}
            </span>
            <span className="muted small" title={a.ts}>{timeAgo(a.ts)}</span>
          </>
        );
        return link ? <Link key={a.id} to={link} className="feed-item" style={{ color: "inherit", textDecoration: "none" }}>{body}</Link>
          : <div key={a.id} className="feed-item">{body}</div>;
      })}
    </div>
  );
}

export function RunList({ runs, agents, empty = "No runs yet" }: { runs: Run[]; agents: Record<string, Agent>; empty?: string }) {
  if (!runs.length) return <Empty title={empty} sprite={false} />;
  return (
    <div className="list">
      {runs.map((r) => {
        const agent = agents[r.agent_key];
        const live = r.status === "running" || r.status === "queued";
        return (
          <Link key={r.id} to={`/projects/${r.project_id}/runs/${r.id}`} className="list-item">
            <AgentAvatar agent={agent} size={32} state={r.status === "running" ? "working" : r.status === "failed" ? "error" : "off"} />
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="ellipsis" style={{ fontWeight: 500 }}>{r.title}</div>
              <div className="muted small ellipsis">
                {agent?.name ?? r.agent_key}
                {live && r.activity ? ` · ${r.activity}` : ` · ${timeAgo(r.created_at)}`}
                {r.status === "running" && ` · ${duration(elapsed(r.started_at))}`}
              </div>
            </div>
            <StatusBadge status={r.status} />
          </Link>
        );
      })}
    </div>
  );
}

const KIND_TONE: Record<string, string> = {
  literature_review: "green", ideas: "amber", plan: "blue", review: "red", code: "cyan", experiment_report: "violet", draft: "violet",
};

export function ReportList({ reports, agents, showProject, projectNames = {} }: {
  reports: ReportSummary[]; agents: Record<string, Agent>; showProject?: boolean; projectNames?: Record<string, string>;
}) {
  if (!reports.length) return <Empty title="No reports yet" sprite={false}>Agent deliverables are saved here automatically.</Empty>;
  return (
    <div className="list">
      {reports.map((r) => (
        <Link key={r.id} to={`/projects/${r.project_id}/reports/${r.id}`} className="list-item">
          <AgentAvatar agent={agents[r.agent_key]} size={30} state="off" />
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="ellipsis" style={{ fontWeight: 500 }}>{r.pinned ? "📌 " : ""}{r.title}</div>
            <div className="muted small ellipsis">
              {agents[r.agent_key]?.name ?? r.agent_key} · {timeAgo(r.created_at)}
              {showProject && ` · ${projectNames[r.project_id] ?? r.project_id}`}
            </div>
          </div>
          <span className={`badge tone-${KIND_TONE[r.kind] ?? "gray"}`}>{titleCase(r.kind)}</span>
        </Link>
      ))}
    </div>
  );
}
