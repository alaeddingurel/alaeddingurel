import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { Card, Empty, Field, Loading, Modal } from "../../components/ui";
import { useDialogs } from "../../lib/dialogs";
import { copy, dateTime, timeAgo, titleCase } from "../../lib/format";
import { Markdown } from "../../lib/markdown";
import { useAgents } from "../../lib/queries";
import { errorText, useToast } from "../../lib/toast";
import { AgentAvatar } from "../../pixel/PixelCanvas";

export function Reports() {
  const { pid = "", rid } = useParams();
  const { agents, byKey } = useAgents();
  const [agent, setAgent] = useState<string>("");
  const [q, setQ] = useState("");
  const [writing, setWriting] = useState(false);
  const { data: reports = [], isLoading } = useQuery({
    queryKey: ["reports", pid, agent, q],
    queryFn: () => api.reports(pid, { agent: agent || undefined, q: q || undefined }),
  });
  const navigate = useNavigate();
  const usedAgents = agents.filter((a) => reports.some((r) => r.agent_key === a.key) || a.key === agent);

  return (
    <div className="split">
      <div className="stack sticky">
        <div className="row">
          <input className="input" placeholder="Search reports…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn" title="Write a report yourself" onClick={() => setWriting(true)}>＋</button>
        </div>
        <div className="row wrap">
          <span className={`chip ${agent === "" ? "on" : ""}`} onClick={() => setAgent("")}>All</span>
          {usedAgents.map((a) => (
            <span key={a.key} className={`chip ${agent === a.key ? "on" : ""}`} onClick={() => setAgent(agent === a.key ? "" : a.key)}>
              <span style={{ color: a.color }}>■</span>{a.name}
            </span>
          ))}
        </div>
        <div className="card scroll-y" style={{ maxHeight: "calc(100vh - 300px)" }}>
          {isLoading ? <Loading /> : reports.length === 0 ? <Empty title="No reports" sprite={false} /> : (
            <div className="list">
              {reports.map((r) => (
                <Link key={r.id} to={`/projects/${pid}/reports/${r.id}`} className="list-item"
                  style={Number(rid) === r.id ? { background: "var(--accent-soft)" } : undefined}>
                  <AgentAvatar agent={byKey[r.agent_key]} size={28} state="off" />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="ellipsis" style={{ fontWeight: 500 }}>{r.pinned ? "📌 " : ""}{r.title}</div>
                    <div className="muted small ellipsis">{titleCase(r.kind)} · {timeAgo(r.created_at)}</div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
      <div>
        {rid ? <ReportView id={Number(rid)} pid={pid} onDeleted={() => navigate(`/projects/${pid}/reports`)} /> : (
          <Card><Empty title="Select a report">Every agent deliverable is stored here and as a Markdown file in the workspace's <code>reports/</code> folder.</Empty></Card>
        )}
      </div>
      {writing && <WriteReport pid={pid} onClose={() => setWriting(false)} />}
    </div>
  );
}

function WriteReport({ pid, onClose }: { pid: string; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const qc = useQueryClient();
  const navigate = useNavigate();
  const create = useMutation({
    mutationFn: () => api.createReport(pid, { title, content: content.startsWith("#") ? content : `# ${title}\n\n${content}` }),
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: ["reports"] }); onClose(); navigate(`/projects/${pid}/reports/${r.id}`); },
  });
  return (
    <Modal title="Write a report" onClose={onClose} wide footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!title.trim()} onClick={() => create.mutate()}>Save</button></>}>
      <Field label="Title"><input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="Content (Markdown)"><textarea className="input code" rows={14} value={content} onChange={(e) => setContent(e.target.value)} /></Field>
    </Modal>
  );
}

function ReportView({ id, pid, onDeleted }: { id: number; pid: string; onDeleted: () => void }) {
  const { data: r } = useQuery({ queryKey: ["reports", "one", id], queryFn: () => api.report(id) });
  const { byKey } = useAgents();
  const dialogs = useDialogs();
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<string | null>(null);
  const update = useMutation({
    mutationFn: (b: { pinned?: boolean; content?: string }) => api.updateReport(id, b),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["reports"] }); setEditing(null); },
    onError: (e) => toast(errorText(e), "error"),
  });
  const remove = useMutation({ mutationFn: () => api.deleteReport(id), onSuccess: () => { qc.invalidateQueries({ queryKey: ["reports"] }); onDeleted(); } });
  if (!r) return <Card><Loading /></Card>;
  const agent = byKey[r.agent_key];
  const ctx = [{ type: "report" as const, id }];

  return (
    <div className="card">
      <div className="card-head" style={{ flexWrap: "wrap" }}>
        <AgentAvatar agent={agent} size={34} state="idle" />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="small muted">{agent?.name ?? r.agent_key} · {titleCase(r.kind)} · {dateTime(r.created_at)}
            {r.run_id && <> · <Link to={`/projects/${pid}/runs/${r.run_id}`}>run #{r.run_id}</Link></>}</div>
        </div>
        <button className="btn sm" onClick={() => update.mutate({ pinned: !r.pinned })}>{r.pinned ? "Unpin" : "📌 Pin"}</button>
        <button className="btn sm" onClick={() => { copy(r.content); toast("Markdown copied", "success"); }}>Copy</button>
        <a className="btn sm" href={`/api/reports/${id}/download`}>⬇ .md</a>
        <button className="btn sm" onClick={() => setEditing(editing === null ? r.content : null)}>{editing === null ? "Edit" : "Cancel"}</button>
        <button className="btn sm danger" onClick={() => confirm("Delete this report? (the file in the workspace is kept)") && remove.mutate()}>Delete</button>
      </div>
      <div className="row wrap" style={{ padding: "10px 16px", borderBottom: "1px solid var(--border)", background: "var(--surface-2)" }}>
        <span className="muted small">Hand this to:</span>
        <button className="btn sm" onClick={() => dialogs.launch({ pid, agentKey: "critic", prompt: `Review report #${id}: “${r.title}”.`, context: ctx })}>Reviewer 2</button>
        <button className="btn sm" onClick={() => dialogs.launch({ pid, agentKey: "planner", prompt: `Turn report #${id} into a concrete research plan.`, context: ctx })}>Planner</button>
        <button className="btn sm" onClick={() => dialogs.launch({ pid, agentKey: "ideator", prompt: `Generate research ideas based on report #${id}.`, context: ctx })}>Idea Smith</button>
        <button className="btn sm" onClick={() => dialogs.launch({ pid, context: ctx })}>Other…</button>
        <span className="grow" />
        {r.file_path && <span className="muted small mono ellipsis" style={{ maxWidth: 320, cursor: "pointer" }} title="Copy path" onClick={() => { copy(r.file_path); toast("Path copied"); }}>{r.file_path}</span>}
      </div>
      <div className="card-body">
        {editing !== null ? (
          <div className="stack">
            <textarea className="input code" rows={24} value={editing} onChange={(e) => setEditing(e.target.value)} />
            <div><button className="btn primary" onClick={() => update.mutate({ content: editing })}>Save changes</button></div>
          </div>
        ) : <Markdown text={r.content} />}
      </div>
    </div>
  );
}
