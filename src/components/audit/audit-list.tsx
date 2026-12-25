import { ShieldCheck } from "lucide-react";
import { AREAS, withoutRecord, type AuditLine } from "@/lib/audit-text";
import { longDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

const time = (iso: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" }).format(new Date(iso));
const DOT = { pos: "bg-pos", neg: "bg-neg", warn: "bg-warn", brand: "bg-brand" } as const;

/**
 * Who did what, newest first, under the day it happened. `committees` adds the
 * committee and area to each line (the officer's page); without it the list is
 * one record's history, and the record's own name is left out of every line.
 */
export function AuditList({ lines, committees, recordTitle }: { lines: AuditLine[]; committees?: ReadonlyMap<string, string>; recordTitle?: string }) {
  const days = new Map<string, AuditLine[]>();
  for (const l of lines) days.set(l.at.slice(0, 10), [...(days.get(l.at.slice(0, 10)) ?? []), l]);
  return (
    <div className="grid gap-5">
      {[...days].map(([day, items]) => (
        <section key={day} aria-label={longDate(day)}>
          <h3 className="mb-1.5 text-[0.8125rem] text-ink-3">{longDate(day)}</h3>
          <ol className="grid">
            {items.map((l, i) => {
              const own = !l.record || l.record === recordTitle;
              return (
                <li key={l.id} className="relative grid grid-cols-[0.75rem_minmax(0,1fr)] gap-x-3 pb-4 last:pb-0">
                  {i < items.length - 1 ? <span aria-hidden className="absolute top-4 bottom-0 left-[0.34375rem] w-px bg-line" /> : null}
                  <span aria-hidden className={cn("mt-1.5 size-3 rounded-full ring-4 ring-surface", DOT[l.tone])} />
                  <div className="grid min-w-0 gap-1">
                    <p className="text-[0.875rem] break-words text-ink-2">
                      <span className="font-medium text-ink">{l.actor}</span>
                      {l.officer ? (
                        <span className="ml-1 inline-flex items-center gap-0.5 align-baseline text-xs text-ink-3">
                          <ShieldCheck className="size-3 translate-y-px" aria-hidden /> IOU officer
                        </span>
                      ) : null}{" "}
                      {own && recordTitle ? withoutRecord(l.did) : l.did}
                      {own ? null : <span className="font-medium text-ink"> {l.record}</span>}
                    </p>
                    {l.details.length ? (
                      <ul className="grid gap-0.5 text-[0.8125rem] text-ink-3">
                        {l.details.map((d) => (
                          <li key={d} className="break-words">
                            {d}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <p className="num text-xs text-ink-3">
                      {[time(l.at), ...(committees ? [l.committeeId ? committees.get(l.committeeId) : "Whole programme", AREAS[l.area].label] : [])].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
