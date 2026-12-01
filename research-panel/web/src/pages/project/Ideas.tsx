import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../../api/client";
import type { Idea, IdeaStatus } from "../../api/types";
import { Field, Modal, StatusBadge } from "../../components/ui";
import { useDialogs } from "../../lib/dialogs";
import { timeAgo } from "../../lib/format";
import { Markdown } from "../../lib/markdown";
import { useAgents } from "../../lib/queries";
import { errorText, useToast } from "../../lib/toast";

const COLUMNS: { key: IdeaStatus; label: string; color: string }[] = [
  { key: "new", label: "New", color: "#3b82f6" },
  { key: "exploring", label: "Exploring", color: "#06b6d4" },
  { key: "promising", label: "Promising", color: "#8b5cf6" },
  { key: "adopted", label: "Adopted", color: "#22c55e" },
  { key: "rejected", label: "Rejected", color: "#64748b" },
];
const PRIO = ["", "#ef4444", "#f59e0b", "#64748b"];

export function Ideas() {
  const { pid = "" } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const { byKey } = useAgents();
  const dialogs = useDialogs();
  const { data: ideas = [] } = useQuery({ queryKey: ["ideas", pid], queryFn: () => api.ideas(pid) });
  const [editing, setEditing] = useState<Partial<Idea> | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<IdeaStatus | null>(null);
  const [filter, setFilter] = useState("");

  const invalidate = () => qc.invalidateQueries({ queryKey: ["ideas", pid] });
  const move = useMutation({
    mutationFn: ({ id, status }: { id: number; status: IdeaStatus }) => api.updateIdea(id, { status }),
    onMutate: ({ id, status }) => qc.setQueryData<Idea[]>(["ideas", pid], (old) => old?.map((i) => (i.id === id ? { ...i, status } : i))),
    onSettled: invalidate,
  });
  const save = useMutation({
    mutationFn: (i: Partial<Idea>) => (i.id ? api.updateIdea(i.id, i) : api.createIdea(pid, i)),
    onSuccess: () => { invalidate(); setEditing(null); toast("Idea saved", "success"); },
    onError: (e) => toast(errorText(e), "error"),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteIdea(id),
    onSuccess: () => { invalidate(); setEditing(null); },
  });

  const shown = ideas.filter((i) => !filter || `${i.title} ${i.body} ${i.tags.join(" ")}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="stack">
      <div className="row wrap">
        <input className="input" style={{ maxWidth: 280 }} placeholder="Filter ideas…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <span className="grow" />
        <button className="btn" onClick={() => dialogs.launch({ pid, agentKey: "ideator", prompt: "Brainstorm new research ideas that build on what we already know. Avoid duplicates of existing ideas." })}>
          💡 Ask Idea Smith
        </button>
        <button className="btn primary" onClick={() => setEditing({ title: "", body: "", priority: 2, status: "new", tags: [] })}>＋ New idea</button>
      </div>
      <div className="kanban">
        {COLUMNS.map((col) => {
          const items = shown.filter((i) => i.status === col.key);
          return (
            <div key={col.key} className={`kcol ${over === col.key ? "drop" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setOver(col.key); }}
              onDragLeave={() => setOver(null)}
              onDrop={() => { if (drag !== null) move.mutate({ id: drag, status: col.key }); setDrag(null); setOver(null); }}>
              <div className="kcol-head"><span className="prio" style={{ background: col.color }} />{col.label}<span className="muted">{items.length}</span></div>
              {items.map((i) => (
                <div key={i.id} className={`kcard ${drag === i.id ? "dragging" : ""}`} draggable
                  onDragStart={() => setDrag(i.id)} onDragEnd={() => setDrag(null)} onClick={() => setEditing(i)}>
                  <h4><span className="prio" style={{ background: PRIO[i.priority] ?? "#64748b", marginRight: 6 }} title={`priority ${i.priority}`} />{i.title}</h4>
                  {i.body && <div className="muted small clamp-3">{i.body}</div>}
                  <div className="row small muted" style={{ marginTop: 6 }}>
                    <span>{byKey[i.source]?.name ?? (i.source === "user" ? "you" : i.source)}</span>
                    <span className="grow" />
                    <span>{timeAgo(i.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {editing && (
        <Modal title={editing.id ? "Idea" : "New idea"} onClose={() => setEditing(null)} wide footer={
          <>
            {editing.id && <button className="btn danger" onClick={() => confirm("Delete this idea?") && remove.mutate(editing.id!)}>Delete</button>}
            <span className="grow" />
            {editing.id && (
              <>
                <button className="btn" onClick={() => { setEditing(null); dialogs.launch({ pid, agentKey: "critic", prompt: `Critique idea #${editing.id}: ${editing.title}. Assess novelty, feasibility and risks.`, context: [{ type: "idea", id: editing.id! }] }); }}>Critique</button>
                <button className="btn" onClick={() => { setEditing(null); dialogs.launch({ pid, agentKey: "planner", prompt: `Write a research plan for idea #${editing.id}: ${editing.title}`, context: [{ type: "idea", id: editing.id! }] }); }}>Plan it</button>
              </>
            )}
            <button className="btn primary" disabled={!editing.title?.trim()} onClick={() => save.mutate(editing)}>Save</button>
          </>
        }>
          <Field label="Title"><input className="input" autoFocus value={editing.title ?? ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></Field>
          <Field label="Details (Markdown)"><textarea className="input" rows={8} value={editing.body ?? ""} onChange={(e) => setEditing({ ...editing, body: e.target.value })} /></Field>
          <div className="row wrap" style={{ gap: 16 }}>
            <Field label="Status">
              <select className="input" value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value as IdeaStatus })}>
                {COLUMNS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </Field>
            <Field label="Priority">
              <select className="input" value={editing.priority} onChange={(e) => setEditing({ ...editing, priority: Number(e.target.value) })}>
                <option value={1}>High</option><option value={2}>Medium</option><option value={3}>Low</option>
              </select>
            </Field>
            <Field label="Tags"><input className="input" value={(editing.tags ?? []).join(", ")} onChange={(e) => setEditing({ ...editing, tags: e.target.value.split(",").map((t) => t.trim()).filter(Boolean) })} /></Field>
          </div>
          {editing.id && editing.body && <div className="card card-pad"><Markdown text={editing.body} /></div>}
          {editing.id && <div className="muted small">Added by {editing.source} · {timeAgo(editing.created_at)} · <StatusBadge status={editing.status ?? "new"} /></div>}
        </Modal>
      )}
    </div>
  );
}
