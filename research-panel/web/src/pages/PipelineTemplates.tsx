import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api/client";
import type { PipelineTemplate, Stage } from "../api/types";
import { Badge, Card, Field, Modal } from "../components/ui";
import { useAgents } from "../lib/queries";
import { errorText, useToast } from "../lib/toast";
import { AgentSprite } from "../pixel/PixelCanvas";

export function PipelineTemplates() {
  const { data: templates = [] } = useQuery({ queryKey: ["pipelineTemplates"], queryFn: api.pipelineTemplates });
  const { byKey } = useAgents();
  const [editing, setEditing] = useState<Partial<PipelineTemplate> | null>(null);
  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <h1>Pipelines</h1>
          <p>Reusable multi-agent workflows. Each stage gets the goal plus every earlier stage's report. Add approval gates where you want to review before the next agent starts.</p>
        </div>
        <button className="btn primary" onClick={() => setEditing({ name: "", description: "", stages: [{ agent: "scout", instruction: "", approval: false }] })}>＋ New pipeline</button>
      </div>
      <div className="grid grid-2">
        {templates.map((t) => (
          <Card key={t.key} title={<span className="row">{t.name}{t.builtin ? <Badge>built-in</Badge> : <Badge tone="violet">custom</Badge>}</span>}
            actions={<button className="btn sm" onClick={() => setEditing(t)}>Edit</button>}>
            <div className="muted small" style={{ marginBottom: 10 }}>{t.description}</div>
            <ol style={{ margin: 0, paddingLeft: 0, listStyle: "none" }} className="stack">
              {t.stages.map((s, i) => (
                <li key={i} className="row small" style={{ gap: 10 }}>
                  <span className="muted" style={{ width: 16 }}>{i + 1}</span>
                  {byKey[s.agent] && <AgentSprite sprite={byKey[s.agent].sprite} state="off" scale={1.5} />}
                  <b style={{ minWidth: 90 }}>{byKey[s.agent]?.name ?? s.agent}</b>
                  <span className="ellipsis grow" title={s.instruction}>{s.instruction}</span>
                  {s.approval && <Badge tone="amber">gate</Badge>}
                </li>
              ))}
            </ol>
          </Card>
        ))}
      </div>
      {editing && <TemplateEditor tpl={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function TemplateEditor({ tpl, onClose }: { tpl: Partial<PipelineTemplate>; onClose: () => void }) {
  const { agents } = useAgents();
  const [name, setName] = useState(tpl.name ?? "");
  const [description, setDescription] = useState(tpl.description ?? "");
  const [stages, setStages] = useState<Stage[]>(tpl.stages ?? []);
  const qc = useQueryClient();
  const toast = useToast();
  const done = () => { qc.invalidateQueries({ queryKey: ["pipelineTemplates"] }); onClose(); };
  const save = useMutation({
    mutationFn: () => api.savePipelineTemplate({ key: tpl.key, name, description, stages: stages.map(({ agent, instruction, approval }) => ({ agent, instruction, approval })) }),
    onSuccess: () => { toast("Pipeline saved", "success"); done(); },
    onError: (e) => toast(errorText(e), "error"),
  });
  const remove = useMutation({ mutationFn: () => api.deletePipelineTemplate(tpl.key!), onSuccess: done });
  const set = (i: number, patch: Partial<Stage>) => setStages(stages.map((s, j) => (i === j ? { ...s, ...patch } : s)));
  const moveStage = (i: number, d: number) => {
    const next = [...stages];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setStages(next);
  };

  return (
    <Modal title={tpl.key ? `Edit “${tpl.name}”` : "New pipeline"} onClose={onClose} wide footer={
      <>
        {tpl.key && <button className="btn danger" onClick={() => confirm("Delete this pipeline template?") && remove.mutate()}>Delete</button>}
        <span className="grow" />
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!name.trim() || !stages.length || stages.some((s) => !s.instruction.trim())} onClick={() => save.mutate()}>Save</button>
      </>
    }>
      <div className="grid grid-2">
        <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Description"><input className="input" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      </div>
      <div className="stack">
        {stages.map((s, i) => (
          <div key={i} className="card card-pad" style={{ boxShadow: "none" }}>
            <div className="row">
              <b className="muted">{i + 1}</b>
              <select className="input" style={{ width: 200 }} value={s.agent} onChange={(e) => set(i, { agent: e.target.value })}>
                {agents.map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}
              </select>
              <label className="check small"><input type="checkbox" checked={s.approval} onChange={(e) => set(i, { approval: e.target.checked })} />pause for approval after</label>
              <span className="grow" />
              <button className="btn ghost sm" disabled={i === 0} onClick={() => moveStage(i, -1)}>↑</button>
              <button className="btn ghost sm" disabled={i === stages.length - 1} onClick={() => moveStage(i, 1)}>↓</button>
              <button className="btn ghost sm" onClick={() => setStages(stages.filter((_, j) => j !== i))}>✕</button>
            </div>
            <textarea className="input" rows={2} style={{ marginTop: 8, minHeight: 0 }} placeholder="What should this stage do?" value={s.instruction} onChange={(e) => set(i, { instruction: e.target.value })} />
          </div>
        ))}
        <button className="btn" onClick={() => setStages([...stages, { agent: "critic", instruction: "", approval: false }])}>＋ Add stage</button>
      </div>
    </Modal>
  );
}
