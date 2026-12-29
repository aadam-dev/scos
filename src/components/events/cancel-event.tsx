"use client";

import { publishEvent } from "@/actions/events";
import { ActionForm } from "@/components/ui/action-form";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { WButton, buttonClass } from "@/components/workspace/button";
import { plural } from "@/lib/dates";

/** Cancelling tells people straight away, so it asks first. */
export function CancelEvent({ id, title, coming }: { id: string; title: string; coming: number }) {
  return (
    <Dialog>
      <DialogTrigger aria-label={`Cancel ${title}`} className={buttonClass("quiet", "sm")}>Cancel event</DialogTrigger>
      <DialogContent className="gap-4 rounded-[20px] bg-surface p-5 text-ink sm:max-w-sm" showCloseButton={false}>
        <DialogTitle className="text-[1.0625rem] leading-snug font-medium">Cancel “{title}”?</DialogTitle>
        <DialogDescription className="text-sm text-ink-2">{coming ? `${plural(coming, "person", "people")} said they are coming. ` : ""}People are told at once.</DialogDescription>
        <ActionForm action={publishEvent} className="flex flex-wrap justify-end gap-2">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="intent" value="cancel" />
          <DialogClose type="button" className={buttonClass("secondary")}>Keep it</DialogClose>
          <WButton type="submit" variant="danger">Cancel event</WButton>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
