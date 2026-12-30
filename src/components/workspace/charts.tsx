import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Server-rendered SVG charts (after Mirepa's components/os/charts.tsx). No client
 * JavaScript, so they also work in print and PDF. Every chart carries an
 * accessible description and the numbers behind "Show the numbers".
 */

export const CHART_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)"];

/** Drawn at three widths and chosen by the room the chart has, so its labels stay the same size everywhere. */
const WIDE = "hidden @3xl:block print:hidden";
const MEDIUM = "hidden @lg:block @3xl:hidden print:block";
const NARROW = "@lg:hidden print:hidden";

function Numbers({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-3 print:hidden">
      <summary className="cursor-pointer text-xs text-ink-3 hover:text-ink">Show the numbers</summary>
      <table className="mt-2 w-full text-xs">
        <thead>
          <tr className="text-left text-ink-3">{head.map((h) => <th key={h} className="py-1 pr-3 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j} className={cn("py-1 pr-3", j > 0 && "num text-right")}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

// ── columns (history + forecast) ────────────────────────────────────────────

export interface Series {
  key: string;
  label: string;
  color?: string;
}

export function ColumnChart({
  groups,
  series,
  format = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 0 }),
  height = 200,
  markerIndex,
  markerLabel,
  caption,
}: {
  groups: { label: string; values: Record<string, number | null> }[];
  series: Series[];
  format?: (n: number) => string;
  height?: number;
  /** Draws a divider before this group, e.g. where forecasts begin. */
  markerIndex?: number;
  markerLabel?: string;
  caption?: ReactNode;
}) {
  const values = groups.flatMap((g) => series.map((s) => g.values[s.key] ?? 0));
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const span = max - min;
  const padX = 8;
  const y = (v: number) => ((max - v) / span) * (height - 28);
  const zero = y(0);

  const draw = (W: number, shown: string) => {
    const groupW = (W - padX * 2) / Math.max(groups.length, 1);
    const barW = Math.min(34, (groupW - 12) / series.length);
    // Long names step down a line in turn when they would run into each other.
    const crowded = groups.some((g) => g.label.length * 6 > groupW);
    return (
      <svg viewBox={`0 0 ${W} ${height + (crowded ? 12 : 0)}`} className={cn("w-full", shown)} role="img" aria-label={`${series.map((s) => s.label).join(" and ")} by period`} preserveAspectRatio="xMidYMid meet">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <line key={t} x1={0} x2={W} y1={t * (height - 28)} y2={t * (height - 28)} stroke="var(--chart-grid)" strokeWidth={1} />
        ))}
        {markerIndex !== undefined && markerIndex > 0 && markerIndex < groups.length ? (
          <g>
            <line x1={padX + markerIndex * groupW} x2={padX + markerIndex * groupW} y1={0} y2={height - 24} stroke="var(--line-strong)" strokeDasharray="4 3" />
            {markerLabel ? <text x={padX + markerIndex * groupW + 6} y={12} className="fill-ink-3 text-[10px]">{markerLabel}</text> : null}
          </g>
        ) : null}
        {groups.map((g, gi) => (
          <g key={g.label}>
            {series.map((s, si) => {
              const v = g.values[s.key];
              if (v === null || v === undefined) return null;
              const x = padX + gi * groupW + (groupW - barW * series.length) / 2 + si * barW;
              const top = v >= 0 ? y(v) : zero;
              const h = Math.max(1, Math.abs(zero - y(v)));
              return <rect key={s.key} x={x + 1} y={top} width={barW - 2} height={h} rx={2} fill={s.color ?? CHART_COLORS[si % CHART_COLORS.length]} />;
            })}
            <text x={padX + gi * groupW + groupW / 2} y={height - 8 + (crowded && gi % 2 ? 13 : 0)} textAnchor="middle" className="fill-ink-3 text-[11px]">
              {g.label}
            </text>
          </g>
        ))}
        <line x1={0} x2={W} y1={zero} y2={zero} stroke="var(--line-strong)" strokeWidth={1} />
      </svg>
    );
  };

  return (
    <figure className="@container grid gap-2">
      {draw(900, WIDE)}
      {draw(600, MEDIUM)}
      {draw(360, NARROW)}
      <figcaption className="flex flex-wrap items-center gap-4 text-xs text-ink-2">
        {series.map((s, i) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[3px]" style={{ background: s.color ?? CHART_COLORS[i % CHART_COLORS.length] }} aria-hidden />
            {s.label}
          </span>
        ))}
        {caption}
      </figcaption>
      <Numbers head={["Period", ...series.map((s) => s.label)]} rows={groups.map((g) => [g.label, ...series.map((s) => (g.values[s.key] === null || g.values[s.key] === undefined ? "No record" : format(g.values[s.key]!)))])} />
    </figure>
  );
}

// ── donut ───────────────────────────────────────────────────────────────────

