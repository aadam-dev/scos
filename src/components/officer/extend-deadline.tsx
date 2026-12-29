"use client";

import { CalendarPlus } from "lucide-react";
import { extendAwarenessDeadline } from "@/actions/awareness";
import { ActionForm } from "@/components/ui/action-form";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { WButton, buttonClass } from "@/components/workspace/button";

/** More time for one committee. `earliest` is the first day that is later than what they have now. */
export function ExtendDeadline({ committeeId, cycleId, name, now, earliest }: { committeeId: string; cycleId: string; name: string; now: string | null; earliest: string }) {
  return (
    <Dialog>
      <DialogTrigger aria-label={`Give ${name} more time`} className={buttonClass("quiet", "sm")}><CalendarPlus aria-hidden /> More time</DialogTrigger>
      <DialogContent className="gap-4 rounded-[20px] bg-surface p-5 text-ink sm:max-w-sm">
        <DialogTitle className="pr-8 text-[1.0625rem] leading-snug font-medium">More time for {name}</DialogTitle>
        <DialogDescription className="text-sm text-ink-2">{now ? `Their report is due ${now}. ` : ""}The chair and secretary are told the new day.</DialogDescription>
        <ActionForm action={extendAwarenessDeadline} className="grid gap-3">
          <input type="hidden" name="committeeId" value={committeeId} />
          <input type="hidden" name="cycleId" value={cycleId} />
          <Field id={`ext-${committeeId}`} label="New last day"><Input id={`ext-${committeeId}`} name="deadline" type="date" required min={earliest} /></Field>
          <div className="flex flex-wrap justify-end gap-2"><DialogClose type="button" className={buttonClass("secondary")}>Close</DialogClose><WButton type="submit">Give more time</WButton></div>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
