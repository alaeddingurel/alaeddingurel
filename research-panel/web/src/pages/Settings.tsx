import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { Settings as S } from "../api/types";
import { Card, Field, Loading, Segmented } from "../components/ui";
import { copy } from "../lib/format";
import { usePrefs } from "../lib/prefs";
import { useSettings } from "../lib/queries";
import { errorText, useToast } from "../lib/toast";

export function Settings() {
  const { data } = useSettings();
  const doctor = useQuery({ queryKey: ["doctor"], queryFn: api.doctor });
  const [form, setForm] = useState<S | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const prefs = usePrefs();
  useEffect(() => { if (data) setForm(data); }, [data]);

  const save = useMutation({
    mutationFn: () => api.saveSettings(form!),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["settings"] }); qc.invalidateQueries({ queryKey: ["health"] }); qc.invalidateQueries({ queryKey: ["doctor"] }); toast("Settings saved", "success"); },
    onError: (e) => toast(errorText(e), "error"),
  });
  const install = useMutation({
    mutationFn: api.installClaude,
    onSuccess: (r) => toast(`Installed ${r.commands.length} slash commands. MCP: ${r.mcp ?? "skipped"}`, "success"),
    onError: (e) => toast(errorText(e), "error"),
  });
  if (!form) return <div className="page"><Loading /></div>;
  const set = <K extends keyof S>(k: K, v: S[K]) => setForm({ ...form, [k]: v });

  return (
    <div className="page">
      <div className="page-head"><div className="grow"><h1>Settings</h1><p>How agents run on this machine (desktop or WSL) and how the panel connects to your Claude Code.</p></div>
        <button className="btn primary" onClick={() => save.mutate()}>Save settings</button></div>
      <div className="grid grid-2" style={{ alignItems: "start" }}>
        <div className="stack">
          <Card title="Agent runner">
            <div className="stack">
              <Field label="Runner" hint="auto = use Claude Code when the CLI is found, otherwise the mock runner (demo data, no tokens).">
                <Segmented value={form.runner} onChange={(v) => set("runner", v)} options={[{ value: "auto", label: "Auto" }, { value: "claude", label: "Claude Code" }, { value: "mock", label: "Mock (demo)" }]} />
              </Field>
              <Field label="Claude Code CLI path"><input className="input mono" value={form.claude_path} onChange={(e) => set("claude_path", e.target.value)} /></Field>
              <div className="grid grid-2">
                <Field label="Default model" hint="Empty = your Claude Code default"><input className="input" value={form.default_model} placeholder="opus / sonnet / haiku / full id" onChange={(e) => set("default_model", e.target.value)} /></Field>
                <Field label="Default effort">
                  <select className="input" value={form.default_effort} onChange={(e) => set("default_effort", e.target.value)}>
                    {["", "low", "medium", "high", "xhigh", "max"].map((x) => <option key={x} value={x}>{x || "default"}</option>)}
                  </select>
                </Field>
                <Field label="Max concurrent runs"><input className="input" type="number" min={1} max={16} value={form.max_concurrent} onChange={(e) => set("max_concurrent", Number(e.target.value))} /></Field>
                <Field label="Budget per run (USD)" hint="--max-budget-usd · 0 = no limit"><input className="input" type="number" min={0} step={0.5} value={form.max_budget_usd} onChange={(e) => set("max_budget_usd", Number(e.target.value))} /></Field>
              </div>
              <Field label="Permission mode" hint="Headless runs can't ask you. Agents may use their allowed tools; acceptEdits lets them edit files in the workspace.">
                <select className="input" value={form.permission_mode} onChange={(e) => set("permission_mode", e.target.value)}>
                  {["acceptEdits", "default", "plan", "auto"].map((m) => <option key={m}>{m}</option>)}
                </select>
              </Field>
              <label className="check"><input type="checkbox" checked={form.skip_permissions} onChange={(e) => set("skip_permissions", e.target.checked)} />
                <span>Skip all permission checks <span className="muted small">(--dangerously-skip-permissions — only in a sandbox/VM)</span></span></label>
              {form.skip_permissions && <div className="callout warn small">Agents will be able to run any command on this machine without restriction. Use only in an isolated environment.</div>}
              <Field label="Extra CLI arguments" hint="Appended to every claude invocation, e.g. --add-dir ~/datasets"><input className="input mono" value={form.extra_args} onChange={(e) => set("extra_args", e.target.value)} /></Field>
              <div className="grid grid-2">
                <Field label="Context chars per item" hint="How much of each referenced report/idea is inlined"><input className="input" type="number" value={form.context_chars} onChange={(e) => set("context_chars", Number(e.target.value))} /></Field>
                <Field label="Mock speed" hint="Demo runner speed multiplier"><input className="input" type="number" min={0.1} step={0.5} value={form.mock_speed} onChange={(e) => set("mock_speed", Number(e.target.value))} /></Field>
              </div>
            </div>
          </Card>
          <Card title="Appearance">
            <div className="row wrap" style={{ gap: 20 }}>
              <Field label="Theme"><Segmented value={prefs.theme} onChange={prefs.setTheme} options={[{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }]} /></Field>
              <Field label="Pixel mode"><Segmented value={prefs.pixel ? "on" : "off"} onChange={(v) => prefs.setPixel(v === "on")} options={[{ value: "off", label: "Modern" }, { value: "on", label: "👾 Pixel" }]} /></Field>
            </div>
          </Card>
        </div>
        <div className="stack">
          <Card title="System check" actions={<button className="btn sm" onClick={() => doctor.refetch()}>Re-check</button>}>
            {doctor.data ? (
              <div className="stack small" style={{ gap: 8 }}>
                {doctor.data.checks.map((c) => (
                  <div key={c.name} className="row" style={{ alignItems: "flex-start" }}>
                    <span style={{ color: c.ok ? "var(--green)" : "var(--amber)" }}>{c.ok ? "✔" : "!"}</span>
                    <b style={{ minWidth: 150 }}>{c.name}</b><span className="muted mono" style={{ overflowWrap: "anywhere" }}>{c.detail}</span>
                  </div>
                ))}
                <div className="row"><span>🖥</span><b style={{ minWidth: 150 }}>Platform</b><span className="muted">{doctor.data.platform.system} {doctor.data.platform.wsl ? "(WSL)" : ""}</span></div>
                <div className="row"><span>▶</span><b style={{ minWidth: 150 }}>Active runner</b><span className="muted">{doctor.data.runner}</span></div>
              </div>
            ) : <Loading />}
          </Card>
          <Card title="Use the panel from your own Claude Code">
            <div className="stack small">
              <div>Every project workspace already contains <code>.mcp.json</code>, <code>CLAUDE.md</code> and slash commands — run <code>claude</code> inside it and use <code>/lit-review</code>, <code>/plan</code>, <code>/review</code>, <code>/run-experiment</code>, <code>/panel-status</code>…</div>
              <div>To get the panel tools and <code>/rp-*</code> commands in <b>every</b> Claude Code session (any folder):</div>
              <button className="btn primary" style={{ alignSelf: "flex-start" }} disabled={install.isPending} onClick={() => install.mutate()}>Install into Claude Code</button>
              <div className="muted">or run in a terminal:</div>
              {doctor.data && <div className="codeline"><code>{doctor.data.mcp_add_command}</code><button className="btn ghost sm" onClick={() => { copy(doctor.data!.mcp_add_command); toast("Copied"); }}>Copy</button></div>}
              <div className="codeline"><code>rp install-claude</code><button className="btn ghost sm" onClick={() => { copy("rp install-claude"); toast("Copied"); }}>Copy</button></div>
              <div className="muted">Then ask Claude things like “log this result to experiment 3”, “add this paper to my research panel” or “what's the status of my projects?”.</div>
            </div>
          </Card>
          <Card title="Keyboard shortcuts">
            <div className="stack small" style={{ gap: 6 }}>
              <div className="row"><kbd>Ctrl</kbd>+<kbd>K</kbd> or <kbd>/</kbd><span className="muted">command palette & search</span></div>
              <div className="row"><kbd>N</kbd><span className="muted">assign a task (inside a project)</span></div>
              <div className="row"><kbd>Ctrl</kbd>+<kbd>Enter</kbd><span className="muted">launch / send in dialogs</span></div>
              <div className="row"><kbd>Esc</kbd><span className="muted">close dialogs</span></div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
