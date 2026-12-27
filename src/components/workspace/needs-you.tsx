import Link from "next/link";
import { CalendarDays, ChevronRight, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * "Needs you" : the things waiting on a person, most important first.
 * Each row is the reference's anatomy: a tinted icon tile, what it is, one line
 * of why, a status pill and a date, and the whole row opens it. The order is
 * the caller's (lib/attention.ts sorts by impact, then due date).
 */
export type NeedTone = "neg" | "warn" | "brand" | "pos" | "neutral";

export interface NeedItem {
  id: string;
  title: ReactNode;
  reason?: ReactNode;
  icon?: ReactNode;
  tone?: NeedTone;
  /** A short status: "Overdue", "Returned", "3 waiting". */
  pill?: string;
  /** A date already formatted for reading, and whether it has passed. */
  due?: { label: string; overdue?: boolean };
  href: string;
  /** The verb on the row's button on wide screens: "Review", "Approve", "Check in". */
  action?: string;
}

const tile: Record<NeedTone, string> = {
  neg: "bg-neg-soft text-neg",
  warn: "bg-warn-soft text-[color-mix(in_oklch,var(--warn)_58%,var(--ink))]",
  brand: "bg-brand-soft text-brand-strong",
  pos: "bg-pos-soft text-pos",
  neutral: "bg-surface-2 text-ink-2",
};

export function NeedsYouList({
  items,
  label,
  empty = "Nothing needs you right now.",
  max,
  moreHref,
  moreLabel,
  className,
}: {
  items: NeedItem[];
  label: string;
  empty?: ReactNode;
  max?: number;
  moreHref?: string;
  moreLabel?: string;
  className?: string;
}) {
  const shown = max ? items.slice(0, max) : items;
  if (!items.length) {
    return (
      <div className={cn("flex items-center gap-3 rounded-card px-1 py-6 text-[0.8125rem] text-ink-3", className)}>
        <span className="grid size-9 place-items-center rounded-[12px] bg-pos-soft text-pos" aria-hidden>
          <Sparkles className="size-4" />
        </span>
        {empty}
      </div>
    );
  }
  return (
    <div className={cn("grid gap-1", className)}>
      <ul role="list" aria-label={label} className="data-row-body soft-rows grid">
        {shown.map((it) => (
          <li key={it.id} className="group relative flex items-start gap-3.5 rounded-[12px] px-2 py-3 transition-colors duration-150 hover:bg-surface-2 focus-within:bg-surface-2">
            <span className={cn("mt-0.5 grid size-9 shrink-0 place-items-center rounded-[12px] [&_svg]:size-4", tile[it.tone ?? "neutral"])} aria-hidden>
              {it.icon}
            </span>
            <div className="grid min-w-0 flex-1 gap-1">
              <Link href={it.href} className="truncate text-sm font-medium text-ink outline-none after:absolute after:inset-0 after:rounded-[12px] focus-visible:after:outline-2 focus-visible:after:outline-[var(--focus)]">
                {it.title}
              </Link>
              {it.reason ? <p className="line-clamp-2 text-[0.8125rem] text-ink-3">{it.reason}</p> : null}
              {it.pill || it.due ? (
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {it.pill ? <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium", tile[it.tone ?? "neutral"])}>{it.pill}</span> : null}
                  {it.due ? (
                    <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full border border-line px-2.5 text-xs", it.due.overdue ? "text-neg" : "text-ink-2")}>
                      <CalendarDays className="size-3.5" aria-hidden />
                      {it.due.label}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
            {it.action ? (
              <span className="relative z-0 mt-1 hidden h-8 shrink-0 items-center rounded-full border border-line bg-surface px-3 text-[0.8125rem] font-medium text-ink transition-colors group-hover:border-line-strong sm:inline-flex" aria-hidden>
                {it.action}
              </span>
            ) : (
              <ChevronRight className="mt-2.5 size-4 shrink-0 text-ink-3" aria-hidden />
            )}
          </li>
        ))}
      </ul>
      {moreHref && (max ? items.length > max : true) ? (
        <Link href={moreHref} className="inline-flex w-fit items-center gap-1 px-2 pt-1 text-[0.8125rem] font-medium text-ink-2 hover:text-ink">
          {moreLabel ?? `All ${items.length}`} <ChevronRight className="size-3.5" aria-hidden />
        </Link>
      ) : null}
    </div>
  );
}
