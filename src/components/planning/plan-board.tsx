import Link from "@/components/workspace/link";
import { CalendarDays, FileText, MapPin } from "lucide-react";
import type { ReactNode } from "react";
import { daysTo, shortDate, whenText } from "@/lib/dates";
import { PLAN_COLUMNS } from "@/lib/plan-status";
import { cn } from "@/lib/utils";

export interface PlanItem {
  id: string;
  title: string;
  category: string;
  description: string;
  status: string;
  target_date: string | null;
  location: string | null;
  source_meeting_id: string | null;
  owner_id: string | null;
  owner: { full_name: string } | { full_name: string }[] | null;
}

/** Plans in four columns, left to right as they move along. `actions` adds a control to each card. */
export function PlanBoard({ items, actions }: { items: PlanItem[]; actions?: (item: PlanItem) => ReactNode }) {
  return (
    <div className="mt-4 grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
      {PLAN_COLUMNS.map((col) => {
        const list = items.filter((i) => (col.statuses as readonly string[]).includes(i.status));
        return (
          <section key={col.title} aria-label={col.title} className="enter grid content-start gap-1.5 rounded-panel bg-panel p-1.5">
            <h2 className="flex items-baseline justify-between px-3 pt-2.5 pb-1 text-sm font-medium">
              {col.title}
              <span className="num font-normal text-ink-3">{list.length}</span>
            </h2>
            {list.length ? (
              list.map((item) => {
                const owner = Array.isArray(item.owner) ? item.owner[0] : item.owner;
                const late = item.target_date !== null && item.status !== "completed" && daysTo(item.target_date) < 0;
                return (
                  <article key={item.id} className="grid gap-2.5 rounded-card bg-surface p-4 shadow-card">
                    <div className="grid gap-1">
                      <p className="text-xs text-ink-3">{item.category}</p>
                      <h3 className="text-[0.9375rem] leading-snug font-medium">{item.title}</h3>
                      <p className="line-clamp-3 text-[0.8125rem] text-ink-2">{item.description}</p>
                    </div>
                    <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-xs text-ink-3 [&_svg]:size-3.5">
                      {item.target_date ? (
                        <span className={cn("inline-flex items-center gap-1", late && "font-medium text-neg")}>
                          <CalendarDays aria-hidden /> {late ? `Due ${whenText(item.target_date)}` : shortDate(item.target_date)}
                        </span>
                      ) : null}
                      {item.location ? (
                        <span className="inline-flex items-center gap-1">
                          <MapPin aria-hidden /> {item.location}
                        </span>
                      ) : null}
                      {item.source_meeting_id ? (
                        <Link href={`/meetings/${item.source_meeting_id}`} className="inline-flex items-center gap-1 text-brand hover:underline">
                          <FileText aria-hidden /> From a meeting
                        </Link>
                      ) : null}
                    </div>
                    {owner ? <p className="text-xs text-ink-2">{owner.full_name}</p> : null}
                    {actions?.(item)}
                  </article>
                );
              })
            ) : (
              <p className="px-3 pb-3 text-[0.8125rem] text-ink-3">Nothing here.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}
