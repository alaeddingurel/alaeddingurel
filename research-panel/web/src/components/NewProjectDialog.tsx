import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { errorText, useToast } from "../lib/toast";
import { COLORS, Field, Modal, PROJECT_ICONS } from "./ui";

export function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [question, setQuestion] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [icon, setIcon] = useState(PROJECT_ICONS[0]);
  const [workspace, setWorkspace] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();

  const create = useMutation({
    mutationFn: () => api.createProject({
      name, question, description, color, icon,
      tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
      workspace: workspace.trim() || undefined,
    }),
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      toast(`Project “${p.name}” created`, "success");
      onClose();
      navigate(`/projects/${p.id}/lab`);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  return (
    <Modal title="New research project" onClose={onClose} footer={
      <>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!name.trim() || create.isPending} onClick={() => create.mutate()}>Create project</button>
      </>
    }>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div className="proj-icon" style={{ background: `${color}22`, width: 42, height: 42, fontSize: 22 }}>{icon}</div>
        <div className="grow">
          <Field label="Name"><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Efficient long-context retrieval" /></Field>
        </div>
      </div>
      <Field label="Research question" hint="Agents see this in every task.">
        <textarea className="input" rows={2} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="What do you want to find out?" />
      </Field>
      <Field label="Description"><textarea className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Background, constraints, compute budget, deadlines…" /></Field>
      <Field label="Tags" hint="Comma separated"><input className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="nlp, retrieval, workshop" /></Field>
      <div className="row wrap" style={{ gap: 18 }}>
        <Field label="Color">
          <div className="swatches">{COLORS.map((c) => <span key={c} className={`swatch ${c === color ? "on" : ""}`} style={{ background: c }} onClick={() => setColor(c)} />)}</div>
        </Field>
        <Field label="Icon">
          <div className="swatches">{PROJECT_ICONS.map((i) => <span key={i} className={`swatch ${i === icon ? "on" : ""}`} style={{ display: "grid", placeItems: "center", background: "var(--surface-3)" }} onClick={() => setIcon(i)}>{i}</span>)}</div>
        </Field>
      </div>
      <button type="button" className="toggle" onClick={() => setAdvanced(!advanced)}>{advanced ? "▾" : "▸"} Advanced</button>
      {advanced && (
        <Field label="Existing folder as workspace" hint="Optional. Use an existing repo (e.g. /home/me/my-research). Default: a new folder under the panel's data directory.">
          <input className="input mono" value={workspace} onChange={(e) => setWorkspace(e.target.value)} placeholder="/home/you/research/my-repo" />
        </Field>
      )}
    </Modal>
  );
}
