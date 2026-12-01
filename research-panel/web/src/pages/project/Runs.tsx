import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { Empty, StatusBadge } from "../../components/ui";
import { compact, duration, elapsed, money, timeAgo } from "../../lib/format";
import { useAgents } from "../../lib/queries";
import { AgentAvatar } from "../../pixel/PixelCanvas";
import { RunDetail } from "./RunDetail";

export function Runs() {
  const { pid = "", runId } = useParams();
  if (runId) return <RunDetail id={Number(runId)} pid={pid} />;
  return <RunHistory pid={pid} />;
}

function RunHistory({ pid }: { pid: string }) {
  const { agents, byKey } = useAgents();
  const [agent, setAgent] = useState("");
  const [status, setStatus] = useState("");
  const navigate = useNavigate();
  const { data: runs = [] } = useQuery({
    queryKey: ["runs", pid, agent, status],
    queryFn: () => api.runs(pid, { agent: agent || undefined, status: status || undefined }),
  });

  return (
    <div className="stack">
      <div className="row wrap">
        <select className="input" style={{ width: 190 }} value={agent} onChange={(e) => setAgent(e.target.value)}>
          <option value="">All agents</option>
          {agents.map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}
        </select>
        {["", "active", "succeeded", "failed", "cancelled"].map((s) => (
          <span key={s} className={`chip ${status === s ? "on" : ""}`} onClick={() => setStatus(s)}>{s || "all"}</span>
        ))}
      </div>
      <div className="card">
        {runs.length === 0 ? <Empty title="No runs yet">Assign a task from the Lab to get your agents working.</Empty> : (
          <table className="table">
            <thead><tr><th>Agent</th><th>Task</th><th>Status</th><th>Duration</th><th>Tokens</th><th>Cost</th><th>Started</th></tr></thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id} className="clickable" onClick={() => navigate(`/projects/${pid}/runs/${r.id}`)}>
                  <td><div className="row"><AgentAvatar agent={byKey[r.agent_key]} size={28} state={r.status === "running" ? "working" : "off"} />{byKey[r.agent_key]?.name ?? r.agent_key}</div></td>
                  <td style={{ maxWidth: 420 }}>
                    <div className="ellipsis">{r.title}</div>
                    {r.status === "running" && <div className="small ellipsis" style={{ color: "var(--accent-2)" }}>{r.activity}</div>}
                    {r.pipeline_run_id && <span className="badge tone-violet" style={{ marginTop: 2 }}>pipeline</span>}
                  </td>
                  <td><StatusBadge status={r.status} /></td>
                  <td className="small">{r.status === "running" ? duration(elapsed(r.started_at)) : duration(r.duration_ms || elapsed(r.started_at, r.finished_at))}</td>
                  <td className="small muted">{compact(r.input_tokens + r.output_tokens)}</td>
                  <td className="small mono">{money(r.cost_usd)}</td>
                  <td className="small muted">{timeAgo(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