export function Donut({ slices, size = 150, caption }: { slices: { label: string; value: number; color?: string }[]; size?: number; caption?: string }) {
  const total = slices.reduce((s, x) => s + x.value, 0) || 1;
  const r = 60;
  const c = 2 * Math.PI * r;
  // Pre-compute each slice's start so nothing is mutated while rendering.
  const starts: number[] = [];
  slices.reduce((acc, x) => {
    starts.push(acc);
    return acc + (x.value / total) * c;
  }, 0);
  return (
    <figure className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 160 160" width={size} height={size} role="img" aria-label={slices.map((s) => `${s.label} ${Math.round((s.value / total) * 100)}%`).join(", ")}>
        <g transform="rotate(-90 80 80)">
          {slices.map((s, i) => {
            const len = (s.value / total) * c;
            return <circle key={s.label} cx={80} cy={80} r={r} fill="none" stroke={s.color ?? CHART_COLORS[i % CHART_COLORS.length]} strokeWidth={26} strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-starts[i]!} />;
          })}
        </g>
      </svg>
      <figcaption className="grid gap-1.5 text-sm">
        {slices.map((s, i) => (
          <span key={s.label} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: s.color ?? CHART_COLORS[i % CHART_COLORS.length] }} aria-hidden />
            <span className="text-ink-2">{s.label}</span>
            <span className="num ml-auto text-ink">{Math.round((s.value / total) * 100)}%</span>
          </span>
        ))}
        {caption ? <span className="text-xs text-ink-3">{caption}</span> : null}
      </figcaption>
    </figure>
  );
}

// ── bullet (score vs target) ────────────────────────────────────────────────

export function Bullet({ label, value, max, target, format = (n) => n.toFixed(1), tone = "brand" }: { label: string; value: number; max: number; target?: number; format?: (n: number) => string; tone?: "brand" | "pos" | "warn" | "neg" }) {
  const pct = Math.max(0, Math.min(1, max ? value / max : 0));
  const fill = { brand: "bg-[var(--chart-1)]", pos: "bg-pos", warn: "bg-warn", neg: "bg-neg" }[tone];
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-ink-2">{label}</span>
        <span className="num text-ink">
          {format(value)}
          <span className="text-ink-3">{target !== undefined ? ` of ${format(target)} needed` : ` of ${format(max)}`}</span>
        </span>
      </div>
      <div className="relative h-2.5 rounded-full bg-surface-2" role="img" aria-label={`${label}: ${format(value)} of ${format(max)}${target !== undefined ? `, target ${format(target)}` : ""}`}>
        <span className={cn("grow-x block h-full rounded-full", fill)} style={{ width: `${pct * 100}%` }} />
        {target !== undefined && max ? <span className="absolute inset-y-[-3px] w-px bg-ink" style={{ left: `${Math.min(1, target / max) * 100}%` }} aria-hidden /> : null}
      </div>
    </div>
  );
}

// ── sparkline ───────────────────────────────────────────────────────────────

