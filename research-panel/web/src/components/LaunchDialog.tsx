import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api/client";
import type { ContextRef } from "../api/types";
import { useAgents } from "../lib/queries";
import { errorText, useToast } from "../lib/toast";
import { AgentSprite } from "../pixel/PixelCanvas";
import { ContextPicker } from "./ContextPicker";
import { Field, Modal } from "./ui";

export const QUICK_TASKS: Record<string, string[]> = {
  scout: ["Survey the state of the art for our research question", "Find datasets and benchmarks used for this problem", "Find the most relevant papers from the last 12 months"],
  ideator: ["Brainstorm ideas that fill the gaps found in the latest literature review", "Propose cheap experiments that could falsify our main hypothesis"],
  planner: ["Write a research plan for the highest-priority idea", "Design ablations and baselines for the current plan"],
  critic: ["Review the latest research plan", "Review the code in code/ for bugs and reproducibility", "Review the latest experiment report"],
  engineer: ["Implement a baseline for the planned experiments", "Add an evaluation script with fixed seeds", "Write tests and a smoke run for code/"],
  experimenter: ["Run the planned experiments and log metrics", "Run a 3-seed sweep of the best configuration", "Analyse existing results and make plots"],
  writer: ["Write a weekly progress report", "Draft a 4-page workshop paper", "Write an abstract and introduction"],
};

const MODELS = [
  { value: "", label: "Default" },
  { value: "opus", label: "Opus" },
  { value: "sonnet", label: "Sonnet" },
  { value: "haiku", label: "Haiku" },
];

export function LaunchDialog({ pid, agentKey, prompt: initialPrompt = "", context: initialContext = [], onClose }: {
  pid: string; agentKey?: string; prompt?: string; context?: ContextRef[]; onClose: () => void;
}) {
  const { agents } = useAgents();
  const enabled = agents.filter((a) => a.enabled);
  const [agent, setAgent] = useState(agentKey ?? "scout");
  const [prompt, setPrompt] = useState(initialPrompt);
  const [context, setContext] = useState<ContextRef[]>(initialContext);
  const [model, setModel] = useState("");
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const current = agents.find((a) => a.key === agent);

  const start = useMutation({
    mutationFn: () => api.startRun(pid, { agent_key: agent, prompt, context, model }),
    onSuccess: (run) => {
      qc.invalidateQueries({ queryKey: ["runs"] });
      toast(`${current?.name ?? "Agent"} is on it`, "success");
      onClose();
      navigate(`/projects/${pid}/runs/${run.id}`);
    },
    onError: (e) => toast(errorText(e), "error"),
  });

  return (
    <Modal
      title="Assign a task"
      onClose={onClose}
      wide
      footer={
        <>
          <span className="muted small grow">Tip: <kbd>Ctrl</kbd>+<kbd>Enter</kbd> to launch</span>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!prompt.trim() || start.isPending} onClick={() => start.mutate()}>
            {start.isPending ? "Launching…" : `Launch ${current?.name ?? ""}`}
          </button>
        </>
      }
    >
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(118px, 1fr))", gap: 8 }}>
        {enabled.map((a) => (
          <button
            key={a.key}
            type="button"
            className="card hoverable"
            onClick={() => setAgent(a.key)}
            style={{
              padding: 10, display: "flex", flexDirection: "column", alignItems: "center", gap: 4, color: "inherit", font: "inherit",
              borderColor: a.key === agent ? a.color : undefined, background: a.key === agent ? `${a.color}18` : undefined,
            }}
          >
            <AgentSprite sprite={a.sprite} state={a.key === agent ? "working" : "idle"} scale={2} />
            <b style={{ fontSize: 12.5 }}>{a.name}</b>
            <span className="muted" style={{ fontSize: 11 }}>{a.role}</span>
          </button>
        ))}
      </div>
      {current && <div className="muted small">{current.description}</div>}
      <Field label="Task">
        <textarea
          className="input"
          autoFocus
          rows={5}
          value={prompt}
          placeholder="Describe what this agent should do…"
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && prompt.trim()) start.mutate();
          }}
        />
      </Field>
      {(QUICK_TASKS[agent] ?? []).length > 0 && (
        <div className="row wrap">
          {QUICK_TASKS[agent].map((t) => (
            <span key={t} className="chip" onClick={() => setPrompt(t)}>{t}</span>
          ))}
        </div>
      )}
      <Field label="Context to hand over" hint="Selected items are inlined into the prompt; reports are also available as files in the workspace.">
        <ContextPicker pid={pid} value={context} onChange={setContext} />
      </Field>
      <Field label="Model" hint="Overrides the agent's and the global default for this run.">
        <div className="row wrap">
          {MODELS.map((m) => (
            <span key={m.value} className={`chip ${model === m.value ? "on" : ""}`} onClick={() => setModel(m.value)}>{m.label}</span>
          ))}
          <input className="input" style={{ width: 220 }} placeholder="or a full model id" value={MODELS.some((m) => m.value === model) ? "" : model}
            onChange={(e) => setModel(e.target.value)} />
        </div>
      </Field>
    </Modal>
  );
}
