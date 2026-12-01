import type {
  Agent, ContextRef, Doctor, Experiment, Idea, Metric, Monitor, Note, Overview, Paper, PipelineRun,
  PipelineTemplate, Project, Report, ReportSummary, Run, RunEvent, SearchHit, Settings, Stage, Activity,
} from "./types";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const data = await res.json();
      detail = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
    } catch {
      /* not json */
    }
    throw new ApiError(res.status, detail);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const get = <T,>(p: string) => request<T>("GET", p);
const post = <T,>(p: string, b: unknown = {}) => request<T>("POST", p, b);
const patch = <T,>(p: string, b: unknown) => request<T>("PATCH", p, b);
const del = (p: string) => request<void>("DELETE", p);
const qs = (params: Record<string, string | number | undefined | null>) => {
  const s = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== null && v !== "" && s.set(k, String(v)));
  const str = s.toString();
  return str ? `?${str}` : "";
};

export const api = {
  health: () => get<{ ok: boolean; version: string; runner: string; running: number }>("/health"),
  doctor: () => get<Doctor>("/doctor"),
  settings: () => get<Settings>("/settings"),
  saveSettings: (s: Partial<Settings>) => request<Settings>("PUT", "/settings", s),
  overview: () => get<Overview>("/overview"),
  search: (q: string, project_id?: string) => get<SearchHit[]>(`/search${qs({ q, project_id })}`),
  claudeIntegration: () => get<{ mcp_add_command: string; home: string; url: string }>("/claude/integration"),
  installClaude: () => post<{ commands: string[]; mcp: string | null }>("/claude/install"),

  projects: () => get<Project[]>("/projects"),
  project: (pid: string) => get<Project>(`/projects/${pid}`),
  createProject: (b: Partial<Project> & { name: string; workspace?: string }) => post<Project>("/projects", b),
  updateProject: (pid: string, b: Partial<Project>) => patch<Project>(`/projects/${pid}`, b),
  deleteProject: (pid: string, deleteFiles = false) => del(`/projects/${pid}${qs({ delete_files: deleteFiles ? "true" : undefined })}`),
  monitor: (pid: string) => get<Monitor>(`/projects/${pid}/monitor`),
  activity: (pid: string) => get<Activity[]>(`/projects/${pid}/activity`),
  syncWorkspace: (pid: string) => post<{ workspace: string; message: string }>(`/projects/${pid}/workspace/sync`),
  openWorkspace: (pid: string, app: "folder" | "vscode") => post<{ message: string }>(`/projects/${pid}/open${qs({ app })}`),

  ideas: (pid: string) => get<Idea[]>(`/projects/${pid}/ideas`),
  createIdea: (pid: string, b: Partial<Idea>) => post<Idea>(`/projects/${pid}/ideas`, b),
  updateIdea: (id: number, b: Partial<Idea>) => patch<Idea>(`/ideas/${id}`, b),
  deleteIdea: (id: number) => del(`/ideas/${id}`),

  experiments: (pid: string) => get<Experiment[]>(`/projects/${pid}/experiments`),
  experiment: (id: number) => get<Experiment>(`/experiments/${id}`),
  createExperiment: (pid: string, b: Partial<Experiment>) => post<Experiment>(`/projects/${pid}/experiments`, b),
  updateExperiment: (id: number, b: Partial<Experiment>) => patch<Experiment>(`/experiments/${id}`, b),
  deleteExperiment: (id: number) => del(`/experiments/${id}`),
  logMetric: (id: number, b: { key: string; value: number; step?: number }) => post<Metric>(`/experiments/${id}/metrics`, b),

  papers: (pid: string) => get<Paper[]>(`/projects/${pid}/papers`),
  createPaper: (pid: string, b: Partial<Paper>) => post<Paper>(`/projects/${pid}/papers`, b),
  updatePaper: (id: number, b: Partial<Paper>) => patch<Paper>(`/papers/${id}`, b),
  deletePaper: (id: number) => del(`/papers/${id}`),

  notes: (pid: string) => get<Note[]>(`/projects/${pid}/notes`),
  createNote: (pid: string, b: Partial<Note>) => post<Note>(`/projects/${pid}/notes`, b),
  updateNote: (id: number, b: Partial<Note> | { pinned: boolean }) => patch<Note>(`/notes/${id}`, b),
  deleteNote: (id: number) => del(`/notes/${id}`),

  reports: (pid: string, f: { agent?: string; kind?: string; q?: string } = {}) =>
    get<ReportSummary[]>(`/projects/${pid}/reports${qs(f)}`),
  allReports: (f: { agent?: string; kind?: string; q?: string } = {}) => get<ReportSummary[]>(`/reports${qs(f)}`),
  report: (id: number) => get<Report>(`/reports/${id}`),
  createReport: (pid: string, b: { title: string; content: string; kind?: string }) => post<Report>(`/projects/${pid}/reports`, b),
  updateReport: (id: number, b: Partial<Report> | { pinned: boolean }) => patch<Report>(`/reports/${id}`, b),
  deleteReport: (id: number) => del(`/reports/${id}`),

  agents: () => get<Agent[]>("/agents"),
  createAgent: (b: Partial<Agent>) => post<Agent>("/agents", b),
  updateAgent: (key: string, b: Partial<Agent> | { enabled: boolean }) => patch<Agent>(`/agents/${key}`, b),
  resetAgent: (key: string) => post<Agent>(`/agents/${key}/reset`),
  deleteAgent: (key: string) => del(`/agents/${key}`),

  runs: (pid: string, f: { status?: string; agent?: string } = {}) => get<Run[]>(`/projects/${pid}/runs${qs(f)}`),
  allRuns: (f: { status?: string } = {}) => get<Run[]>(`/runs${qs(f)}`),
  run: (id: number) => get<Run>(`/runs/${id}`),
  runEvents: (id: number, after = 0) => get<RunEvent[]>(`/runs/${id}/events${qs({ after })}`),
  startRun: (pid: string, b: { agent_key: string; prompt: string; title?: string; context?: ContextRef[]; model?: string }) =>
    post<Run>(`/projects/${pid}/runs`, b),
  cancelRun: (id: number) => post<Run>(`/runs/${id}/cancel`),
  retryRun: (id: number) => post<Run>(`/runs/${id}/retry`),
  followUp: (id: number, message: string) => post<Run>(`/runs/${id}/followup`, { message }),

  pipelineTemplates: () => get<PipelineTemplate[]>("/pipelines"),
  savePipelineTemplate: (b: { key?: string; name: string; description: string; stages: Stage[] }) =>
    post<PipelineTemplate>("/pipelines", b),
  deletePipelineTemplate: (key: string) => del(`/pipelines/${key}`),
  pipelineRuns: (pid: string) => get<PipelineRun[]>(`/projects/${pid}/pipeline-runs`),
  startPipeline: (pid: string, b: { template_key: string; goal: string; context?: ContextRef[] }) =>
    post<PipelineRun>(`/projects/${pid}/pipeline-runs`, b),
  approvePipeline: (id: number, feedback = "") => post<PipelineRun>(`/pipeline-runs/${id}/approve`, { feedback }),
  retryPipeline: (id: number) => post<PipelineRun>(`/pipeline-runs/${id}/retry`),
  cancelPipeline: (id: number) => post<PipelineRun>(`/pipeline-runs/${id}/cancel`),
};
