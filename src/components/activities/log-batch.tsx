"use client";

import { useActionState, useState } from "react";
import { markLogsSent } from "@/actions/activities";
import { HistoryButton } from "@/components/audit/history-button";
import { StatusChip, WButton, type StatusTone } from "@/components/workspace";
import type { ActionResult } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface BatchLog {
  id: string;
  title: string;
  who: string;
  meta: string;
  hours: string;
  stage: string;
  tone: StatusTone;
  evidence: boolean;
  /** Only logs the committee still holds can be sent. */
  open: boolean;
}

/** Choose the logs that are ready and mark them sent to IOU together. */
export function LogBatch({ logs }: { logs: BatchLog[] }) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [state, submit, pending] = useActionState<ActionResult | null, FormData>(async (_, form) => {
    const result = await markLogsSent(form);
    if (result.ok) setPicked(new Set());
    return result;
  }, null);
  const ready = logs.filter((l) => l.open && l.evidence).map((l) => l.id);
  const allReady = ready.length > 0 && ready.every((id) => picked.has(id));
  const toggle = (id: string) => setPicked((now) => (now.has(id) ? new Set([...now].filter((x) => x !== id)) : new Set([...now, id])));

  return (
    <form action={submit} className="grid gap-3">
      {ready.length ? (
        <div className="sticky top-2 z-10 flex min-h-12 flex-wrap items-center justify-between gap-3 rounded-[14px] bg-surface-2 px-3 py-2">
          <label className="flex cursor-pointer items-center gap-2.5 text-[0.8125rem] text-ink-2">
            <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={allReady} onChange={() => setPicked(allReady ? new Set() : new Set(ready))} />
            Choose all {ready.length} with evidence
          </label>
          <WButton type="submit" size="sm" disabled={!picked.size || pending}>
            {pending ? "Marking..." : picked.size ? `Mark ${picked.size} as sent to IOU` : "Mark as sent to IOU"}
          </WButton>
        </div>
      ) : null}
      {state ? (
        <p role="status" className={cn("px-3 text-[0.8125rem]", state.ok ? "text-pos" : "text-neg")}>
          {state.message}
        </p>
      ) : null}
      <ul role="list" aria-label="Committee logs" className="soft-rows grid">
        {logs.map((l) => (
          <li key={l.id} className="relative flex min-w-0 items-center gap-1">
            <label className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-[12px] px-3 py-3 transition-colors duration-150", l.open && "cursor-pointer hover:bg-surface-2 has-checked:bg-brand-tint")}>
              <input type="checkbox" name="activityId" value={l.id} disabled={!l.open} checked={picked.has(l.id)} onChange={() => toggle(l.id)} className={cn("size-4 shrink-0 accent-[var(--brand)]", !l.open && "invisible")} />
              <span className="grid min-w-0 flex-1">
                <span className="truncate text-sm font-medium">{l.title}</span>
                <span className="truncate text-xs text-ink-3">
                  {l.who}, {l.meta}
                </span>
                {l.evidence ? null : <span className="mt-1 sm:hidden"><StatusChip label="No evidence" tone="warn" /></span>}
              </span>
              {l.evidence ? null : <StatusChip label="No evidence" tone="warn" className="max-sm:!hidden" />}
              <StatusChip label={l.stage} tone={l.tone} className="max-sm:!hidden" />
              <span className="num w-12 shrink-0 text-right text-sm">{l.hours} h</span>
            </label>
            <HistoryButton id={l.id} title={l.title} />
          </li>
        ))}
      </ul>
    </form>
  );
}
