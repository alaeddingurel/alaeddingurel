import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../api/client";
import type { PipelineRun } from "../../api/types";
import { Card, Empty, StatusBadge } from "../../components/ui";
import { useDialogs } from "../../lib/dialogs";
import { timeAgo } from "../../lib/format";
import { useAgents } from "../../lib/queries";
import { errorText, useToast } from "../../lib/toast";
import { AgentSprite } from "../../pixel/PixelCanvas";

export function PipelineProgress({ pr }: { pr: PipelineRun }) {
  const { byKey } = useAgents();
  return (
    <div className="stepper">
      {pr.stages.map((s, i) => {
        const a = byKey[s.agent];
        const state = s.status === "running" ? "working" : s.status === "succeeded" ? "off" : s.status === "failed" ? "error" : "off";
        const inner = (
          <>
            {s.approval && <span className="gate">GATE</span>}
            <div className="row" style={{ gap: 6 }}>
              {a && <AgentSprite sprite={a.sprite} state={state} scale={1.5} />}
              <b className="ellipsis">{a?.name ?? s.agent}</b>
            </div>
            <div className="row" style={{ marginTop: 4, gap: 4 }}>
              <StatusBadge status={s.status ?? "pending"} />
              {s.verdict && <StatusBadge status={s.verdict} />}
            </div>
          </>
        );
        return s.run_id ? (
          <Link key={i} to={`/projects/${pr.project_id}/runs/${s.run_id}`} className={`stepper-item ${s.status}`} style={{ color: "inherit", textDecoration: "none" }} title={s.instruction}>{inner}</Link>
        ) : (
          <div key={i} className={`stepper-item ${s.status}`} title={s.instruction}>{inner}</div>
        );
      })}
    </div>
  );
}

function PipelineCard({ pr }: { pr: PipelineRun }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [feedback, setFeedback] = useState("");
  const done = pr.stages.filter((s) => s.status === "succeeded").length;
  const call = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pipelineRuns"] }),
    onError: (e) => toast(errorText(e), "error"),
  });
  const current = pr.stages[pr.current_stage];
  return (
    <Card title={<span className="row">⛓ {pr.name} <StatusBadge status={pr.status} /></span>} actions={
      <div className="row">
        <span className="muted small">{done}/{pr.stages.length} · {timeAgo(pr.created_at)}</span>
        {(pr.status === "running" || pr.status === "waiting_approval") && <button className="btn sm danger" onClick={() => confirm("Cancel this pipeline?") && call.mutate(() => api.cancelPipeline(pr.id))}>Cancel</button>}
        {(pr.status === "failed" || pr.status === "cancelled") && <button className="btn sm" onClick={() => call.mutate(() => api.retryPipeline(pr.id))}>↻ Retry stage {pr.current_stage + 1}</button>}
      </div>
    }>
      <div className="small" style={{ marginBottom: 12 }}><span className="muted">Goal:</span> {pr.goal}</div>
      <PipelineProgress pr={pr} />
      {pr.status === "waiting_approval" && (
        <div className="callout warn" style={{ marginTop: 14 }}>
          <div style={{ marginBottom: 8 }}>
            <b>Your call.</b> Stage {pr.current_stage + 1} ({current?.agent}) is done.
            {current?.report_id && <> Read its <Link to={`/projects/${pr.project_id}/reports/${current.report_id}`}>report</Link>, then approve to start stage {pr.current_stage + 2}.</>}
          </div>
          <textarea className="input" rows={2} placeholder="Optional feedback for the next stage (e.g. 'focus on the second idea, skip dataset X')"
            value={feedback} onChange={(e) => setFeedback(e.target.value)} />
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn primary" onClick={() => call.mutate(() => api.approvePipeline(pr.id, feedback))}>✓ Approve & continue</button>
            <button className="btn danger" onClick={() => call.mutate(() => api.cancelPipeline(pr.id))}>Stop here</button>
          </div>
        </div>
      )}
    </Card>
  );
}

export function Pipelines() {
  const { pid = "" } = useParams();
  const dialogs = useDialogs();
  const { data: runs = [] } = useQuery({ queryKey: ["pipelineRuns", pid], queryFn: () => api.pipelineRuns(pid) });
  return (
    <div className="stack">
      <div className="row">
        <div className="muted grow">Pipelines chain agents; each stage receives the previous stages' reports. Approval gates pause for your review.</div>
        <Link className="btn" to="/pipelines">Edit templates</Link>
        <button className="btn primary" onClick={() => dialogs.pipeline(pid)}>＋ Run pipeline</button>
      </div>
      {runs.length === 0 ? <Card><Empty title="No pipelines yet" action={<button className="btn primary" onClick={() => dialogs.pipeline(pid)}>Run your first pipeline</button>} /></Card>
        : runs.map((pr) => <PipelineCard key={pr.id} pr={pr} />)}
    </div>
  );
}
