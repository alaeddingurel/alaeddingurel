/** Small dependency-free SVG charts. */
import { useState } from "react";

export const SERIES_COLORS = ["#8b5cf6", "#22c55e", "#f59e0b", "#06b6d4", "#ec4899", "#3b82f6", "#ef4444"];

type Point = { step: number; value: number };

function niceNum(v: number) {
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1000) return `${(v / 1000).toFixed(1)}k`;
  if (a >= 10) return v.toFixed(0);
  if (a >= 1) return v.toFixed(2);
  return v.toFixed(3);
}

export function LineChart({ series, height = 200, normalize = false }: {
  series: { name: string; points: Point[]; color?: string }[]; height?: number; normalize?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 600, H = height, P = { l: 44, r: 12, t: 10, b: 22 };
  const all = series.flatMap((s) => s.points);
  if (!all.length) return <div className="muted small" style={{ padding: 20, textAlign: "center" }}>No data yet</div>;
  const scaled = series.map((s) => {
    if (!normalize) return s;
    const vs = s.points.map((p) => p.value);
    const mn = Math.min(...vs), mx = Math.max(...vs);
    return { ...s, points: s.points.map((p) => ({ ...p, value: mx === mn ? 0.5 : (p.value - mn) / (mx - mn) })) };
  });
  const pts = scaled.flatMap((s) => s.points);
  const xs = pts.map((p) => p.step), ys = pts.map((p) => p.value);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = normalize ? 0 : Math.min(...ys), y1 = normalize ? 1 : Math.max(...ys);
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const lo = y0, hi = y1;
  const pad = (y1 - y0) * 0.06; y0 -= pad; y1 += pad;
  const sx = (x: number) => P.l + ((x - x0) / (x1 - x0 || 1)) * (W - P.l - P.r);
  const sy = (y: number) => P.t + (1 - (y - y0) / (y1 - y0)) * (H - P.t - P.b);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + f * (hi - lo));
  const steps = Array.from(new Set(xs)).sort((a, b) => a - b);

  return (
    <div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const x = ((e.clientX - r.left) / r.width) * W;
          const step = x0 + ((x - P.l) / (W - P.l - P.r)) * (x1 - x0);
          setHover(steps.reduce((a, b) => (Math.abs(b - step) < Math.abs(a - step) ? b : a), steps[0]));
        }}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={P.l} x2={W - P.r} y1={sy(t)} y2={sy(t)} stroke="var(--border)" strokeDasharray="3 4" />
            <text x={P.l - 6} y={sy(t) + 3} textAnchor="end">{normalize ? `${Math.round(t * 100)}%` : niceNum(t)}</text>
          </g>
        ))}
        <text x={P.l} y={H - 6}>{x0}</text>
        <text x={W - P.r} y={H - 6} textAnchor="end">{x1}</text>
        {scaled.map((s, i) => {
          const color = s.color ?? SERIES_COLORS[i % SERIES_COLORS.length];
          const sorted = [...s.points].sort((a, b) => a.step - b.step);
          const d = sorted.map((p, j) => `${j ? "L" : "M"}${sx(p.step).toFixed(1)},${sy(p.value).toFixed(1)}`).join(" ");
          return (
            <g key={s.name}>
              <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {sorted.length === 1 && <circle cx={sx(sorted[0].step)} cy={sy(sorted[0].value)} r={3} fill={color} />}
            </g>
          );
        })}
        {hover !== null && (
          <g>
            <line x1={sx(hover)} x2={sx(hover)} y1={P.t} y2={H - P.b} stroke="var(--border-strong)" />
            {scaled.map((s, i) => {
              const p = s.points.find((q) => q.step === hover);
              return p ? <circle key={s.name} cx={sx(p.step)} cy={sy(p.value)} r={3.5} fill={s.color ?? SERIES_COLORS[i % SERIES_COLORS.length]} /> : null;
            })}
          </g>
        )}
      </svg>
      <div className="legend" style={{ marginTop: 6 }}>
        {series.map((s, i) => {
          const p = hover !== null ? s.points.find((q) => q.step === hover) : s.points[s.points.length - 1];
          return (
            <span key={s.name}>
              <i style={{ background: s.color ?? SERIES_COLORS[i % SERIES_COLORS.length] }} />
              {s.name}{p ? <b style={{ marginLeft: 6 }}>{niceNum(p.value)}</b> : null}
            </span>
          );
        })}
        {hover !== null && <span className="muted">step {hover}</span>}
      </div>
    </div>
  );
}

export function Sparkline({ points, color = "#8b5cf6", width = 120, height = 32 }: { points: Point[]; color?: string; width?: number; height?: number }) {
  if (points.length < 2) return <span className="muted small">—</span>;
  const vs = points.map((p) => p.value);
  const mn = Math.min(...vs), mx = Math.max(...vs);
  const d = points
    .map((p, i) => `${i ? "L" : "M"}${((i / (points.length - 1)) * width).toFixed(1)},${(height - 2 - ((p.value - mn) / (mx - mn || 1)) * (height - 4)).toFixed(1)}`)
    .join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <path d={d} fill="none" stroke={color} strokeWidth={1.8} />
    </svg>
  );
}

export function Bars({ values, labels }: { values: number[]; labels?: string[] }) {
  const mx = Math.max(1, ...values);
  return (
    <div className="bars">
      {values.map((v, i) => (
        <span key={i} style={{ height: `${(v / mx) * 100}%` }} title={`${labels?.[i] ?? i}: ${v}`} />
      ))}
    </div>
  );
}

export function StackBar({ parts }: { parts: { value: number; color: string; label: string }[] }) {
  const total = parts.reduce((a, b) => a + b.value, 0) || 1;
  return (
    <div className="progress" style={{ height: 8 }}>
      {parts.map((p) => (
        <span key={p.label} title={`${p.label}: ${p.value}`} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />
      ))}
    </div>
  );
}
