import { NavLink, Outlet, useParams } from "react-router-dom";
import { Loading, StatusBadge } from "../components/ui";
import { useDialogs } from "../lib/dialogs";
import { copy, sum } from "../lib/format";
import { useProject } from "../lib/queries";
import { useToast } from "../lib/toast";

export function ProjectLayout() {
  const { pid = "" } = useParams();
  const { data: project, isLoading, error } = useProject(pid);
  const dialogs = useDialogs();
  const toast = useToast();
  if (isLoading) return <div className="page"><Loading /></div>;
  if (error || !project) return <div className="page"><div className="callout warn">Project not found.</div></div>;
  const st = project.stats;
  const tabs: [string, string, number | undefined][] = [
    ["", "Monitor", undefined],
    ["lab", "Lab", st?.runs.active || undefined],
    ["ideas", "Ideas", sum(st?.ideas)],
    ["experiments", "Experiments", sum(st?.experiments)],
    ["literature", "Literature", sum(st?.papers)],
    ["reports", "Reports", st?.reports],
    ["runs", "Runs", st?.runs.total],
    ["pipelines", "Pipelines", undefined],
    ["journal", "Journal", st?.notes],
    ["settings", "Settings", undefined],
  ];

  return (
    <div className="page" style={{ paddingTop: 20 }}>
      <div className="page-head" style={{ marginBottom: 14 }}>
        <div className="proj-icon" style={{ background: `${project.color}22`, width: 46, height: 46, fontSize: 24 }}>{project.icon || "🧪"}</div>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="row">
            <h1 className="ellipsis">{project.name}</h1>
            <StatusBadge status={project.status} />
          </div>
          <p className="clamp-2">{project.question || project.description || "Set a research question in Settings so agents know what you're after."}</p>
        </div>
        <div className="row wrap">
          <button className="btn" title="Copy the command to open this workspace in Claude Code"
            onClick={() => { copy(`cd "${project.workspace}" && claude`); toast("Command copied — paste it in your terminal", "success"); }}>
            ⌘ Open in Claude Code
          </button>
          <button className="btn" onClick={() => dialogs.pipeline(pid)}>⛓ Pipeline</button>
          <button className="btn primary" onClick={() => dialogs.launch({ pid })} title="Shortcut: N">▶ Assign task</button>
        </div>
      </div>
      <nav className="tabs">
        {tabs.map(([path, label, count]) => (
          <NavLink key={path} to={`/projects/${pid}${path ? `/${path}` : ""}`} end={path === ""}>
            {label}
            {count ? <span className={`badge ${path === "lab" ? "tone-green" : "tone-gray"}`}>{count}</span> : null}
          </NavLink>
        ))}
      </nav>
      <Outlet context={project} />
    </div>
  );
}
