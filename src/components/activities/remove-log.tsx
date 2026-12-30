"use client";

import { Trash2 } from "lucide-react";
import { useActionState } from "react";
import { removeLog } from "@/actions/activities";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { WButton, buttonClass } from "@/components/workspace/button";
import { attempt } from "@/lib/attempt";
import type { ActionResult } from "@/lib/types";

/** Takes back a log that has not gone to IOU. It can't be undone, so it asks once. */
export function RemoveLog({ id, title, added = false }: { id: string; title: string; added?: boolean }) {
  const [state, submit, pending] = useActionState<ActionResult | null, FormData>(async (_, form) => attempt(() => removeLog(form)), null);
  return (
    <Dialog>
      <DialogTrigger aria-label={`Remove ${title}`} title="Remove" className="press grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-neg focus-visible:outline-2 focus-visible:outline-[var(--focus)]">
        <Trash2 className="size-4" aria-hidden />
      </DialogTrigger>
      <DialogContent className="gap-4 rounded-[20px] bg-surface p-5 text-ink sm:max-w-sm" showCloseButton={false}>
        <DialogTitle className="text-[1.0625rem] leading-snug font-medium">Remove this log?</DialogTitle>
        <DialogDescription className="text-sm text-ink-2">“{title}” and its hours leave your logbook. {added ? "Do this if you weren't there. It won't be added again." : "You would have to write it again, and it leaves the logbook of anyone you added."}</DialogDescription>
        {state && !state.ok ? <p role="alert" className="text-[0.8125rem] text-neg">{state.message}</p> : null}
        <form action={submit} className="flex justify-end gap-2">
          <input type="hidden" name="activityId" value={id} />
          <DialogClose className={buttonClass("secondary")}>Keep it</DialogClose>
          <WButton type="submit" variant="danger" disabled={pending}>{pending ? "Removing..." : "Remove"}</WButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}
