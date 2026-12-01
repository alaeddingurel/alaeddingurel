import { useEffect, type ReactNode } from "react";
import { AgentSprite } from "../pixel/PixelCanvas";

const TONES: Record<string, string> = {
  // runs
  queued: "amber", running: "violet", succeeded: "green", failed: "red", cancelled: "gray",
  // ideas
  new: "blue", exploring: "cyan", promising: "violet", adopted: "green", rejected: "gray",
  // experiments
  planned: "blue", abandoned: "gray",
  // papers
  to_read: "gray", reading: "cyan", read: "blue", key: "amber",
  // projects / pipelines
  active: "green", paused: "amber", done: "blue", archived: "gray", waiting_approval: "amber", pending: "gray",
  ACCEPT: "green", REVISE: "amber", REJECT: "red",
};

const LABELS: Record<string, string> = { to_read: "to read", waiting_approval: "needs approval" };

export function StatusBadge({ status, pulse }: { status: string; pulse?: boolean }) {
  const tone = TONES[status] ?? "gray";
  return (
    <span className={`badge tone-${tone}`}>
      {pulse || status === "running" ? <span className="spinner" style={{ width: 9, height: 9, borderWidth: 1.5 }} /> : <span className="bdot" />}
      {LABELS[status] ?? status}
    </span>
  );
}

export function Badge({ children, tone = "gray" }: { children: ReactNode; tone?: string }) {
  return <span className={`badge tone-${tone}`}>{children}</span>;
}

export function Card({ title, actions, children, className = "", pad = true }: {
  title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean;
}) {
  return (
    <section className={`card ${className}`}>
      {title !== undefined && (
        <div className="card-head">
          <h3>{title}</h3>
          <div className="grow" />
          {actions}
        </div>
      )}
      {pad ? <div className="card-body">{children}</div> : children}
    </section>
  );
}

export function Kpi({ label, value, sub, accent }: { label: string; value: ReactNode; sub?: ReactNode; accent?: string }) {
  return (
    <div className="card kpi" style={accent ? { borderTop: `3px solid ${accent}` } : undefined}>
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

export function Empty({ title, children, action, sprite = true }: { title: string; children?: ReactNode; action?: ReactNode; sprite?: boolean }) {
  return (
    <div className="empty">
      {sprite && <AgentSprite sprite={{ shirt: "#475569", hair: "#64748b", accessory: "glasses" }} state="idle" scale={3} />}
      <div className="empty-title">{title}</div>
      {children && <div className="small">{children}</div>}
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  );
}

export function Spinner() {
  return <span className="spinner" />;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <div className="empty"><Spinner /> <span style={{ marginLeft: 8 }}>{label}</span></div>;
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
}

export function Modal({ title, onClose, children, footer, wide }: {
  title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  useEscape(onClose);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h2>{title}</h2>
          <div className="grow" />
          <button className="btn ghost icon" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEscape(onClose);
  return (
    <>
      <div className="drawer-overlay" onClick={onClose} />
      <aside className="drawer">{children}</aside>
    </>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: {
  value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.value} className={o.value === value ? "on" : ""} onClick={() => onChange(o.value)} type="button">
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const STEP_ICONS: Record<string, string> = {
  system: "⚙", status: "💬", thinking: "💭", text: "✎", tool_use: "🛠", tool_result: "↳", result: "✓", error: "!",
};

export const ACTIVITY_ICONS: Record<string, string> = {
  project: "📁", idea: "💡", experiment: "🧪", paper: "📄", note: "📝", report: "📑", run: "🤖", pipeline: "⛓",
};

export const PROJECT_ICONS = ["🧪", "🔬", "🧠", "📊", "🧬", "🤖", "🛰", "⚗️", "📚", "🌍", "💡", "🧮"];
export const COLORS = ["#8b5cf6", "#3b82f6", "#06b6d4", "#22c55e", "#f59e0b", "#ef4444", "#ec4899", "#64748b"];
