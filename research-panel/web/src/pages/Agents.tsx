import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { Agent } from "../api/types";
import { Badge, COLORS, Field, Modal } from "../components/ui";
import { money } from "../lib/format";
import { useAgents } from "../lib/queries";
import { errorText, useToast } from "../lib/toast";
import { AgentSprite } from "../pixel/PixelCanvas";
import { ACCESSORY_NAMES } from "../pixel/sprites";

const TOOL_OPTIONS = ["Read", "Write", "Edit", "Bash", "Glob", "Grep", "WebSearch", "WebFetch", "NotebookEdit", "Task", "mcp__research-panel"];
const SKINS = ["#f2c9a0", "#e0ac69", "#c68642", "#8d5524", "#f1c27d", "#ffdbac"];

const BLANK: Partial<Agent> = {
  name: "", role: "", description: "", system_prompt: "You are …\n\nDeliverable (final message, Markdown):\n# <title>\n…",
  allowed_tools: ["Read", "Glob", "Grep", "mcp__research-panel"], model: "", effort: "", report_kind: "report",
  color: "#8b5cf6", sprite: { skin: "#f2c9a0", hair: "#1f2937", shirt: "#8b5cf6", pants: "#334155", accessory: "" },
};

export function Agents() {
  const { agents } = useAgents();
  const [editing, setEditing] = useState<Partial<Agent> | null>(null);
  return (
    <div className="page">
      <div className="page-head">
        <div className="grow">
          <h1>Agents</h1>
          <p>Each agent is a Claude Code session with its own role prompt, tool allowlist and look. Edit them to fit your field, or add new specialists (e.g. a statistician or a data curator).</p>
        </div>
        <button className="btn primary" onClick={() => setEditing({ ...BLANK })}>＋ New agent</button>
      </div>
      <div className="grid grid-auto">
        {agents.map((a) => (
          <div key={a.key} className="card hoverable" onClick={() => setEditing(a)} style={{ opacity: a.enabled ? 1 : 0.55 }}>
            <div className="row card-pad" style={{ alignItems: "flex-start", gap: 14 }}>
              <div style={{ background: `${a.color}1f`, borderRadius: 12, padding: 8, border: `1px solid ${a.color}44` }}>
                <AgentSprite sprite={a.sprite} state={a.stats?.active ? "working" : "idle"} scale={3} />
              </div>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row"><b>{a.name}</b>{!a.enabled && <Badge>disabled</Badge>}{!a.builtin && <Badge tone="violet">custom</Badge>}</div>
                <div className="muted small">{a.role}</div>
                <div className="small clamp-3" style={{ marginTop: 6, color: "var(--text-2)" }}>{a.description}</div>
                <div className="row wrap" style={{ marginTop: 8, gap: 4 }}>
                  {a.allowed_tools.map((t) => <span key={t} className="badge tone-gray">{t.replace("mcp__research-panel", "panel tools")}</span>)}
                </div>
                <div className="muted small" style={{ marginTop: 8 }}>
                  {a.stats?.runs ?? 0} runs · {a.stats?.ok ?? 0} ok · {money(a.stats?.cost ?? 0)} · model: {a.model || "default"}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
      {editing && <AgentEditor agent={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function AgentEditor({ agent, onClose }: { agent: Partial<Agent>; onClose: () => void }) {
  const [form, setForm] = useState<Partial<Agent>>(agent);
  const qc = useQueryClient();
  const toast = useToast();
  const isNew = !agent.key;
  useEffect(() => setForm(agent), [agent]);
  const sprite = form.sprite ?? {};
  const setSprite = (k: string, v: string) => setForm({ ...form, sprite: { ...sprite, [k]: v } });
  const done = () => { qc.invalidateQueries({ queryKey: ["agents"] }); onClose(); };

  const save = useMutation({
    mutationFn: () => (isNew ? api.createAgent(form) : api.updateAgent(agent.key!, form)),
    onSuccess: () => { toast("Agent saved", "success"); done(); },
    onError: (e) => toast(errorText(e), "error"),
  });
  const reset = useMutation({ mutationFn: () => api.resetAgent(agent.key!), onSuccess: () => { toast("Restored defaults"); done(); } });
  const remove = useMutation({ mutationFn: () => api.deleteAgent(agent.key!), onSuccess: done, onError: (e) => toast(errorText(e), "error") });
  const toggleTool = (t: string) => {
    const tools = form.allowed_tools ?? [];
    setForm({ ...form, allowed_tools: tools.includes(t) ? tools.filter((x) => x !== t) : [...tools, t] });
  };

  return (
    <Modal title={isNew ? "New agent" : `Edit ${agent.name}`} onClose={onClose} wide footer={
      <>
        {!isNew && agent.builtin ? <button className="btn" onClick={() => confirm("Restore this agent's default prompt, tools and look?") && reset.mutate()}>Reset to default</button> : null}
        {!isNew && !agent.builtin ? <button className="btn danger" onClick={() => confirm("Delete this agent?") && remove.mutate()}>Delete</button> : null}
        {!isNew && <label className="check"><input type="checkbox" checked={!!form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked ? 1 : 0 })} />Enabled</label>}
        <span className="grow" />
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!form.name || !form.role || !form.system_prompt} onClick={() => save.mutate()}>Save</button>
      </>
    }>
      <div className="row" style={{ alignItems: "flex-start", gap: 18 }}>
        <div className="stack" style={{ alignItems: "center", gap: 6 }}>
          <div style={{ background: `${form.color}1f`, borderRadius: 14, padding: 10, border: `1px solid ${form.color}55` }}>
            <AgentSprite sprite={sprite} state="working" scale={5} />
          </div>
          <span className="muted small">live preview</span>
        </div>
        <div className="grow stack">
          <div className="grid grid-2">
            <Field label="Name"><input className="input" value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Role"><input className="input" value={form.role ?? ""} onChange={(e) => setForm({ ...form, role: e.target.value })} /></Field>
          </div>
          <Field label="Short description"><input className="input" value={form.description ?? ""} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <div className="grid grid-3">
            <Field label="Shirt"><input type="color" className="input" style={{ height: 36, padding: 3 }} value={sprite.shirt ?? "#8b5cf6"} onChange={(e) => { setSprite("shirt", e.target.value); }} /></Field>
            <Field label="Hair"><input type="color" className="input" style={{ height: 36, padding: 3 }} value={sprite.hair ?? "#1f2937"} onChange={(e) => setSprite("hair", e.target.value)} /></Field>
            <Field label="Pants"><input type="color" className="input" style={{ height: 36, padding: 3 }} value={sprite.pants ?? "#334155"} onChange={(e) => setSprite("pants", e.target.value)} /></Field>
          </div>
          <div className="row wrap" style={{ gap: 16 }}>
            <Field label="Skin"><div className="swatches">{SKINS.map((s) => <span key={s} className={`swatch ${s === sprite.skin ? "on" : ""}`} style={{ background: s }} onClick={() => setSprite("skin", s)} />)}</div></Field>
            <Field label="Accent color"><div className="swatches">{COLORS.map((c) => <span key={c} className={`swatch ${c === form.color ? "on" : ""}`} style={{ background: c }} onClick={() => setForm({ ...form, color: c })} />)}</div></Field>
          </div>
          <Field label="Accessory">
            <div className="row wrap">
              {["", ...ACCESSORY_NAMES].map((acc) => (
                <span key={acc} className={`chip ${(sprite.accessory ?? "") === acc ? "on" : ""}`} onClick={() => setSprite("accessory", acc)}>{acc || "none"}</span>
              ))}
            </div>
          </Field>
        </div>
      </div>
      <Field label="Role prompt" hint="Appended to Claude Code's system prompt, followed by the panel rules (workspace, MCP tools, 'final message is the report').">
        <textarea className="input code" rows={14} value={form.system_prompt ?? ""} onChange={(e) => setForm({ ...form, system_prompt: e.target.value })} />
      </Field>
      <Field label="Allowed tools" hint="Passed as --allowedTools. 'mcp__research-panel' gives access to the panel tools. Tools not listed are denied in headless runs.">
        <div className="row wrap">
          {Array.from(new Set([...TOOL_OPTIONS, ...(form.allowed_tools ?? [])])).map((t) => (
            <span key={t} className={`chip ${(form.allowed_tools ?? []).includes(t) ? "on" : ""}`} onClick={() => toggleTool(t)}>{t}</span>
          ))}
        </div>
        <input className="input mono" style={{ marginTop: 8 }} placeholder='Add a rule, e.g. Bash(python *) and press Enter'
          onKeyDown={(e) => { const v = (e.target as HTMLInputElement).value.trim(); if (e.key === "Enter" && v) { toggleTool(v); (e.target as HTMLInputElement).value = ""; } }} />
      </Field>
      <div className="grid grid-3">
        <Field label="Model" hint="Empty = global default"><input className="input" value={form.model ?? ""} placeholder="opus / sonnet / full id" onChange={(e) => setForm({ ...form, model: e.target.value })} /></Field>
        <Field label="Effort" hint="Empty = default">
          <select className="input" value={form.effort ?? ""} onChange={(e) => setForm({ ...form, effort: e.target.value })}>
            {["", "low", "medium", "high", "xhigh", "max"].map((x) => <option key={x} value={x}>{x || "default"}</option>)}
          </select>
        </Field>
        <Field label="Report kind"><input className="input" value={form.report_kind ?? ""} onChange={(e) => setForm({ ...form, report_kind: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
