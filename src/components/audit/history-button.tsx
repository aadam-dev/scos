"use client";

import { useCallback, useState } from "react";
import { History } from "lucide-react";
import { AuditList } from "@/components/audit/audit-list";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { WButton } from "@/components/workspace/button";
import type { AuditLine } from "@/lib/audit-text";
import { cn } from "@/lib/utils";

type State = { at: "loading" } | { at: "failed" } | { at: "ready"; lines: AuditLine[] };

/** Opens one record's history beside the list it sits in. Read each time it opens, so it is never stale. */
export function HistoryButton({ id, title, className }: { id: string; title: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>({ at: "loading" });
  const load = useCallback(async () => {
    setState({ at: "loading" });
    try {
      const res = await fetch(`/api/history/${id}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      setState({ at: "ready", lines: ((await res.json()) as { lines: AuditLine[] }).lines });
    } catch {
      setState({ at: "failed" });
    }
  }, [id]);

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
      }}
    >
      <SheetTrigger
        aria-label={`History of ${title}`}
        title="History"
        className={cn("grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-ink-3 transition-colors duration-150 hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-[var(--focus)]", className)}
      >
        <History className="size-4" aria-hidden />
      </SheetTrigger>
      <SheetContent className="gap-0 bg-surface text-ink data-[side=right]:w-[calc(100%-2rem)] data-[side=right]:sm:max-w-md">
        <SheetHeader className="border-b border-line p-5 pr-12">
          <SheetTitle className="text-[1.0625rem] font-medium break-words">{title}</SheetTitle>
          <SheetDescription className="text-[0.8125rem] text-ink-3">Everything recorded about this, newest first. It can&apos;t be edited.</SheetDescription>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto overscroll-contain p-5" aria-busy={state.at === "loading"}>
          {state.at === "loading" ? (
            <div className="grid gap-4" role="status">
              <span className="sr-only">Loading the history</span>
              {[0, 1, 2].map((n) => (
                <div key={n} className="grid gap-1.5">
                  <div className="h-4 w-3/4 animate-pulse rounded bg-surface-2" />
                  <div className="h-3 w-1/3 animate-pulse rounded bg-surface-2" />
                </div>
              ))}
            </div>
          ) : state.at === "failed" ? (
            <div role="alert" className="grid justify-items-start gap-3 text-[0.875rem] text-ink-2">
              <p>The history could not be loaded. Check your connection.</p>
              <WButton type="button" size="sm" variant="secondary" onClick={() => void load()}>
                Try again
              </WButton>
            </div>
          ) : state.lines.length ? (
            <AuditList lines={state.lines} recordTitle={title} />
          ) : (
            <p className="text-[0.875rem] text-ink-3">Nothing recorded yet. Changes made from now on will show here.</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
