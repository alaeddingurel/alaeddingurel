import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import type { Experiment, ExperimentStatus } from "../../api/types";
import { LineChart, Sparkline } from "../../components/charts";
import { Drawer, Empty, Field, Modal, StatusBadge } from "../../components/ui";
import { useDialogs } from "../../lib/dialogs";
import { timeAgo } from "../../lib/format";
import { useAgents } from "../../lib/queries";
import { errorText, useToast } from "../../lib/toast";

const STATUSES: ExperimentStatus[] = ["planned", "running", "succeeded", "failed", "abandoned"];

export function Experiments() {
  const { pid = "", eid } = useParams();
  const navigate = useNavigate();
  const dialogs = useDialogs();
  const { data: exps = [] } = useQuery({ queryKey: ["experiments", pid], queryFn: () => api.experiments(pid) });
  const [status, setStatus] = useState<string>("all");
  const [creating, setCreating] = useState(false);
  const shown = exps.filter((e) => status === "all" || e.status === status);

  return (
    <div className="stack">
      <div className="row wrap">
        <div className="row wrap">
          {["all", ...STATUSES].map((s) => (
            <span key={s} className={`chip ${status === s ? "on" : ""}`} onClick={() => setStatus(s)}>
              {s} <span className="muted">{s === "all" ? exps.length : exps.filter((e) => e.status === s).length}</span>
            </span>
          ))}
        </div>
        <span className="grow" />
        <button className="btn" onClick={() => dialogs.launch({ pid, agentKey: "experimenter", prompt: "Run the planned experiments and log metrics" })}>🧪 Ask Experimenter</button>
        <button className="btn primary" onClick={() => setCreating(true)}>＋ New experiment</button>
      </div>
      <div className="card">
        {shown.length === 0 ? (
          <Empty title="No experiments" action={<button className="btn" onClick={() => dialogs.launch({ pid, agentKey: "planner", prompt: "Write a research plan and register the planned experiments" })}>Ask the Planner</button>}>
            The Planner registers planned experiments; the Experimenter runs them and logs metrics live.
          </Empty>
        ) : (
          <table className="table">
            <thead><tr><th>Experiment</th><th>Status</th><th>Results</th><th>Metrics</th><th>By</th><th>Updated</th></tr></thead>
            <tbody>
              {shown.map((e) => <ExperimentRow key={e.id} e={e} onClick={() => navigate(`/projects/${pid}/experiments/${e.id}`)} />)}
            </tbody>
          </table>
        )}
      </div>
      {eid && <ExperimentDrawer id={Number(eid)} pid={pid} onClose={() => navigate(`/projects/${pid}/experiments`)} />}
      {creating && <NewExperiment pid={pid} onClose={() => setCreating(false)} />}
    </div>
  );
}

function ExperimentRow({ e, onClick }: { e: Experiment; onClick: () => void }) {
  const { byKey } = useAgents();
  const key = e.metric_keys[0];
  const detail = useQuery({ queryKey: ["experiment", e.id], queryFn: () => api.experiment(e.id), enabled: !!key });
  const points = (detail.data?.metrics ?? []).filter((m) => m.key === key).map((m) => ({ step: m.step, value: m.value }));
  return (
    <tr className="clickable" onClick={onClick}>
      <td><b>{e.name}</b><div className="muted small clamp-2" style={{ maxWidth: 420 }}>{e.hypothesis}</div></td>
      <td><StatusBadge status={e.status} /></td>
      <td className="mono small">{Object.entries(e.results).slice(0, 3).map(([k, v]) => <div key={k}>{k}: {String(v)}</div>)}</td>
      <td>{key ? <div className="row"><Sparkline points={points} /><span className="muted small">{key}</span></div> : <span className="muted small">—</span>}</td>
      <td className="small">{byKey[e.source]?.name ?? e.source}</td>
      <td className="muted small">{timeAgo(e.updated_at)}</td>
    </tr>
  );
}

function NewExperiment({ pid, onClose }: { pid: string; onClose: () => void }) {
  const [name, setName] = useState("");
  const [hypothesis, setHypothesis] = useState("");
  const [config, setConfig] = useState("{\n  \"seed\": 0\n}");
  const qc = useQueryClient();
  const toast = useToast();
  const create = useMutation({
    mutationFn: () => api.createExperiment(pid, { name, hypothesis, config: JSON.parse(config || "{}") }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["experiments", pid] }); onClose(); },
    onError: (e) => toast(errorText(e), "error"),
  });
  return (
    <Modal title="New experiment" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!name.trim()} onClick={() => create.mutate()}>Create</button></>}>
      <Field label="Name"><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="baseline-seed-sweep" /></Field>
      <Field label="Hypothesis"><textarea className="input" rows={3} value={hypothesis} onChange={(e) => setHypothesis(e.target.value)} /></Field>
      <Field label="Config (JSON)"><textarea className="input code" rows={6} value={config} onChange={(e) => setConfig(e.target.value)} /></Field>
    </Modal>
  );
}

