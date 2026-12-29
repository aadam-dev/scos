"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AtSign, Check, MessageSquare, RotateCcw } from "lucide-react";
import { addAwarenessComment, resolveAwarenessComment } from "@/actions/awareness-builder";
import { WButton } from "@/components/workspace";
import { attempt } from "@/lib/attempt";
import { cn } from "@/lib/utils";

export interface ThreadComment {
  id: string;
  authorName: string;
  fromOfficer: boolean;
  body: string;
  createdAt: string;
  resolved: boolean;
  mine: boolean;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * Comments on one section of the report. Mentioning someone notifies them.
 * Open comments block submission, so every question gets an answer before the
 * report leaves the committee.
 */
export function CommentThread({
  reportId,
  sectionKey,
  comments,
  people,
  canComment,
}: {
  reportId: string;
  sectionKey: string;
  comments: ThreadComment[];
  people: { id: string; name: string }[];
  canComment: boolean;
}) {
  const router = useRouter();
  const open = comments.filter((c) => !c.resolved);
  const [expanded, setExpanded] = useState(open.length > 0);
  const [showResolved, setShowResolved] = useState(false);
  const [mentions, setMentions] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  const visible = showResolved ? comments : open;

  function post(form: HTMLFormElement) {
    const fd = new FormData(form);
    fd.set("reportId", reportId);
    fd.set("sectionKey", sectionKey);
    mentions.forEach((m) => fd.append("mentions", m));
    start(async () => {
      const result = await attempt(() => addAwarenessComment(fd));
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setError(null);
      setMentions([]);
      setPicking(false);
      form.reset();
      router.refresh();
    });
  }

  function toggle(id: string, reopen: boolean) {
    const fd = new FormData();
    fd.set("id", id);
    if (reopen) fd.set("reopen", "true");
    start(async () => {
      const result = await attempt(() => resolveAwarenessComment(fd));
      if (!result.ok) setError(result.message);
      router.refresh();
    });
  }

  if (!expanded) {
    return (
      <button type="button" onClick={() => setExpanded(true)} className="inline-flex w-fit items-center gap-1.5 text-[0.8125rem] text-ink-3 hover:text-ink">
        <MessageSquare className="size-3.5" aria-hidden />
        {comments.length ? `${comments.length} comment${comments.length === 1 ? "" : "s"}` : "Comment"}
      </button>
    );
  }

  return (
    <div className="grid gap-2 rounded-card bg-surface-2/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-ink">
          <MessageSquare className="size-3.5" aria-hidden /> Comments
          {open.length ? <span className="rounded-full bg-warn-soft px-1.5 text-[0.75rem] text-ink">{open.length} open</span> : null}
        </p>
        <div className="flex gap-3 text-[0.75rem] text-ink-3">
          {comments.length > open.length ? (
            <button type="button" onClick={() => setShowResolved((v) => !v)} className="hover:text-ink">
              {showResolved ? "Hide resolved" : `Show resolved (${comments.length - open.length})`}
            </button>
          ) : null}
          <button type="button" onClick={() => setExpanded(false)} className="hover:text-ink">
            Close
          </button>
        </div>
      </div>

      {visible.length ? (
        <ul className="grid gap-2">
          {visible.map((c) => (
            <li key={c.id} className={cn("grid gap-1 rounded-[8px] bg-surface px-3 py-2", c.resolved && "opacity-60")}>
              <div className="flex flex-wrap items-center gap-x-2 text-[0.75rem] text-ink-3">
                <span className="font-medium text-ink">{c.authorName}</span>
                {c.fromOfficer ? <span className="rounded-full bg-brand-soft px-1.5 text-ink">IOU SC Officer</span> : null}
                <span>{when(c.createdAt)}</span>
              </div>
              <p className="text-[0.875rem] whitespace-pre-wrap text-ink-2">{c.body}</p>
              {canComment ? (
                <button type="button" disabled={busy} onClick={() => toggle(c.id, c.resolved)} className="inline-flex w-fit items-center gap-1 text-[0.75rem] text-ink-3 hover:text-ink">
                  {c.resolved ? <RotateCcw className="size-3" aria-hidden /> : <Check className="size-3" aria-hidden />}
                  {c.resolved ? "Reopen" : "Resolve"}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[0.8125rem] text-ink-3">No open comments.</p>
      )}

      {canComment ? (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            post(e.currentTarget);
          }}
        >
          <label className="sr-only" htmlFor={`c-${sectionKey}`}>
            Add a comment
          </label>
          <textarea id={`c-${sectionKey}`} name="body" required maxLength={4000} rows={2} placeholder="Ask a question or suggest a change" className="w-full rounded-control border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand" />
          {mentions.length ? (
            <p className="text-[0.75rem] text-ink-3">
              Notifies {mentions.map((m) => people.find((p) => p.id === m)?.name ?? "someone").join(", ")}
            </p>
          ) : null}
          {picking ? (
            <ul className="grid max-h-36 gap-0.5 overflow-y-auto rounded-[8px] border border-line bg-surface p-1">
              {people.map((p) => {
                const on = mentions.includes(p.id);
                return (
                  <li key={p.id}>
                    <label className="flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-[0.8125rem] hover:bg-surface-2">
                      <input type="checkbox" checked={on} onChange={() => setMentions((x) => (on ? x.filter((y) => y !== p.id) : [...x, p.id]))} className="size-3.5 accent-[var(--brand)]" />
                      {p.name}
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <div className="flex items-center gap-2">
            <WButton size="sm" type="submit" disabled={busy}>
              Comment
            </WButton>
            {people.length ? (
              <button type="button" onClick={() => setPicking((v) => !v)} aria-expanded={picking} className="inline-flex items-center gap-1 text-[0.8125rem] text-ink-3 hover:text-ink">
                <AtSign className="size-3.5" aria-hidden /> Mention
              </button>
            ) : null}
            {error ? <span className="text-[0.8125rem] text-neg">{error}</span> : null}
          </div>
        </form>
      ) : null}
    </div>
  );
}
