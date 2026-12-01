import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { Bars, LineChart, StackBar } from "../../components/charts";
import { ActivityFeed, ReportList, RunList } from "../../components/feeds";
import { Card, Empty, Kpi, Loading, StatusBadge } from "../../components/ui";
import { compact, money, sum, titleCase } from "../../lib/format";
import { useAgents } from "../../lib/queries";
import { AgentAvatar } from "../../pixel/PixelCanvas";
import { PipelineProgress } from "./Pipelines";

const EXP_COLORS: Record<string, string> = { planned: "#3b82f6", running: "#8b5cf6", succeeded: "#22c55e", failed: "#ef4444", abandoned: "#64748b" };
const IDEA_COLORS: Record<string, string> = { new: "#3b82f6", exploring: "#06b6d4", promising: "#8b5cf6", adopted: "#22c55e", rejected: "#64748b" };

export function Monitor() {
  const { pid = "" } = useParams();
  const { data, isLoading } = useQuery({ queryKey: ["monitor", pid], queryFn: () => api.monitor(pid) });
  const { byKey } = useAgents();
  const [expId, setExpId] = useState<string | null>(null);
  if (isLoading || !data) return <Loading />;
  const st = data.stats;
  const runs = st.runs;
  const withMetrics = data.experiments.filter((e) => data.series[e.id]);
  const selected = expId ?? (withMetrics.find((e) => e.status === "running") ?? withMetrics[0])?.id?.toString() ?? null;
  const series = selected ? data.series[selected] ?? {} : {};
  const activePipeline = data.pipelines.find((p) => p.status === "running" || p.status === "waiting_approval");

  // last 14 days of activity
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(Date.now() - (13 - i) * 86400_000).toISOString().slice(0, 10);
    return { day: d, n: data.daily_activity.find((x) => x.day === d)?.n ?? 0 };
  });

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="grid grid-4">
        <Kpi label="Ideas" value={sum(st.ideas)} accent="#f59e0b"
          sub={<StackBar parts={Object.entries(st.ideas).map(([k, v]) => ({ label: k, value: v, color: IDEA_COLORS[k] }))} />} />
        <Kpi label="Experiments" value={sum(st.experiments)} accent="#8b5cf6"
          sub={<StackBar parts={Object.entries(st.experiments).map(([k, v]) => ({ label: k, value: v, color: EXP_COLORS[k] }))} />} />
        <Kpi label="Papers · Reports" value={`${sum(st.papers)} · ${st.reports}`} sub={`${st.papers.key ?? 0} key papers · ${st.notes} notes`} accent="#22c55e" />
        <Kpi label="Agent runs" value={runs.total} accent="#06b6d4"
          sub={`${runs.ok} ok · ${runs.failed} failed · ${money(runs.cost)} · ${compact(runs.input_tokens + runs.output_tokens)} tok`} />
      </div>

      {activePipeline && (
        <Card title={<>⛓ {activePipeline.name} <StatusBadge status={activePipeline.status} /></>}
          actions={<Link className="btn sm" to={`/projects/${pid}/pipelines`}>Open</Link>}>
          <PipelineProgress pr={activePipeline} />
        </Card>
      )}

      <div className="grid grid-3">
        <Card className="span-2" title="Experiment metrics" actions={
          withMetrics.length > 0 && (
            <select className="input" style={{ width: 240 }} value={selected ?? ""} onChange={(e) => setExpId(e.target.value)}>
              {withMetrics.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.status})</option>)}
            </select>
          )}>
          {withMetrics.length === 0 ? (
            <Empty title="No metrics yet" sprite={false}>Agents log metrics with the <code>log_metric</code> tool; they appear here live.</Empty>
          ) : (
            <>
              <LineChart normalize={Object.keys(series).length > 1}
                series={Object.entries(series).map(([name, points]) => ({ name, points }))} height={220} />
              {Object.keys(series).length > 1 && <div className="muted small" style={{ marginTop: 4 }}>Series are normalized to 0–100% so they share an axis; hover for raw values.</div>}
            </>
          )}
        </Card>
        <Card title="Working now" pad={false}>
          <RunList runs={data.active_runs} agents={byKey} empty="All agents idle" />
        </Card>
      </div>

      <div className="grid grid-3">
        <Card title="Experiments" pad={false} actions={<Link to={`/projects/${pid}/experiments`} className="btn ghost sm">All →</Link>}>
          {data.experiments.length === 0 ? <Empty title="No experiments" sprite={false} /> : (
            <div className="list">
              {data.experiments.slice(0, 7).map((e) => (
                <Link key={e.id} to={`/projects/${pid}/experiments/${e.id}`} className="list-item">
                  <span className="ellipsis grow">{e.name}</span>
                  {Object.entries(e.results).slice(0, 1).map(([k, v]) => <span key={k} className="muted small mono">{k}={String(v)}</span>)}
                  <StatusBadge status={e.status} />
                </Link>
              ))}
            </div>
          )}
        </Card>
        <Card title="Latest reports" pad={false} actions={<Link to={`/projects/${pid}/reports`} className="btn ghost sm">All →</Link>}>
          <ReportList reports={data.reports} agents={byKey} />
        </Card>
        <Card title="Team" pad={false}>
          {data.cost_by_agent.length === 0 ? <Empty title="No agent runs yet" sprite={false} /> : (
            <div className="list">
              {data.cost_by_agent.map((c) => (
                <div key={c.agent_key} className="list-item">
                  <AgentAvatar agent={byKey[c.agent_key]} size={30} state="off" />
                  <span className="grow">{byKey[c.agent_key]?.name ?? titleCase(c.agent_key)}</span>
                  <span className="muted small">{c.ok}/{c.runs} ok</span>
                  <span className="small mono">{money(c.cost)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid-3">
        <Card title="Activity (14 days)">
          <Bars values={days.map((d) => d.n)} labels={days.map((d) => d.day)} />
          <div className="row muted small" style={{ marginTop: 6 }}><span>{days[0].day.slice(5)}</span><span className="grow" /><span>today</span></div>
        </Card>
        <Card className="span-2" title="Timeline" pad={false}>
          <div className="scroll-y" style={{ maxHeight: 360 }}><ActivityFeed items={data.activity} agents={byKey} /></div>
        </Card>
      </div>
    </div>
  );
}