function ExperimentDrawer({ id, pid, onClose }: { id: number; pid: string; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const dialogs = useDialogs();
  const { data: e } = useQuery({ queryKey: ["experiment", id], queryFn: () => api.experiment(id) });
  const [notes, setNotes] = useState("");
  const [config, setConfig] = useState("");
  const [metric, setMetric] = useState({ key: "", value: "" });
  const [keys, setKeys] = useState<string[] | null>(null);
  useEffect(() => {
    if (e) {
      setNotes(e.notes);
      setConfig(JSON.stringify(e.config, null, 2));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [e?.id]);

  const update = useMutation({
    mutationFn: (b: Partial<Experiment>) => api.updateExperiment(id, b),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["experiment", id] }); qc.invalidateQueries({ queryKey: ["experiments", pid] }); toast("Saved", "success"); },
    onError: (err) => toast(errorText(err), "error"),
  });
  const log = useMutation({
    mutationFn: () => api.logMetric(id, { key: metric.key, value: Number(metric.value) }),
    onSuccess: () => { setMetric({ ...metric, value: "" }); qc.invalidateQueries({ queryKey: ["experiment", id] }); },
  });
  const remove = useMutation({ mutationFn: () => api.deleteExperiment(id), onSuccess: () => { qc.invalidateQueries({ queryKey: ["experiments", pid] }); onClose(); } });
  if (!e) return <Drawer onClose={onClose}><div className="card-body">Loading…</div></Drawer>;

  const selected = keys ?? e.metric_keys.slice(0, 3);
  const series = selected.map((k) => ({ name: k, points: (e.metrics ?? []).filter((m) => m.key === k).map((m) => ({ step: m.step, value: m.value })) }));
  const ctx = [{ type: "experiment" as const, id }];

  return (
    <Drawer onClose={onClose}>
      <div className="modal-head">
        <h2>🧪 {e.name}</h2>
        <StatusBadge status={e.status} />
        <span className="grow" />
        <button className="btn ghost icon" onClick={onClose}>✕</button>
      </div>
      <div className="modal-body">
        <div className="row wrap">
          <select className="input" style={{ width: 160 }} value={e.status} onChange={(ev) => update.mutate({ status: ev.target.value as ExperimentStatus })}>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <span className="grow" />
          <button className="btn sm" onClick={() => dialogs.launch({ pid, agentKey: "engineer", prompt: `Implement the code for experiment #${id} (${e.name}).`, context: ctx })}>Implement</button>
          <button className="btn sm" onClick={() => dialogs.launch({ pid, agentKey: "experimenter", prompt: `Run experiment #${id} (${e.name}) and log metrics.`, context: ctx })}>Run</button>
          <button className="btn sm" onClick={() => dialogs.launch({ pid, agentKey: "critic", prompt: `Review experiment #${id} (${e.name}): setup, results and conclusions.`, context: ctx })}>Review</button>
        </div>
        {e.hypothesis && <div className="callout info"><b>Hypothesis.</b> {e.hypothesis}</div>}

        <div className="card card-pad">
          <div className="row wrap" style={{ marginBottom: 8 }}>
            <b>Metrics</b><span className="grow" />
            {e.metric_keys.map((k) => (
              <span key={k} className={`chip ${selected.includes(k) ? "on" : ""}`}
                onClick={() => setKeys(selected.includes(k) ? selected.filter((x) => x !== k) : [...selected, k])}>{k}</span>
            ))}
          </div>
          {e.metric_keys.length ? <LineChart series={series} normalize={series.length > 1} /> : <div className="muted small">No metrics logged yet.</div>}
          <div className="row" style={{ marginTop: 10 }}>
            <input className="input" placeholder="metric" style={{ width: 140 }} value={metric.key} onChange={(ev) => setMetric({ ...metric, key: ev.target.value })} />
            <input className="input" placeholder="value" style={{ width: 110 }} value={metric.value} onChange={(ev) => setMetric({ ...metric, value: ev.target.value })} />
            <button className="btn sm" disabled={!metric.key || metric.value === "" || isNaN(Number(metric.value))} onClick={() => log.mutate()}>Log</button>
          </div>
        </div>

        <div className="grid grid-2">
          <Field label="Results">
            <pre className="card card-pad mono small" style={{ margin: 0, whiteSpace: "pre-wrap" }}>{JSON.stringify(e.results, null, 2)}</pre>
          </Field>
          <Field label="Config (JSON)">
            <textarea className="input code" rows={6} value={config} onChange={(ev) => setConfig(ev.target.value)}
              onBlur={() => { try { const parsed = JSON.parse(config); if (JSON.stringify(parsed) !== JSON.stringify(e.config)) update.mutate({ config: parsed }); } catch { toast("Config is not valid JSON", "error"); } }} />
          </Field>
        </div>
        <Field label="Notes"><textarea className="input" rows={4} value={notes} onChange={(ev) => setNotes(ev.target.value)} onBlur={() => notes !== e.notes && update.mutate({ notes })} /></Field>
        <div className="muted small">Code: <span className="mono">{e.code_path || "—"}</span> · created by {e.source} {timeAgo(e.created_at)}</div>
        {(e.runs ?? []).length > 0 && (
          <Field label="Related runs">
            <div className="card list">
              {e.runs!.map((r) => <Link key={r.id} className="list-item" to={`/projects/${pid}/runs/${r.id}`}><span className="ellipsis grow">{r.title}</span><StatusBadge status={r.status} /></Link>)}
            </div>
          </Field>
        )}
        <div><button className="btn danger sm" onClick={() => confirm("Delete this experiment and its metrics?") && remove.mutate()}>Delete experiment</button></div>
      </div>
    </Drawer>
  );
}
