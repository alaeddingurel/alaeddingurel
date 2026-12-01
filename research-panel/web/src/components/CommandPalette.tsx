import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useDialogs } from "../lib/dialogs";
import { usePrefs } from "../lib/prefs";
import { useAgents, useCurrentPid, useProjects } from "../lib/queries";

interface Item {
  group: string;
  label: string;
  hint?: string;
  icon: string;
  run: () => void;
}

const SEARCH_PATHS: Record<string, string> = {
  report: "reports", idea: "ideas", experiment: "experiments", paper: "literature", note: "journal",
};

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const navigate = useNavigate();
  const pid = useCurrentPid();
  const projects = useProjects();
  const { agents } = useAgents();
  const dialogs = useDialogs();
  const prefs = usePrefs();
  const search = useQuery({ queryKey: ["search", q], queryFn: () => api.search(q), enabled: q.trim().length >= 2 });

  const go = (path: string) => () => navigate(path);
  const items = useMemo<Item[]>(() => {
    const base: Item[] = [
      { group: "Navigate", label: "Overview", icon: "🏠", run: go("/") },
      { group: "Navigate", label: "Agents", icon: "🤖", run: go("/agents") },
      { group: "Navigate", label: "Pipelines", icon: "⛓", run: go("/pipelines") },
      { group: "Navigate", label: "Settings", icon: "⚙", run: go("/settings") },
      { group: "Actions", label: "New project", icon: "＋", run: dialogs.newProject },
      { group: "Actions", label: `Switch to ${prefs.theme === "dark" ? "light" : "dark"} theme`, icon: "🌓", run: () => prefs.setTheme(prefs.theme === "dark" ? "light" : "dark") },
      { group: "Actions", label: `${prefs.pixel ? "Disable" : "Enable"} pixel mode`, icon: "👾", run: () => prefs.setPixel(!prefs.pixel) },
    ];
    if (pid) {
      agents.filter((a) => a.enabled).forEach((a) =>
        base.push({ group: "Assign a task", label: `${a.name} — ${a.role}`, icon: "▶", run: () => dialogs.launch({ pid, agentKey: a.key }) }));
      base.push({ group: "Actions", label: "Run a pipeline", icon: "⛓", run: () => dialogs.pipeline(pid) });
      ["", "lab", "ideas", "experiments", "literature", "reports", "runs", "pipelines", "journal", "settings"].forEach((t) =>
        base.push({ group: "This project", label: t ? t[0].toUpperCase() + t.slice(1) : "Monitor", icon: "→", run: go(`/projects/${pid}/${t}`) }));
    }
    (projects.data ?? []).forEach((p) => base.push({ group: "Projects", label: p.name, hint: p.status, icon: p.icon || "🧪", run: go(`/projects/${p.id}`) }));
    const needle = q.trim().toLowerCase();
    const filtered = needle ? base.filter((i) => i.label.toLowerCase().includes(needle) || i.group.toLowerCase().includes(needle)) : base;
    const hits: Item[] = (search.data ?? []).map((h) => ({
      group: "Search results", label: h.title, hint: h.type, icon: "🔎",
      run: go(`/projects/${h.project_id}/${SEARCH_PATHS[h.type]}${h.type === "report" || h.type === "experiment" ? `/${h.id}` : ""}`),
    }));
    return [...filtered, ...hits];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, pid, agents, projects.data, search.data, prefs.theme, prefs.pixel]);

  useEffect(() => setSel(0), [q]);

  const choose = (item?: Item) => {
    if (!item) return;
    onClose();
    item.run();
  };

  let lastGroup = "";
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette">
        <input
          autoFocus
          placeholder="Jump to, run an agent, or search reports, ideas, papers…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, items.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            if (e.key === "Enter") choose(items[sel]);
          }}
        />
        <div className="palette-list">
          {items.length === 0 && <div className="muted small" style={{ padding: 14 }}>{search.isFetching ? "Searching…" : "No matches"}</div>}
          {items.map((it, i) => {
            const header = it.group !== lastGroup ? <div className="palette-group">{it.group}</div> : null;
            lastGroup = it.group;
            return (
              <div key={`${it.group}-${i}`}>
                {header}
                <div className={`palette-item ${i === sel ? "on" : ""}`} onMouseEnter={() => setSel(i)} onClick={() => choose(it)}>
                  <span style={{ width: 20, textAlign: "center" }}>{it.icon}</span>
                  <span className="ellipsis grow">{it.label}</span>
                  {it.hint && <span className="muted small">{it.hint}</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
