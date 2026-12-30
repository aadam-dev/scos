"use client";

import { startTransition, useActionState, useState } from "react";
import { askForEvidence, moveLogs, type Move, type MoveResult } from "@/actions/activities";
import { HistoryButton } from "@/components/audit/history-button";
import { LogDetails, type LogFile } from "@/components/activities/log-details";
import { Input } from "@/components/ui/input";
import { StatusChip, WButton, type StatusTone } from "@/components/workspace";
import { attempt } from "@/lib/attempt";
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
  about: string;
  place: string;
  files: LogFile[];
  /** Logged by the same person for the same day and kind as another. */
  twin: boolean;
  /** With IOU, and the viewer's own hours: someone else marks it as reviewed. */
  own: boolean;
  /** What the committee can do with it now. */
  next: "send" | "review" | null;
  /** The step that puts back a mark made by mistake. */
  back: Move | null;
}

const UNDO: Partial<Record<Move, Move>> = { sent: "unsent", reviewed: "unreviewed" };

/** Choose logs and move them on together: send to IOU, or note that IOU has reviewed them. */
export function LogBatch({ logs, ownNote }: { logs: BatchLog[]; ownNote: string }) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [reason, setReason] = useState("");
  const [state, run, pending] = useActionState<MoveResult | null, { move: Move | "ask"; ids: string[] }>(async (_, { move, ids }) => {
    const form = new FormData();
    for (const id of ids) form.append("activityId", id);
    form.set("reason", reason);
    if (move !== "ask") form.set("move", move);
    const result = await attempt<MoveResult>(() => (move === "ask" ? askForEvidence(form) : moveLogs(form)));
    if (result.ok) {
      setPicked(new Set());
      setReason("");
    }
    return result;
  }, null);
  const go = (move: Move | "ask", ids: string[]) => startTransition(() => run({ move, ids }));

  const chosen = logs.filter((l) => picked.has(l.id));
  const kind = chosen[0]?.next ?? (logs.some((l) => l.next === "send") ? "send" : "review");
  // Two different steps are never mixed in one go.
  const canPick = (l: BatchLog) => l.next !== null && !l.own && (!chosen.length || l.next === kind);
  const easy = logs.filter((l) => l.next === kind && !l.own && (kind === "review" || (l.evidence && !l.twin))).map((l) => l.id);
  const allEasy = easy.length > 0 && easy.every((id) => picked.has(id));
  const bare = kind === "send" ? chosen.filter((l) => !l.evidence) : [];
  const toggle = (id: string) => setPicked((now) => (now.has(id) ? new Set([...now].filter((x) => x !== id)) : new Set([...now, id])));
  const undo = state?.ok && state.move && UNDO[state.move];
  const actionable = logs.some((l) => l.next && !l.own);

  return (
    <div className="grid gap-3">
      {actionable ? (
        <div className="material sticky top-2 z-10 grid gap-3 rounded-[16px] px-3 py-2.5 max-md:top-14">
          <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
            {easy.length ? (
              <label className="flex cursor-pointer items-center gap-2.5 text-[0.8125rem] text-ink-2">
                <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={allEasy} onChange={() => setPicked(allEasy ? new Set() : new Set(easy))} />
                {kind === "send" ? `Choose all ${easy.length} with evidence` : `Choose all ${easy.length}`}
              </label>
            ) : (
              <span className="text-[0.8125rem] text-ink-2">{picked.size ? `${picked.size} chosen` : "Tick the logs you want to deal with"}</span>
            )}
            <div className="flex flex-wrap gap-2">
              {bare.length ? (
                <WButton type="button" size="sm" variant="secondary" disabled={pending} onClick={() => go("ask", bare.map((l) => l.id))}>
                  Ask for evidence
                </WButton>
              ) : null}
              <WButton type="button" size="sm" disabled={!picked.size || pending || (bare.length > 0 && reason.trim().length < 5)} onClick={() => go(kind === "review" ? "reviewed" : "sent", [...picked])}>
                {pending ? "Saving..." : `Mark ${picked.size || ""} as ${kind === "review" ? "reviewed by IOU" : "sent to IOU"}`.replace("  ", " ")}
              </WButton>
            </div>
          </div>
          {bare.length ? (
            <label className="step-in grid gap-1.5 text-[0.8125rem] text-ink-2">
              {bare.length === 1 ? "One log you chose has" : `${bare.length} logs you chose have`} no evidence. Ask for it, or say why there is none.
              <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Photos were not allowed inside the hospital" className="bg-surface" />
            </label>
          ) : null}
        </div>
      ) : null}
      {state ? (
        <p role="status" className={cn("step-in flex flex-wrap items-center gap-2 px-3 text-[0.8125rem]", state.ok ? "text-pos" : "text-neg")}>
          {state.message}
          {undo && state.ids ? (
            <button type="button" disabled={pending} onClick={() => go(undo, state.ids!)} className="press cursor-pointer rounded-full px-2 py-1 font-medium text-brand underline-offset-4 hover:underline">
              Undo
            </button>
          ) : null}
        </p>
      ) : null}
      {logs.some((l) => l.own) ? <p className="px-3 text-[0.8125rem] text-ink-2">{ownNote}</p> : null}
      <ul role="list" aria-label="Committee logs" className="soft-rows grid">
        {logs.map((l) => {
          const open = canPick(l);
          return (
            <li key={l.id} id={`row-${l.id}`} className="relative flex min-w-0 items-center gap-1">
              <label className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-[12px] px-3 py-3 transition-colors duration-150", open && "cursor-pointer hover:bg-surface-2 has-checked:bg-brand-tint")}>
                {actionable ? <input type="checkbox" value={l.id} disabled={!open} checked={picked.has(l.id)} onChange={() => toggle(l.id)} className={cn("size-4 shrink-0 accent-[var(--brand)]", (!l.next || l.own) && "invisible")} /> : null}
                <span className="grid min-w-0 flex-1">
                  <span className="truncate text-sm font-medium">{l.title}</span>
                  <span className="truncate text-xs text-ink-3">
                    {l.who}, {l.meta}
                  </span>
                  {l.evidence && !l.twin && !l.own ? null : (
                    <span className="mt-1 flex flex-wrap gap-1 sm:hidden">
                      {l.own ? <StatusChip label="Yours" tone="neutral" /> : null}
                      {l.twin ? <StatusChip label="Same day twice" tone="warn" /> : null}
                      {l.evidence ? null : <StatusChip label="No evidence" tone="warn" />}
                    </span>
                  )}
                </span>
                {l.own ? <StatusChip label="Yours" tone="neutral" className="max-sm:!hidden" /> : null}
                {l.twin ? <StatusChip label="Same day twice" tone="warn" className="max-sm:!hidden" /> : null}
                {l.evidence ? null : <StatusChip label="No evidence" tone="warn" className="max-sm:!hidden" />}
                <StatusChip label={l.stage} tone={l.tone} className="max-sm:!hidden" />
                <span className="num w-12 shrink-0 text-right text-sm">{l.hours} h</span>
              </label>
              <LogDetails title={l.title} meta={`${l.who}, ${l.meta}`} about={l.about} place={l.place} files={l.files} back={l.back === "unsent" ? "Not sent to IOU after all" : l.back === "unreviewed" ? "Not reviewed by IOU after all" : null} pending={pending} onBack={() => l.back && go(l.back, [l.id])} />
              <HistoryButton id={l.id} title={l.title} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
