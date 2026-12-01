import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../../api/client";
import type { Note } from "../../api/types";
import { Card, Empty } from "../../components/ui";
import { timeAgo } from "../../lib/format";
import { Markdown } from "../../lib/markdown";
import { useToast } from "../../lib/toast";

/** Research journal: quick Markdown notes (meeting notes, decisions, TODOs). */
export function Journal() {
  const { pid = "" } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const { data: notes = [] } = useQuery({ queryKey: ["notes", pid], queryFn: () => api.notes(pid) });
  const [selected, setSelected] = useState<number | null>(null);
  const [draft, setDraft] = useState<{ title: string; body: string }>({ title: "", body: "" });
  const [preview, setPreview] = useState(false);
  const note = notes.find((n) => n.id === selected);

  useEffect(() => {
    if (note) setDraft({ title: note.title, body: note.body });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note?.id]);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["notes", pid] });
  const create = useMutation({
    mutationFn: () => api.createNote(pid, { title: `Notes ${new Date().toLocaleDateString()}`, body: "" }),
    onSuccess: (n) => { invalidate(); setSelected(n.id); setPreview(false); },
  });
  const save = useMutation({ mutationFn: (b: Partial<Note> | { pinned: boolean }) => api.updateNote(selected!, b), onSuccess: () => { invalidate(); toast("Saved", "success"); } });
  const remove = useMutation({ mutationFn: () => api.deleteNote(selected!), onSuccess: () => { invalidate(); setSelected(null); } });
  const dirty = note && (draft.title !== note.title || draft.body !== note.body);

  return (
    <div className="split">
      <div className="stack sticky">
        <button className="btn primary" onClick={() => create.mutate()}>＋ New note</button>
        <div className="card scroll-y">
          {notes.length === 0 ? <Empty title="No notes" sprite={false}>Meeting notes, decisions, TODOs…</Empty> : (
            <div className="list">
              {notes.map((n) => (
                <div key={n.id} className="list-item clickable" onClick={() => setSelected(n.id)} style={n.id === selected ? { background: "var(--accent-soft)" } : undefined}>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="ellipsis" style={{ fontWeight: 500 }}>{n.pinned ? "📌 " : ""}{n.title}</div>
                    <div className="muted small ellipsis">{n.body.slice(0, 80) || "empty"} · {timeAgo(n.updated_at)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {note ? (
        <Card title={<input className="input" style={{ fontWeight: 600 }} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />}
          actions={
            <div className="row">
              <button className="btn sm" onClick={() => setPreview(!preview)}>{preview ? "Edit" : "Preview"}</button>
              <button className="btn sm" onClick={() => save.mutate({ pinned: !note.pinned })}>{note.pinned ? "Unpin" : "📌 Pin"}</button>
              <button className="btn sm danger" onClick={() => confirm("Delete note?") && remove.mutate()}>Delete</button>
              <button className="btn sm primary" disabled={!dirty} onClick={() => save.mutate(draft)}>Save</button>
            </div>
          }>
          {preview ? <Markdown text={draft.body} /> : (
            <textarea className="input" style={{ minHeight: "60vh" }} value={draft.body} placeholder="Write in Markdown…  (Ctrl+S to save)"
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              onKeyDown={(e) => { if (e.key === "s" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (dirty) save.mutate(draft); } }} />
          )}
        </Card>
      ) : <Card><Empty title="Select or create a note" /></Card>}
    </div>
  );
}
