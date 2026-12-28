import { shortDate } from "@/lib/dates";
import type { StructuredMinutes } from "@/lib/meeting-minutes";
import { parseResolutions, resolutionLabel } from "@/lib/meetings/resolutions";

/** Read-only minutes. Decisions carry their resolution numbers (2.1, 2.2) as filed. */
export function MinutesView({ structured, summary, nameOf }: { structured: StructuredMinutes | null | undefined; summary?: string | null; nameOf?: (id: string) => string | null }) {
  const items = structured?.agenda_items ?? [];
  const resolutions = parseResolutions(structured);
  if (!items.length && !structured?.closing_notes) {
    return summary ? <p className="whitespace-pre-wrap rounded-card bg-surface p-4 text-[0.9375rem] text-ink-2 shadow-card">{summary}</p> : null;
  }
  return (
    <div className="grid gap-3">
      {items.map((item) => {
        const decided = resolutions.filter((r) => r.agenda_order === item.order);
        return (
          <article key={item.order} className="rounded-card bg-surface p-4 shadow-card">
            <h3 className="text-[0.9375rem] font-medium text-ink">
              {item.order}. {item.topic}
            </h3>
            {item.speaker || item.time_noted ? <p className="text-[0.8125rem] text-ink-3">{[item.speaker, item.time_noted].filter(Boolean).join(" · ")}</p> : null}
            <div className="mt-2 grid gap-3 text-[0.875rem] text-ink-2">
              {item.discussion ? (
                <div>
                  <p className="font-medium text-ink">Discussion</p>
                  <p className="whitespace-pre-wrap">{item.discussion}</p>
                </div>
              ) : null}
              {decided.length ? (
                <div>
                  <p className="font-medium text-ink">Decisions</p>
                  <ol className="grid gap-1">
                    {decided.map((r) => (
                      <li key={r.seq} className="flex gap-2">
                        <span className="w-8 shrink-0 font-mono text-[0.8125rem] text-ink-3">{resolutionLabel(r)}</span>
                        <span>{r.text}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
              {item.action_items ? (
                <div>
                  <p className="font-medium text-ink">Action items</p>
                  <p className="whitespace-pre-wrap">{item.action_items}</p>
                  {item.action_owner || item.action_due ? <p className="text-[0.8125rem] text-ink-3">{[item.action_owner ? nameOf?.(item.action_owner) : null, item.action_due ? `by ${shortDate(item.action_due)}` : null].filter(Boolean).join(", ")}</p> : null}
                </div>
              ) : null}
            </div>
          </article>
        );
      })}
      {structured?.closing_notes ? (
        <article className="rounded-card bg-surface p-4 shadow-card">
          <h3 className="text-[0.9375rem] font-medium text-ink">Closing notes</h3>
          <p className="mt-1 whitespace-pre-wrap text-[0.875rem] text-ink-2">{structured.closing_notes}</p>
        </article>
      ) : null}
    </div>
  );
}
