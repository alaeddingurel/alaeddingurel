import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../../api/client";
import { onRunEvent } from "../../api/live";
import type { RunEvent } from "../../api/types";
import { Card, Loading, STEP_ICONS, StatusBadge } from "../../components/ui";
import { compact, copy, dateTime, duration, elapsed, money, timeAgo } from "../../lib/format";
import { Markdown } from "../../lib/markdown";
import { useAgents } from "../../lib/queries";
import { errorText, useToast } from "../../lib/toast";
import { AgentSprite, useFrame } from "../../pixel/PixelCanvas";

function Step({ e, open, onToggle }: { e: RunEvent; open: boolean; onToggle: () => void }) {
  const hasBody = !!e.body && e.kind !== "text";
  const isMono = e.kind === "tool_use" || e.kind === "tool_result";
  return (
    <div className={`step kind-${e.kind} ${e.data?.subagent ? "sub" : ""}`}>
      <span className="step-icon" title={e.kind}>{e.data?.is_error ? "⚠" : STEP_ICONS[e.kind] ?? "•"}</span>
      <div style={{ minWidth: 0 }}>
        {e.kind === "text" ? <Markdown text={e.body} /> : (
          <div className={`step-title ${isMono ? "mono" : ""}`}>
            {hasBody ? <button className="toggle" onClick={onToggle} style={{ color: "inherit", textAlign: "left", font: "inherit" }}>{open ? "▾" : "▸"} {e.title}</button> : e.title}
          </div>
        )}
        {open && hasBody && <div className="step-body"><pre>{e.body}</pre></div>}
      </div>
      <span className="muted small" title={e.ts}>{new Date(e.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
    </div>
  );
}

export function RunDetail({ id, pid }: { id: number; pid: string }) {
  const { data: run, isLoading } = useQuery({ queryKey: ["run", id], queryFn: () => api.run(id) });
  const { byKey } = useAgents();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [live, setLive] = useState<RunEvent[]>([]);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [showResults, setShowResults] = useState(true);
  const [showStatus, setShowStatus] = useState(false);
  const [follow, setFollow] = useState(true);
  const [message, setMessage] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  useFrame(run?.status === "running"); // re-render every tick so the elapsed time stays fresh

  useEffect(() => {
    setLive([]);
    return onRunEvent(id, (e) => setLive((prev) => [...prev, e]));
  }, [id]);

  const events = useMemo(() => {
    const bySeq = new Map<number, RunEvent>();
    [...(run?.events ?? []), ...live].forEach((e) => bySeq.set(e.seq, e));
    return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
  }, [run?.events, live]);

  useEffect(() => {
    if (follow && run?.status === "running") bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [events.length, follow, run?.status]);

  const report = useQuery({ queryKey: ["reports", "one", run?.report_id], queryFn: () => api.report(run!.report_id!), enabled: !!run?.report_id });
  const act = (fn: () => Promise<{ id: number }>, msg: string, go = false) => async () => {
    try {
      const r = await fn();
      toast(msg, "success");
      qc.invalidateQueries({ queryKey: ["run"] });
      if (go) navigate(`/projects/${pid}/runs/${r.id}`);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };
  const followUp = useMutation({
    mutationFn: () => api.followUp(id, message),
    onSuccess: (r) => { setMessage(""); navigate(`/projects/${pid}/runs/${r.id}`); },
    onError: (e) => toast(errorText(e), "error"),
  });

  if (isLoading || !run) return <Loading />;
  const agent = byKey[run.agent_key];
  const active = run.status === "running" || run.status === "queued";
  const visible = events.filter((e) => (showResults || e.kind !== "tool_result") && (showStatus || e.kind !== "status"));
  const promptEvent = events.find((e) => e.seq === 1 && e.kind === "system");
  const tools = events.filter((e) => e.kind === "tool_use").length;

  return (
    <div className="grid" style={{ gridTemplateColumns: "minmax(0, 1fr) 300px", alignItems: "start" }}>
      <div className="stack" style={{ minWidth: 0 }}>
        <div className="card card-pad">
          <div className="row" style={{ alignItems: "flex-start", gap: 14 }}>
            {agent && (
              <div style={{ background: `${agent.color}1f`, border: `1px solid ${agent.color}55`, borderRadius: 12, padding: 6 }}>
                <AgentSprite sprite={agent.sprite} state={run.status === "running" ? "working" : run.status === "succeeded" ? "done" : run.status === "failed" ? "error" : "idle"} scale={3} />
              </div>
            )}
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="row wrap">
                <b style={{ fontSize: 16 }}>{run.title}</b>
                <StatusBadge status={run.status} />
                {run.pipeline_run_id && <Link className="badge tone-violet" to={`/projects/${pid}/pipelines`}>pipeline stage {(run.stage_index ?? 0) + 1}</Link>}
              </div>
              <div className="muted small" style={{ marginTop: 2 }}>
                {agent?.name ?? run.agent_key} · {run.backend || "—"}{run.model ? ` · ${run.model}` : ""} · started {timeAgo(run.started_at ?? run.created_at)}
              </div>
              {run.status === "running" && <div style={{ marginTop: 8, color: "var(--accent-2)", fontWeight: 500 }}><span className="spinner" style={{ width: 11, height: 11, marginRight: 6 }} />{run.activity}</div>}
            </div>
            <div className="row">
              {active && <button className="btn danger" onClick={act(() => api.cancelRun(id), "Cancelling…")}>■ Stop</button>}
              {!active && <button className="btn" onClick={act(() => api.retryRun(id), "Re-queued", true)}>↻ Retry</button>}
              {run.report_id && <Link className="btn primary" to={`/projects/${pid}/reports/${run.report_id}`}>Open report</Link>}
            </div>
          </div>
          {run.error && <div className="callout warn" style={{ marginTop: 12, whiteSpace: "pre-wrap" }}><b>Error.</b> {run.error}</div>}
        </div>

        <Card title={<>Steps <span className="muted small" style={{ fontWeight: 400 }}>{events.length} events · {tools} tool calls</span></>} pad={false} actions={
          <div className="row">
            <label className="check small"><input type="checkbox" checked={showResults} onChange={(e) => setShowResults(e.target.checked)} />tool output</label>
            <label className="check small"><input type="checkbox" checked={showStatus} onChange={(e) => setShowStatus(e.target.checked)} />status notes</label>
            {active && <label className="check small"><input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />follow</label>}
          </div>
        }>
          <div className="timeline">
            {visible.map((e) => <Step key={e.seq} e={e} open={!!open[e.seq]} onToggle={() => setOpen({ ...open, [e.seq]: !open[e.seq] })} />)}
            {run.status === "queued" && <div className="step"><span className="step-icon">⏳</span><div className="muted">Waiting for a free slot (see max concurrent runs in Settings)…</div><span /></div>}
            {run.status === "running" && <div className="step"><span className="step-icon"><span className="spinner" style={{ width: 11, height: 11 }} /></span><div className="muted">{run.activity || "Working…"}</div><span /></div>}
          </div>
          <div ref={bottom} />
        </Card>

        {report.data && (
          <Card title="📑 Report" actions={<Link className="btn sm" to={`/projects/${pid}/reports/${report.data.id}`}>Open</Link>}>
            <Markdown text={report.data.content} />
          </Card>
        )}

        {!active && run.session_id && (
          <Card title="Continue the conversation">
            <div className="stack">
              <textarea className="input" rows={3} value={message} onChange={(e) => setMessage(e.target.value)}
                placeholder={`Ask ${agent?.name ?? "the agent"} a follow-up — it resumes the same Claude Code session with full context.`}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && message.trim()) followUp.mutate(); }} />
              <div className="row"><span className="muted small grow">Ctrl+Enter to send</span><button className="btn primary" disabled={!message.trim() || followUp.isPending} onClick={() => followUp.mutate()}>Send follow-up</button></div>
            </div>
          </Card>
        )}
      </div>

      <div className="stack sticky">
        <Card title="Details">
          <div className="stack small" style={{ gap: 8 }}>
            <div className="row"><span className="muted grow">Duration</span>{duration(run.duration_ms || elapsed(run.started_at, run.finished_at))}</div>
            <div className="row"><span className="muted grow">Cost</span>{money(run.cost_usd)}</div>
            <div className="row"><span className="muted grow">Tokens in / out</span>{compact(run.input_tokens)} / {compact(run.output_tokens)}</div>
            <div className="row"><span className="muted grow">Turns</span>{run.num_turns || "—"}</div>
            <div className="row"><span className="muted grow">Created</span>{dateTime(run.created_at)}</div>
            {run.session_id && (
              <div className="row"><span className="muted grow">Session</span>
                <button className="btn ghost sm mono" title="Copy a command that resumes this session in your terminal"
                  onClick={() => { copy(`claude --resume ${run.session_id}`); toast("Resume command copied", "success"); }}>{run.session_id.slice(0, 8)}… ⧉</button>
              </div>
            )}
          </div>
        </Card>
        {(run.parent_run_id || (run.children ?? []).length > 0) && (
          <Card title="Conversation" pad={false}>
            <div className="list">
              {run.parent_run_id && <Link className="list-item" to={`/projects/${pid}/runs/${run.parent_run_id}`}>↑ Previous turn (run #{run.parent_run_id})</Link>}
              {(run.children ?? []).map((c) => <Link key={c.id} className="list-item" to={`/projects/${pid}/runs/${c.id}`}><span className="ellipsis grow">{c.title}</span><StatusBadge status={c.status} /></Link>)}
            </div>
          </Card>
        )}
        {run.context.length > 0 && (
          <Card title="Context given">
            <div className="stack small" style={{ gap: 4 }}>
              {run.context.map((c) => <div key={`${c.type}-${c.id}`}>{c.type} #{c.id}</div>)}
            </div>
          </Card>
        )}
        <Card title="Prompt" actions={<button className="btn ghost sm" onClick={() => { copy(promptEvent?.body ?? run.prompt); toast("Prompt copied"); }}>Copy</button>}>
          <pre className="small" style={{ whiteSpace: "pre-wrap", margin: 0, maxHeight: 300, overflow: "auto", fontFamily: "var(--mono)" }}>{promptEvent?.body ?? run.prompt}</pre>
        </Card>
      </div>
    </div>
  );
}
