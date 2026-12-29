"use client";

import { reviewMembershipRequest } from "@/actions/membership";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { SafeForm } from "@/components/ui/safe-form";
import { Textarea } from "@/components/ui/textarea";
import { buttonClass } from "@/components/workspace/button";

/** Turning someone away takes a reason, because they read it. */
export function DeclineRequest({ id, name }: { id: string; name: string }) {
  return (
    <Dialog>
      <DialogTrigger aria-label={`Decline ${name}`} className={buttonClass("secondary", "sm")}>Decline</DialogTrigger>
      <DialogContent className="gap-4 rounded-[20px] bg-surface p-5 text-ink sm:max-w-md" showCloseButton={false}>
        <DialogTitle className="text-[1.0625rem] leading-snug font-medium">Decline {name}?</DialogTitle>
        <DialogDescription className="text-sm text-ink-2">They read your reason, and can ask again or choose another committee.</DialogDescription>
        <SafeForm action={reviewMembershipRequest} className="grid gap-4">
          <input type="hidden" name="requestId" value={id} />
          <input type="hidden" name="decision" value="rejected" />
          <Field id={`note-${id}`} label="Why?"><Textarea id={`note-${id}`} name="note" required minLength={3} maxLength={500} rows={3} /></Field>
          <div className="flex justify-end gap-2">
            <DialogClose type="button" className={buttonClass("quiet")}>Cancel</DialogClose>
            <FormSubmitButton variant="destructive" pendingLabel="Saving...">Decline</FormSubmitButton>
          </div>
        </SafeForm>
      </DialogContent>
    </Dialog>
  );
}
