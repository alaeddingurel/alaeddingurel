import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useLiveStatus } from "../api/live";
import { useDialogs } from "../lib/dialogs";
import { usePrefs } from "../lib/prefs";
import { useCurrentPid, useHealth, useProjects } from "../lib/queries";
import { CommandPalette } from "./CommandPalette";

const STATUS_COLOR: Record<string, string> = { active: "#22c55e", paused: "#f59e0b", done: "#3b82f6", archived: "#64748b" };

export function Layout() {
  const prefs = usePrefs();
  const projects = useProjects();
  const health = useHealth();
  const live = useLiveStatus();
  const dialogs = useDialogs();
  const [palette, setPalette] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const pid = useCurrentPid();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = ["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (!typing && e.key === "/" ) {
        e.preventDefault();
        setPalette(true);
      } else if (!typing && e.key.toLowerCase() === "n" && pid && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        dialogs.launch({ pid });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pid, dialogs]);

  const list = (projects.data ?? []).filter((p) => showArchived || p.status !== "archived");
  const archivedCount = (projects.data ?? []).filter((p) => p.status === "archived").length;

  return (
    <div className={`app ${prefs.sidebarCollapsed ? "collapsed" : ""}`}>
      <aside className="sidebar">
        <div className="brand">
          <img className="brand-logo" src="/icon.svg" alt="" />
          <div className="brand-text">Research Panel<small>agents · Claude Code</small></div>
        </div>
        <div className="side-search" onClick={() => setPalette(true)} title="Command palette (Ctrl+K)">
          🔎 <span>Search or jump…</span> <kbd>Ctrl K</kbd>
        </div>
        <div className="side-scroll">
          <nav className="nav">
            <NavLink to="/" end><span>🏠</span><span className="nav-label">Overview</span></NavLink>
          </nav>
          <div className="side-section">
            <span>Projects</span>
            <button className="btn ghost sm" onClick={dialogs.newProject} title="New project">＋</button>
          </div>
          <nav className="nav">
            {list.map((p) => {
              const active = p.stats?.runs.active ?? 0;
              return (
                <NavLink key={p.id} to={`/projects/${p.id}`} title={p.name}>
                  <span style={{ fontSize: 15 }}>{p.icon || "🧪"}</span>
                  <span className="nav-label ellipsis">{p.name}</span>
                  {active > 0 ? <span className="pulse" title={`${active} agent(s) working`}><span className="pulse-dot" /></span>
                    : <span className="count"><span className="dot" style={{ background: STATUS_COLOR[p.status], display: "inline-block" }} /></span>}
                </NavLink>
              );
            })}
            {list.length === 0 && !projects.isLoading && (
              <button className="btn sm" style={{ margin: "4px 2px" }} onClick={dialogs.newProject}>＋ Create your first project</button>
            )}
            {archivedCount > 0 && (
              <button className="toggle" style={{ padding: "4px 12px", textAlign: "left" }} onClick={() => setShowArchived(!showArchived)}>
                <span className="nav-label">{showArchived ? "Hide" : "Show"} archived ({archivedCount})</span>
              </button>
            )}
          </nav>
          <div className="side-section"><span>Workspace</span></div>
          <nav className="nav">
            <NavLink to="/agents"><span>🤖</span><span className="nav-label">Agents</span></NavLink>
            <NavLink to="/pipelines"><span>⛓</span><span className="nav-label">Pipelines</span></NavLink>
            <NavLink to="/settings"><span>⚙</span><span className="nav-label">Settings</span></NavLink>
          </nav>
        </div>
        <div className="side-footer">
          <span className={live ? "pulse-dot" : ""} style={live ? undefined : { width: 8, height: 8, borderRadius: 4, background: "var(--red)", display: "inline-block" }}
            title={live ? "Live updates connected" : "Disconnected — retrying"} />
          <span className="grow ellipsis">{live ? "Live" : "Offline"} · {health.data?.runner ?? "…"} runner</span>
          <button className="btn ghost icon" title="Toggle pixel mode" onClick={() => prefs.setPixel(!prefs.pixel)}>👾</button>
          <button className="btn ghost icon" title="Toggle theme" onClick={() => prefs.setTheme(prefs.theme === "dark" ? "light" : "dark")}>
            {prefs.theme === "dark" ? "☀" : "☾"}
          </button>
          <button className="btn ghost icon" title="Collapse sidebar" onClick={() => prefs.setSidebarCollapsed(!prefs.sidebarCollapsed)}>
            {prefs.sidebarCollapsed ? "»" : "«"}
          </button>
        </div>
      </aside>
      <main className="main">
        <Outlet />
      </main>
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
    </div>
  );
}
