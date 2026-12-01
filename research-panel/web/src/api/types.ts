export type RunStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";
export type IdeaStatus = "new" | "exploring" | "promising" | "adopted" | "rejected";
export type ExperimentStatus = "planned" | "running" | "succeeded" | "failed" | "abandoned";
export type PaperStatus = "to_read" | "reading" | "read" | "key";

export interface Sprite {
  skin?: string;
  hair?: string;
  shirt?: string;
  pants?: string;
  accessory?: string;
}

export interface ProjectStats {
  ideas: Record<string, number>;
  experiments: Record<string, number>;
  papers: Record<string, number>;
  reports: number;
  notes: number;
  runs: { total: number; ok: number; failed: number; active: number; cost: number; input_tokens: number; output_tokens: number };
  last_activity: string | null;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  question: string;
  status: "active" | "paused" | "done" | "archived";
  color: string;
  icon: string;
  tags: string[];
  workspace: string;
  created_at: string;
  updated_at: string;
  stats?: ProjectStats;
  active_runs?: Run[];
}

export interface Idea {
  id: number;
  project_id: string;
  title: string;
  body: string;
  status: IdeaStatus;
  priority: number;
  tags: string[];
  source: string;
  created_at: string;
  updated_at: string;
}

export interface Metric {
  id: number;
  experiment_id: number;
  key: string;
  value: number;
  step: number;
  ts: string;
}

export interface Experiment {
  id: number;
  project_id: string;
  idea_id: number | null;
  name: string;
  hypothesis: string;
  status: ExperimentStatus;
  config: Record<string, unknown>;
  results: Record<string, unknown>;
  notes: string;
  code_path: string;
  source: string;
  created_at: string;
  updated_at: string;
  metric_keys: string[];
  metrics?: Metric[];
  runs?: Pick<Run, "id" | "agent_key" | "title" | "status" | "created_at">[];
}

export interface Paper {
  id: number;
  project_id: string;
  title: string;
  authors: string;
  year: number | null;
  venue: string;
  url: string;
  summary: string;
  notes: string;
  status: PaperStatus;
  relevance: number;
  tags: string[];
  source: string;
  created_at: string;
}

export interface Note {
  id: number;
  project_id: string;
  title: string;
  body: string;
  pinned: number;
  created_at: string;
  updated_at: string;
}

export interface ReportSummary {
  id: number;
  project_id: string;
  run_id: number | null;
  agent_key: string;
  kind: string;
  title: string;
  file_path: string;
  tags: string[];
  pinned: number;
  created_at: string;
  excerpt: string;
  size: number;
}

export interface Report extends Omit<ReportSummary, "excerpt" | "size"> {
  content: string;
}

export interface Agent {
  key: string;
  name: string;
  role: string;
  description: string;
  system_prompt: string;
  allowed_tools: string[];
  model: string;
  effort: string;
  report_kind: string;
  sprite: Sprite;
  color: string;
  enabled: number;
  builtin: number;
  stats?: { runs: number; ok: number; cost: number; active: number };
}

export interface ContextRef {
  type: "report" | "idea" | "experiment" | "paper" | "note";
  id: number;
}

export interface Run {
  id: number;
  project_id: string;
  agent_key: string;
  title: string;
  prompt: string;
  status: RunStatus;
  backend: string;
  model: string;
  session_id: string;
  parent_run_id: number | null;
  pipeline_run_id: number | null;
  stage_index: number | null;
  context: ContextRef[];
  activity: string;
  cost_usd: number;
  input_tokens: number;
  output_tokens: number;
  num_turns: number;
  duration_ms: number;
  error: string;
  report_id: number | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  events?: RunEvent[];
  children?: Pick<Run, "id" | "title" | "status" | "created_at">[];
}

export interface RunEvent {
  id: number;
  run_id: number;
  seq: number;
  ts: string;
  kind: "system" | "status" | "thinking" | "text" | "tool_use" | "tool_result" | "result" | "error";
  title: string;
  body: string;
  data: Record<string, any>;
}

export interface Stage {
  agent: string;
  instruction: string;
  approval: boolean;
  status?: RunStatus | "pending";
  run_id?: number | null;
  report_id?: number | null;
  verdict?: string;
}

export interface PipelineTemplate {
  key: string;
  name: string;
  description: string;
  stages: Stage[];
  builtin: number;
}

export interface PipelineRun {
  id: number;
  project_id: string;
  template_key: string;
  name: string;
  goal: string;
  status: "running" | "waiting_approval" | "succeeded" | "failed" | "cancelled";
  current_stage: number;
  stages: Stage[];
  created_at: string;
  finished_at: string | null;
}

export interface Activity {
  id: number;
  project_id: string | null;
  ts: string;
  actor: string;
  kind: string;
  message: string;
  ref: Record<string, number>;
}

export interface Settings {
  runner: "auto" | "claude" | "mock";
  claude_path: string;
  default_model: string;
  default_effort: string;
  permission_mode: string;
  skip_permissions: boolean;
  max_concurrent: number;
  max_budget_usd: number;
  extra_args: string;
  mock_speed: number;
  context_chars: number;
}

export interface Monitor {
  project: Project;
  stats: ProjectStats;
  active_runs: Run[];
  recent_runs: Run[];
  experiments: Experiment[];
  series: Record<string, Record<string, { step: number; value: number }[]>>;
  reports: ReportSummary[];
  pipelines: PipelineRun[];
  activity: Activity[];
  cost_by_agent: { agent_key: string; runs: number; cost: number; ok: number }[];
  daily_activity: { day: string; n: number }[];
}

export interface Overview {
  projects: Project[];
  totals: { projects: number; runs: number; cost: number; active_runs: number; reports: number; reports_7d: number; experiments_running: number };
  activity: Activity[];
  active_runs: Run[];
  recent_reports: ReportSummary[];
  waiting_pipelines: PipelineRun[];
}

export interface SearchHit {
  type: "report" | "idea" | "experiment" | "paper" | "note";
  id: number;
  project_id: string;
  title: string;
  snippet: string;
}

export interface Doctor {
  checks: { name: string; ok: boolean; detail: string }[];
  platform: { system: string; release: string; wsl: boolean };
  claude_path: string | null;
  mcp_add_command: string;
  runner: string;
}