export function Sparkline({ points, label, height = 36, className }: { points: number[]; label: string; height?: number; className?: string }) {
  if (!points.length) return null;
  const W = 240;
  const max = Math.max(...points, 1);
  const step = points.length > 1 ? W / (points.length - 1) : W;
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)} ${(height - (p / max) * (height - 4) - 2).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className={cn("w-full", className)} role="img" aria-label={label} preserveAspectRatio="none">
      <path d={`${path} L${W} ${height} L0 ${height} Z`} fill="var(--brand-soft)" />
      <path d={path} fill="none" stroke="var(--chart-1)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// ── area  ─────────────────────────────────────────────────────────────

export interface AreaPoint {
  label: string;
  value: number;
}

/** A short, stable id for SVG defs, from the chart's own label (no client hook needed). */
function defId(label: string) {
  let h = 0;
  for (let i = 0; i < label.length; i++) h = (h * 31 + label.charCodeAt(i)) | 0;
  return `area-${(h >>> 0).toString(36)}`;
}

/**
 * The primary trend chart: one soft line with a gradient fill, a dashed
 * target, a few quiet gridlines and the latest value called out at the end.
 * Server-rendered SVG, scaled to its container, with the numbers behind
 * "Show the numbers".
 */
export function AreaChart({
  points,
  label,
  format = (n) => n.toLocaleString("en-US"),
  target,
  height = 220,
  className,
}: {
  points: AreaPoint[];
  label: string;
  format?: (n: number) => string;
  target?: { value: number; label: string };
  height?: number;
  className?: string;
}) {
  if (points.length < 2) {
    return <p className="text-[0.8125rem] text-ink-3">Not enough history to draw yet.</p>;
  }
  const H = height;
  const padL = 44;
  const padR = 24;
  const padT = 28;
  const padB = 26;
  const values = points.map((p) => p.value).concat(target ? [target.value] : []);
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (hi === lo) {
    hi += Math.abs(hi) * 0.1 || 1;
    lo -= Math.abs(lo) * 0.1 || 1;
  }
  const span = hi - lo;
  lo -= span * 0.12;
  hi += span * 0.12;
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);

  // Round tick steps (1, 2 or 5 times a power of ten), so the axis reads 5, 10, 15 rather than 7.396.
  const raw = (hi - lo) / 3;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((x) => x >= raw) ?? raw;
  const grid: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi && grid.length < 6; v += step) grid.push(Number(v.toPrecision(12)));
  const tickEvery = Math.max(1, Math.ceil(points.length / 5));
  const last = points[points.length - 1];
  const callout = format(last.value);
  const cw = Math.max(36, callout.length * 7 + 16);

  const draw = (W: number, shown: string) => {
    const x = (i: number) => padL + (i * (W - padL - padR)) / (points.length - 1);
    // A gentle monotone curve through the points.
    const xs = points.map((_, i) => x(i));
    const ys = points.map((p) => y(p.value));
    let d = `M${xs[0]},${ys[0]}`;
    for (let i = 1; i < points.length; i++) {
      const cx = (xs[i - 1] + xs[i]) / 2;
      d += ` C${cx},${ys[i - 1]} ${cx},${ys[i]} ${xs[i]},${ys[i]}`;
    }
    const area = `${d} L${xs[xs.length - 1]},${H - padB} L${xs[0]},${H - padB} Z`;
    const lx = xs[xs.length - 1];
    const ly = ys[ys.length - 1];
    const id = `${defId(label)}-${W}`;
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className={cn("h-auto w-full overflow-visible", shown)} role="img" aria-label={`${label}: latest ${callout} (${last.label})`}>
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--area-top)" />
            <stop offset="100%" stopColor="var(--area-bottom)" />
          </linearGradient>
        </defs>
        {grid.map((g) => (
          <g key={g}>
            <line x1={padL} x2={W - padR} y1={y(g)} y2={y(g)} stroke="var(--chart-grid)" strokeWidth={1} />
            <text x={padL - 8} y={y(g) + 4} textAnchor="end" className="fill-[var(--ink-3)] text-[11px]">
              {format(g)}
            </text>
          </g>
        ))}
        {target ? (
          <g>
            <line x1={padL} x2={W - padR} y1={y(target.value)} y2={y(target.value)} stroke="var(--neg)" strokeWidth={1.25} strokeDasharray="4 4" opacity={0.7} />
            <text x={padL + 6} y={y(target.value) - 6} className="fill-[var(--neg)] text-[11px]">
              {target.label}
            </text>
          </g>
        ) : null}
        <path d={area} fill={`url(#${id})`} />
        <path d={d} fill="none" stroke="var(--chart-1)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        {points.map((p, i) =>
          i % tickEvery === 0 || i === points.length - 1 ? (
            <text key={p.label + i} x={xs[i]} y={H - 6} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} className="fill-[var(--ink-3)] text-[11px]">
              {p.label}
            </text>
          ) : null,
        )}
        <g>
          <rect x={lx - cw / 2} y={ly - 34} width={cw} height={22} rx={11} fill="var(--ink)" />
          <text x={lx} y={ly - 19} textAnchor="middle" className="fill-[var(--bg)] text-[11px] font-medium">
            {callout}
          </text>
          <circle cx={lx} cy={ly} r={5} fill="var(--surface)" stroke="var(--ink)" strokeWidth={1.5} />
        </g>
      </svg>
    );
  };

  return (
    <figure className={cn("@container grid gap-1", className)}>
      {draw(900, WIDE)}
      {draw(600, MEDIUM)}
      {draw(360, NARROW)}
      <Numbers head={["Period", label]} rows={points.map((p) => [p.label, format(p.value)])} />
    </figure>
  );
}

// ── segment bar  ──────────────────────────────────────────────────────

/** Parts of one whole on a single rounded bar, with a legend that carries the counts. */
export function SegmentBar({
  segments,
  label,
  format = (n) => n.toLocaleString("en-US"),
}: {
  segments: { label: string; value: number; color?: string }[];
  label: string;
  /** How a value reads in the legend and to a screen reader; money passes one that carries its ISO code. */
  format?: (n: number) => string;
}) {
  const total = segments.reduce((s, x) => s + x.value, 0);
  return (
    <div className="grid gap-2.5">
      <div className="flex h-2.5 gap-1 overflow-hidden" role="img" aria-label={`${label}: ${segments.map((s) => `${s.label} ${format(s.value)}`).join(", ")}`}>
        {total === 0 ? <span className="h-full flex-1 rounded-full bg-surface-2" /> : null}
        {segments.map((s, i) =>
          s.value > 0 ? (
            <span key={s.label} className="h-full rounded-full" style={{ flexGrow: s.value, background: s.color ?? CHART_COLORS[i % CHART_COLORS.length] }} />
          ) : null,
        )}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3">
        {segments.map((s, i) => (
          <li key={s.label} className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: s.color ?? CHART_COLORS[i % CHART_COLORS.length] }} aria-hidden />
            {s.label} <span className="num text-ink-2">{format(s.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
