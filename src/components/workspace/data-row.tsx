import Link from "@/components/workspace/link";
import type { CSSProperties, ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * One row anatomy for every list in the workspace: logs, members, meetings,
 * events, finance entries, documents.
 *
 *   [lead]  Title                     metric   metric   [status]  ›
 *           meta · meta · meta        sub      sub
 *
 * Rows sit on a CSS subgrid of the list, so every metric column lines up down
 * the page without fixed widths, and a column hidden at a breakpoint collapses
 * instead of leaving a hole. On a phone the row wraps: title first, then the
 * figures that matter most.
 *
 * Each row in a list must pass the same number of `metrics` as the list has
 * columns; pass `null` for a cell that has no value.
 */

export type Tone = "pos" | "neg" | "warn" | "muted";
const toneClass: Record<Tone, string> = {
  pos: "text-pos",
  neg: "text-neg",
  warn: "text-warn",
  muted: "text-ink-3",
};

type Breakpoint = "md" | "lg" | "xl";
/**
 * Collapsed rather than `display: none`: a removed cell would shift every later
 * cell into the wrong subgrid track. A zero-size invisible cell keeps its track,
 * and an `auto` track with nothing in it is zero wide.
 */
const showFrom: Record<Breakpoint, string> = {
  md: "max-md:invisible max-md:h-0 max-md:w-0 max-md:overflow-hidden max-md:!p-0",
  lg: "max-lg:invisible max-lg:h-0 max-lg:w-0 max-lg:overflow-hidden max-lg:!p-0",
  xl: "max-xl:invisible max-xl:h-0 max-xl:w-0 max-xl:overflow-hidden max-xl:!p-0",
};

export interface MetricColumn {
  label: string;
  /** Hidden below this breakpoint, for secondary figures. */
  hideBelow?: Breakpoint;
}

export interface RowMetric {
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
}

export function DataList({
  metrics = [],
  label,
  showHeader = true,
  children,
  className,
}: {
  metrics?: MetricColumn[];
  /** Accessible name for the list. */
  label: string;
  showHeader?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const style = {
    "--cols": `auto minmax(0,1fr) ${metrics.map(() => "auto").join(" ")} auto 1.25rem`,
  } as CSSProperties;
  return (
    <div className={cn("data-list", className)} style={style} data-cols={metrics.map((m) => m.hideBelow ?? "").join(",")}>
      {showHeader && metrics.length ? (
        <div aria-hidden className="data-row-grid hidden border-b border-line pb-2 text-xs text-ink-3 sm:grid">
          <span />
          <span className="pl-3">Name</span>
          {metrics.map((m) => (
            <span key={m.label} className={cn("pl-6 text-right", m.hideBelow && showFrom[m.hideBelow])}>
              {m.label}
            </span>
          ))}
          <span />
          <span />
        </div>
      ) : null}
      <ul role="list" aria-label={label} className="data-row-body soft-rows">
        {children}
      </ul>
    </div>
  );
}

export function DataRow({
  id,
  href,
  title,
  meta,
  lead,
  metrics = [],
  columns = [],
  status,
  trailing,
  selected,
}: {
  /** The record this row shows, so a notification can point at it. */
  id?: string;
  href?: string;
  title: ReactNode;
  meta?: ReactNode[];
  lead?: ReactNode;
  metrics?: (RowMetric | null)[];
  /** The list's columns, so a hidden column hides here too. */
  columns?: MetricColumn[];
  status?: ReactNode;
  /** An action that should not open the row (a menu, a quick approve). */
  trailing?: ReactNode;
  selected?: boolean;
}) {
  const metaItems = (meta ?? []).filter((m) => m !== null && m !== undefined && m !== false && m !== "");
  return (
    <li
      id={id ? `row-${id}` : undefined}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "data-row-grid group relative flex min-h-[var(--row-h)] flex-wrap items-center gap-x-4 gap-y-1.5 rounded-[12px] px-3 py-2.5 transition-colors duration-150 ease-out sm:gap-0",
        href && "hover:bg-surface-2 focus-within:bg-surface-2",
        selected && "bg-brand-tint hover:bg-brand-tint",
      )}
    >
      {/* Its own subgrid track from sm; on a phone it sits inline with the title instead. */}
      <span className={cn("hidden items-center sm:flex", lead ? "pr-3" : null)}>{lead}</span>
      <div className="grid min-w-0 flex-1 basis-full gap-0.5 sm:basis-auto sm:pl-0">
        <div className="flex min-w-0 items-center gap-2">
          {lead ? <span className="flex shrink-0 items-center sm:hidden">{lead}</span> : null}
          {href ? (
            <Link
              href={href}
              scroll={false}
              className="truncate font-medium text-ink outline-none after:absolute after:inset-0 after:rounded-[6px] focus-visible:after:outline-2 focus-visible:after:outline-[var(--focus)]"
            >
              {title}
            </Link>
          ) : (
            <span className="truncate font-medium text-ink">{title}</span>
          )}
        </div>
        {metaItems.length ? (
          <p className="truncate text-xs text-ink-3">
            {metaItems.map((m, i) => (
              <span key={i}>
                {i > 0 ? <span aria-hidden> · </span> : null}
                {m}
              </span>
            ))}
          </p>
        ) : null}
      </div>
      {metrics.map((m, i) => {
        const col = columns[i];
        return (
          <div key={i} className={cn("self-start text-left sm:self-auto sm:pl-6 sm:text-right", col?.hideBelow && showFrom[col.hideBelow])}>
            {m ? (
              <>
                {col ? <span className="text-[0.6875rem] text-ink-3 sm:sr-only">{col.label} </span> : null}
                <span className="num block text-ink">{m.value}</span>
                {m.sub ? <span className={cn("num block text-xs", toneClass[m.tone ?? "muted"])}>{m.sub}</span> : null}
              </>
            ) : (
              <span className="num text-ink-3 sm:block" >
                None
              </span>
            )}
          </div>
        );
      })}
      <div className={cn("relative z-10 flex min-w-0 flex-wrap items-center gap-2 sm:flex-nowrap", status || trailing ? "sm:pl-6" : null, trailing && "sm:justify-end")}>
        {status}
        {trailing}
      </div>
      <span className="hidden justify-end sm:flex" aria-hidden>
        {href ? <ChevronRight className="size-4 text-ink-3 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100" /> : null}
      </span>
    </li>
  );
}
