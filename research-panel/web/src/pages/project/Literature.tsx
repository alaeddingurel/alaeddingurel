import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../../api/client";
import type { Paper, PaperStatus } from "../../api/types";
import { Empty, Field, Modal, StatusBadge } from "../../components/ui";
import { useDialogs } from "../../lib/dialogs";
import { useAgents } from "../../lib/queries";
import { errorText, useToast } from "../../lib/toast";

const STATUSES: PaperStatus[] = ["to_read", "reading", "read", "key"];

export function Literature() {
  const { pid = "" } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const dialogs = useDialogs();
  const { byKey } = useAgents();
  const { data: papers = [] } = useQuery({ queryKey: ["papers", pid], queryFn: () => api.papers(pid) });
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [editing, setEditing] = useState<Partial<Paper> | null>(null);
  const invalidate = () => qc.invalidateQueries({ queryKey: ["papers", pid] });

  const save = useMutation({
    mutationFn: (p: Partial<Paper>) => (p.id ? api.updatePaper(p.id, p) : api.createPaper(pid, p)),
    onSuccess: () => { invalidate(); setEditing(null); },
    onError: (e) => toast(errorText(e), "error"),
  });
  const quick = useMutation({ mutationFn: ({ id, b }: { id: number; b: Partial<Paper> }) => api.updatePaper(id, b), onSuccess: invalidate });
  const remove = useMutation({ mutationFn: (id: number) => api.deletePaper(id), onSuccess: () => { invalidate(); setEditing(null); } });

  const shown = papers.filter((p) => (status === "all" || p.status === status) &&
    (!q || `${p.title} ${p.authors} ${p.summary} ${p.tags.join(" ")}`.toLowerCase().includes(q.toLowerCase())));

  const exportBib = () => {
    const bib = papers.map((p, i) => {
      const key = `${(p.authors.split(/[ ,]/)[0] || "paper").toLowerCase()}${p.year ?? ""}_${i}`;
      return `@article{${key},\n  title={${p.title}},\n  author={${p.authors}},\n  year={${p.year ?? ""}},\n  journal={${p.venue}},\n  url={${p.url}}\n}`;
    }).join("\n\n");
    const blob = new Blob([bib], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${pid}.bib`;
    a.click();
  };

  return (
    <div className="stack">
      <div className="row wrap">
        <input className="input" style={{ maxWidth: 300 }} placeholder="Search title, authors, summary…" value={q} onChange={(e) => setQ(e.target.value)} />
        {["all", ...STATUSES].map((s) => (
          <span key={s} className={`chip ${status === s ? "on" : ""}`} onClick={() => setStatus(s)}>{s.replace("_", " ")}</span>
        ))}
        <span className="grow" />
        <button className="btn" disabled={!papers.length} onClick={exportBib}>⬇ BibTeX</button>
        <button className="btn" onClick={() => dialogs.launch({ pid, agentKey: "scout", prompt: "Survey the state of the art for our research question" })}>🔎 Ask Lit Scout</button>
        <button className="btn primary" onClick={() => setEditing({ title: "", relevance: 3, status: "to_read" })}>＋ Add paper</button>
      </div>
      {shown.length === 0 ? (
        <div className="card"><Empty title="Library is empty">The Lit Scout registers every paper it relies on. You can add your own too.</Empty></div>
      ) : (
        <div className="grid grid-auto">
          {shown.map((p) => (
            <div key={p.id} className="card card-pad hoverable" onClick={() => setEditing(p)}>
              <div className="row" style={{ alignItems: "flex-start" }}>
                <b className="grow clamp-2">{p.title}</b>
                <span title={`relevance ${p.relevance}/5`} style={{ color: "var(--amber)", whiteSpace: "nowrap" }}>{"★".repeat(p.relevance)}<span className="muted">{"★".repeat(5 - p.relevance)}</span></span>
              </div>
              <div className="muted small ellipsis">{[p.authors, p.year, p.venue].filter(Boolean).join(" · ")}</div>
              <div className="small clamp-3" style={{ marginTop: 6, color: "var(--text-2)" }}>{p.summary}</div>
              <div className="row" style={{ marginTop: 10 }} onClick={(e) => e.stopPropagation()}>
                <select className="input" style={{ width: 120, padding: "3px 6px" }} value={p.status} onChange={(e) => quick.mutate({ id: p.id, b: { status: e.target.value as PaperStatus } })}>
                  {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
                </select>
                <span className="muted small grow">{byKey[p.source]?.name ?? (p.source === "user" ? "you" : p.source)}</span>
                {p.url && <a className="btn sm" href={p.url} target="_blank" rel="noreferrer">Open ↗</a>}
              </div>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <Modal title={editing.id ? "Paper" : "Add paper"} onClose={() => setEditing(null)} wide footer={
          <>
            {editing.id && <button className="btn danger" onClick={() => confirm("Remove this paper?") && remove.mutate(editing.id!)}>Delete</button>}
            <span className="grow" />
            {editing.id && <StatusBadge status={editing.status ?? "to_read"} />}
            <button className="btn primary" disabled={!editing.title?.trim()} onClick={() => save.mutate(editing)}>Save</button>
          </>
        }>
          <Field label="Title"><input className="input" autoFocus value={editing.title ?? ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></Field>
          <div className="grid grid-3">
            <Field label="Authors"><input className="input" value={editing.authors ?? ""} onChange={(e) => setEditing({ ...editing, authors: e.target.value })} /></Field>
            <Field label="Year"><input className="input" type="number" value={editing.year ?? ""} onChange={(e) => setEditing({ ...editing, year: e.target.value ? Number(e.target.value) : null })} /></Field>
            <Field label="Venue"><input className="input" value={editing.venue ?? ""} onChange={(e) => setEditing({ ...editing, venue: e.target.value })} /></Field>
          </div>
          <Field label="URL"><input className="input" value={editing.url ?? ""} onChange={(e) => setEditing({ ...editing, url: e.target.value })} /></Field>
          <Field label="Summary"><textarea className="input" rows={3} value={editing.summary ?? ""} onChange={(e) => setEditing({ ...editing, summary: e.target.value })} /></Field>
          <Field label="Your notes"><textarea className="input" rows={4} value={editing.notes ?? ""} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} /></Field>
          <div className="row wrap" style={{ gap: 16 }}>
            <Field label="Relevance">
              <select className="input" value={editing.relevance} onChange={(e) => setEditing({ ...editing, relevance: Number(e.target.value) })}>
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)}</option>)}
              </select>
            </Field>
            <Field label="Status">
              <select className="input" value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value as PaperStatus })}>
                {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
              </select>
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
