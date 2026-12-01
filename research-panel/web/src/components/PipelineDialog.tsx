import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import type { ContextRef } from "../api/types";
import { useAgents } from "../lib/queries";
import { errorText, useToast } from "../lib/toast";
import { AgentSprite } from "../pixel/PixelCanvas";
import { ContextPicker } from "./ContextPicker";
import { Field, Modal } from "./ui";

export function PipelineDialog({ pid, onClose, goal: initialGoal = "" }: { pid: string; onClose: () => void; goal?: string }) {
  const templates = useQuery({ queryKey: ["pipelineTemplates"], queryFn: api.pipelineTemplates });
  const { byKey } = useAgents();
  const [key, setKey] = useState("lit_ideas");
  const [goal, setGoal] = useState(initialGoal);
  const [context, setContext] = useState<ContextRef[]>([]);
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const tpl = templates.data?.find((t) => t.key === key);

  const start = useMutation({
    mutationFn: () => api.startPipeline(pid, { template_key: key, goal, context }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pipelineRuns"] });
      toast("Pipeline started", "success");
      onClose();
      navigate(`/projects/${pid}/pipelines`);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  return (
    <Modal title="Run a pipeline" onClose={onClose} wide footer={
      <>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!goal.trim() || !tpl || start.isPending} onClick={() => start.mutate()}>Start pipeline</button>
      </>
    }>
      <div className="grid grid-2" style={{ gap: 8 }}>
        {(templates.data ?? []).map((t) => (
          <button key={t.key} type="button" className="card hoverable card-pad" onClick={() => setKey(t.key)}
            style={{ textAlign: "left", color: "inherit", font: "inherit", padding: 12, borderColor: t.key === key ? "var(--accent)" : undefined, background: t.key === key ? "var(--accent-soft)" : undefined }}>
            <b>{t.name}</b>
            <div className="muted small clamp-2">{t.description}</div>
            <div className="row" style={{ marginTop: 8, gap: 2 }}>
              {t.stages.map((s, i) => byKey[s.agent] && <AgentSprite key={i} sprite={byKey[s.agent].sprite} state="off" scale={1} title={byKey[s.agent].name} />)}
            </div>
          </button>
        ))}
      </div>
      {tpl && (
        <ol className="small" style={{ margin: 0, paddingLeft: 18, color: "var(--text-2)" }}>
          {tpl.stages.map((s, i) => (
            <li key={i}><b>{byKey[s.agent]?.name ?? s.agent}</b> — {s.instruction}{s.approval && <span className="badge tone-amber" style={{ marginLeft: 6 }}>approval gate</span>}</li>
          ))}
        </ol>
      )}
      <Field label="Goal" hint="Every stage sees this goal plus the reports of the previous stages.">
        <textarea className="input" rows={3} autoFocus value={goal} onChange={(e) => setGoal(e.target.value)}
          placeholder="e.g. Find out whether curriculum learning speeds up training of small transformers on code" />
      </Field>
      <Field label="Extra context (optional)">
        <ContextPicker pid={pid} value={context} onChange={setContext} />
      </Field>
    </Modal>
  );
}
