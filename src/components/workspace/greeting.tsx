import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The top of a home: a large greeting, one sentence on how many things need the
 * person, two or three headline figures inline, and the one primary action.
 */
export interface HeadlineFigure {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "pos" | "neg" | "warn" | "muted";
}

const subTone = { pos: "text-pos", neg: "text-neg", warn: "text-warn", muted: "text-ink-3" } as const;

export function Greeting({
  title,
  summary,
  meta,
  figures = [],
  actions,
  className,
}: {
  title: ReactNode;
  summary?: ReactNode;
  meta?: ReactNode;
  figures?: HeadlineFigure[];
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div data-tour="page-header" className={cn("enter-head flex flex-wrap items-end justify-between gap-x-10 gap-y-5 px-4 pt-7 pb-2 sm:px-8", className)}>
      <div className="grid min-w-0 gap-1.5">
        {meta ? <div className="text-xs text-ink-3">{meta}</div> : null}
        <h1 className="text-[1.875rem] leading-[1.1] font-normal tracking-[-0.035em] text-ink sm:text-[2.375rem]">{title}</h1>
        {summary ? <p className="max-w-[64ch] text-ink-2">{summary}</p> : null}
      </div>
      {figures.length || actions ? (
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          {figures.length ? (
            <dl className="flex flex-wrap gap-x-8 gap-y-3">
              {figures.map((f) => (
                <div key={f.label} className="grid gap-0.5">
                  <dt className="text-xs text-ink-3">{f.label}</dt>
                  <dd className="num text-[1.625rem] leading-none font-normal tracking-[-0.03em] text-ink">{f.value}</dd>
                  {f.sub ? <dd className={cn("text-xs", subTone[f.tone ?? "muted"])}>{f.sub}</dd> : null}
                </div>
              ))}
            </dl>
          ) : null}
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

/** Good morning / afternoon / evening, in the person's time zone (Ghana by default). */
export function greetingPart(timeZone = "Africa/Accra", now = new Date()): "morning" | "afternoon" | "evening" {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone }).format(now));
  return hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
}

export function greetingFor(name: string | null | undefined, timeZone = "Africa/Accra", now = new Date()) {
  const part = greetingPart(timeZone, now);
  const first = (name ?? "").trim().split(/\s+/)[0];
  return first ? `Good ${part}, ${first}` : `Good ${part}`;
}
