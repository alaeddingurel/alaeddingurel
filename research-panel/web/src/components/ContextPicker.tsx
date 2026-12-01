import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api/client";
import type { ContextRef } from "../api/types";
import { timeAgo } from "../lib/format";
import { Segmented } from "./ui";

type Kind = ContextRef["type"];

/** Pick reports / ideas / experiments / papers / notes to hand to an agent as context. */
export function ContextPicker({ pid, value, onChange }: { pid: string; value: ContextRef[]; onChange: (v: ContextRef[]) => void }) {
  const [kind, setKind] = useState<Kind>("report");
  const reports = useQuery({ queryKey: ["reports", pid], queryFn: () => api.reports(pid) });
  const ideas = useQuery({ queryKey: ["ideas", pid], queryFn: () => api.ideas(pid) });
  const experiments = useQuery({ queryKey: ["experiments", pid], queryFn: () => api.experiments(pid) });
  const papers = useQuery({ queryKey: ["papers", pid], queryFn: () => api.papers(pid) });
  const notes = useQuery({ queryKey: ["notes", pid], queryFn: () => api.notes(pid) });

  const items: Record<Kind, { id: number; title: string; sub: string }[]> = {
    report: (reports.data ?? []).map((r) => ({ id: r.id, title: r.title, sub: `${r.agent_key} · ${timeAgo(r.created_at)}` })),
    idea: (ideas.data ?? []).map((i) => ({ id: i.id, title: i.title, sub: i.status })),
    experiment: (experiments.data ?? []).map((e) => ({ id: e.id, title: e.name, sub: e.status })),
    paper: (papers.data ?? []).map((p) => ({ id: p.id, title: p.title, sub: `${p.year ?? ""} ${p.venue}` })),
    note: (notes.data ?? []).map((n) => ({ id: n.id, title: n.title, sub: timeAgo(n.updated_at) })),
  };
  const isOn = (id: number) => value.some((v) => v.type === kind && v.id === id);
  const toggle = (id: number) =>
    onChange(isOn(id) ? value.filter((v) => !(v.type === kind && v.id === id)) : [...value, { type: kind, id }]);
  const count = (k: Kind) => value.filter((v) => v.type === k).length;

  return (
    <div className="stack" style={{ gap: 8 }}>
      <Segmented<Kind>
        value={kind}
        onChange={setKind}
        options={(["report", "idea", "experiment", "paper", "note"] as Kind[]).map((k) => ({
          value: k,
          label: `${k[0].toUpperCase()}${k.slice(1)}s${count(k) ? ` · ${count(k)}` : ""}`,
        }))}
      />
      <div className="card" style={{ maxHeight: 190, overflow: "auto", boxShadow: "none" }}>
        {items[kind].length === 0 && <div className="muted small" style={{ padding: 12 }}>Nothing here yet.</div>}
        {items[kind].map((it) => (
          <label key={it.id} className="list-item clickable" style={{ padding: "7px 12px" }}>
            <input type="checkbox" checked={isOn(it.id)} onChange={() => toggle(it.id)} style={{ accentColor: "var(--accent)" }} />
            <span className="ellipsis grow">{it.title}</span>
            <span className="muted small">{it.sub}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
