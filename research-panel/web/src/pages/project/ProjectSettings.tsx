import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { api } from "../../api/client";
import type { Project } from "../../api/types";
import { Card, COLORS, Field, PROJECT_ICONS } from "../../components/ui";
import { copy } from "../../lib/format";
import { errorText, useToast } from "../../lib/toast";

export function ProjectSettings() {
  const project = useOutletContext<Project>();
  const [form, setForm] = useState({ ...project, tagsText: project.tags.join(", ") });
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const pid = project.id;

  const save = useMutation({
    mutationFn: () => api.updateProject(pid, {
      name: form.name, question: form.question, description: form.description, status: form.status, color: form.color, icon: form.icon,
      tags: form.tagsText.split(",").map((t) => t.trim()).filter(Boolean),
    }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["project"] }); qc.invalidateQueries({ queryKey: ["projects"] }); toast("Project saved", "success"); },
    onError: (e) => toast(errorText(e), "error"),
  });
  const run = (fn: () => Promise<{ message: string }>) => async () => {
    try { toast((await fn()).message, "success"); } catch (e) { toast(errorText(e), "error"); }
  };
  const remove = useMutation({
    mutationFn: (files: boolean) => api.deleteProject(pid, files),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["projects"] }); navigate("/"); },
  });

  return (
    <div className="grid grid-2" style={{ alignItems: "start" }}>
      <Card title="Project">
        <div className="stack">
          <Field label="Name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Research question" hint="Shown to every agent and written into the workspace CLAUDE.md">
            <textarea className="input" rows={3} value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} />
          </Field>
          <Field label="Description"><textarea className="input" rows={5} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <Field label="Tags"><input className="input" value={form.tagsText} onChange={(e) => setForm({ ...form, tagsText: e.target.value })} /></Field>
          <div className="row wrap" style={{ gap: 16 }}>
            <Field label="Status">
              <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Project["status"] })}>
                {["active", "paused", "done", "archived"].map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Color"><div className="swatches">{COLORS.map((c) => <span key={c} className={`swatch ${c === form.color ? "on" : ""}`} style={{ background: c }} onClick={() => setForm({ ...form, color: c })} />)}</div></Field>
          </div>
          <Field label="Icon"><div className="swatches">{PROJECT_ICONS.map((i) => <span key={i} className={`swatch ${i === form.icon ? "on" : ""}`} style={{ display: "grid", placeItems: "center", background: "var(--surface-3)" }} onClick={() => setForm({ ...form, icon: i })}>{i}</span>)}</div></Field>
          <div><button className="btn primary" onClick={() => save.mutate()}>Save changes</button></div>
        </div>
      </Card>
      <div className="stack">
        <Card title="Workspace & Claude Code">
          <div className="stack">
            <div className="muted small">Agents work inside this folder. It's also a ready-made Claude Code project: <code>CLAUDE.md</code>, <code>.mcp.json</code> (research-panel tools) and slash commands like <code>/lit-review</code>, <code>/plan</code>, <code>/review</code>, <code>/run-experiment</code>.</div>
            <div className="codeline"><code>{project.workspace}</code><button className="btn ghost sm" onClick={() => { copy(project.workspace); toast("Copied"); }}>Copy</button></div>
            <div className="codeline"><code>cd "{project.workspace}" && claude</code><button className="btn ghost sm" onClick={() => { copy(`cd "${project.workspace}" && claude`); toast("Copied"); }}>Copy</button></div>
            <div className="row wrap">
              <button className="btn" onClick={run(() => api.openWorkspace(pid, "folder"))}>📂 Open folder</button>
              <button className="btn" onClick={run(() => api.openWorkspace(pid, "vscode"))}>🧑‍💻 Open in VS Code</button>
              <button className="btn" onClick={run(() => api.syncWorkspace(pid))}>↻ Regenerate CLAUDE.md & commands</button>
            </div>
          </div>
        </Card>
        <Card title="Backup">
          <div className="row"><span className="muted small grow">Everything in this project (ideas, experiments with metrics, papers, notes, reports, runs) as a zip.</span><a className="btn" href={`/api/projects/${pid}/export`}>⬇ Export</a></div>
        </Card>
        <Card title="Danger zone">
          <div className="row wrap">
            <button className="btn" onClick={() => api.updateProject(pid, { status: "archived" }).then(() => { qc.invalidateQueries(); toast("Archived"); })}>Archive</button>
            <button className="btn danger" onClick={() => confirm(`Delete “${project.name}” from the panel? Workspace files are kept.`) && remove.mutate(false)}>Delete project</button>
            <button className="btn danger solid" onClick={() => confirm(`Delete “${project.name}” AND its workspace folder? This cannot be undone.`) && remove.mutate(true)}>Delete with files</button>
          </div>
        </Card>
      </div>
    </div>
  );
}
