import Link from "@/components/workspace/link";
import { useId, type CSSProperties, type ReactNode } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A figure that explains itself.
 *
 *   12.5 h              ← value, large only when it is the screen's signal
 *   Approved hours
 *   ↗ 12% vs plan       ← comparison: always says against what
 *
 * With `explain`, the value opens a small panel (the native `popover`, so it
 * needs no client JavaScript and closes on Escape or a click outside) with the
 * actual, the reference, the variance and the drivers, each driver linking one
 * level further down. Positioned under the figure with CSS anchor positioning
 * where the browser has it, and centred where it does not.
 */

export type Direction = "up" | "down" | "flat";
export type Tone = "pos" | "neg" | "warn" | "neutral";

const toneClass: Record<Tone, string> = {
  pos: "text-pos",
  neg: "text-neg",
  warn: "text-warn",
  neutral: "text-ink-3",
};
const arrows = { up: ArrowUpRight, down: ArrowDownRight, flat: ArrowRight };

export interface Comparison {
  /** "12%", "USD 0.3M", "3 days". The arrow gives the direction, not a sign. */
  delta: ReactNode;
  /** "vs target", "vs last semester". Never left out. */
  against: string;
  direction?: Direction;
  /** Whether this movement is good news. Falls back to neutral. */
  tone?: Tone;
}

export interface Explanation {
  rows: { label: string; value: ReactNode; tone?: Tone }[];
  drivers?: { label: string; value?: ReactNode; href?: string }[];
  note?: ReactNode;
}

export function Metric({
  label,
  value,
  unit,
  comparison,
  context,
  explain,
  size = "md",
  className,
}: {
  label: string;
  value: ReactNode;
  /** Shown smaller beside the value: an ISO code, "h", "%", "days". */
  unit?: ReactNode;
  comparison?: Comparison;
  /** A plain line under the label, for when there is nothing to compare with. */
  context?: ReactNode;
  explain?: Explanation;
  /** `lg` for the one primary signal on a screen. */
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const id = useId();
  const popId = `metric-${id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const anchor = { anchorName: `--${popId}` } as CSSProperties;
  const Arrow = comparison ? arrows[comparison.direction ?? "flat"] : null;

  const figure = (
    <span
      className={cn(
        "inline-flex items-baseline gap-1.5 whitespace-nowrap text-ink tabular-nums",
        size === "lg"
          ? "text-[min(3.25rem,16cqi)] leading-none font-light tracking-[-0.045em] sm:text-[min(3.75rem,16cqi)]"
          : size === "md"
            ? "text-[min(2rem,10cqi)] leading-tight font-normal tracking-[-0.035em]"
            : "text-[1.375rem] leading-tight font-normal tracking-[-0.02em]",
      )}
    >
      {value ?? <span className="text-base tracking-normal text-ink-3">No record yet</span>}
      {unit && value !== null && value !== undefined ? <span className={cn("font-normal tracking-normal text-ink-3", size === "lg" ? "text-base" : "text-[0.8125rem]")}>{unit}</span> : null}
    </span>
  );

  return (
    <div className={cn("grid content-start gap-1", className)}>
      <span className="text-[0.8125rem] text-ink-2">{label}</span>
      {explain ? (
        <button
          type="button"
          popoverTarget={popId}
          style={anchor}
          className="w-fit cursor-pointer rounded-[4px] text-left decoration-line-strong decoration-dotted underline-offset-[6px] hover:underline"
          aria-label={`${label}: explain`}
        >
          {figure}
        </button>
      ) : (
        figure
      )}
      {comparison && Arrow ? (
        <span className="flex flex-wrap items-center gap-2 text-xs">
          {/* The movement as a small white pill, the reference stated beside it. */}
          <span
            className={cn(
              "inline-flex h-6 items-center gap-1 rounded-full border border-line bg-surface px-2 font-medium shadow-[0_1px_2px_oklch(0_0_0/0.04)]",
              toneClass[comparison.tone ?? "neutral"],
            )}
          >
            <Arrow className="size-3.5" aria-hidden />
            <span className="num text-ink">{comparison.delta}</span>
          </span>
          <span className="text-ink-3">{comparison.against}</span>
          <span className="sr-only">{comparison.direction === "down" ? "(decrease)" : comparison.direction === "up" ? "(increase)" : ""}</span>
        </span>
      ) : null}
      {context ? <span className="text-xs text-ink-3">{context}</span> : null}

      {explain ? (
        <div
          id={popId}
          popover="auto"
          className="metric-pop w-[min(22rem,calc(100vw-2rem))] rounded-[10px] border border-line bg-surface p-4 text-ink shadow-pop"
          style={{ positionAnchor: `--${popId}` } as CSSProperties}
        >
          <p className="mb-2 text-xs font-medium tracking-[0.04em] text-ink-3 uppercase">{label}</p>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-[0.8125rem]">
            {explain.rows.map((r) => (
              <div key={r.label} className="contents">
                <dt className="text-ink-2">{r.label}</dt>
                <dd className={cn("num text-right", r.tone ? toneClass[r.tone] : "text-ink")}>{r.value}</dd>
              </div>
            ))}
          </dl>
          {explain.drivers?.length ? (
            <>
              <p className="mt-4 mb-1.5 text-xs font-medium tracking-[0.04em] text-ink-3 uppercase">Drivers</p>
              <ul className="grid gap-1 text-[0.8125rem]">
                {explain.drivers.map((d) => (
                  <li key={d.label} className="flex items-center justify-between gap-3">
                    {d.href ? (
                      <Link href={d.href} className="text-brand hover:underline">
                        {d.label}
                      </Link>
                    ) : (
                      <span className="text-ink-2">{d.label}</span>
                    )}
                    {d.value ? <span className="num text-ink">{d.value}</span> : null}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {explain.note ? <p className="mt-3 text-xs text-ink-3">{explain.note}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Metrics side by side, divided by hairlines rather than boxed. The first is
 * usually the screen's signal; the rest support it.
 */
export function MetricGroup({ children, className }: { children: ReactNode; className?: string }) {
  // Laid out by the width it actually has, not the window's (D140): on a small
  // laptop a strip in a narrow column wraps two by two instead of squeezing
  // four figures until their labels spill. Pages pass their own columns as
  // `@3xl:` classes for the same reason.
  return (
    <div className="@container">
      <div
        className={cn(
          "grid grid-cols-2 gap-x-6 gap-y-6 @3xl:flex @3xl:flex-wrap @3xl:gap-0 @3xl:[&>*]:min-w-[10rem] @3xl:[&>*]:border-l @3xl:[&>*]:border-line @3xl:[&>*]:px-6 @3xl:[&>*:first-child]:border-l-0 @3xl:[&>*:first-child]:pl-0",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
