"use client";

import { Undo2 } from "lucide-react";
import { removeFinanceEntry } from "@/actions/finance";
import { ActionForm } from "@/components/ui/action-form";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { WButton, buttonClass } from "@/components/workspace/button";

/** A wrong entry comes out with a reason, and is added again correctly. Nothing is quietly rewritten. */
export function RemoveEntry({ id, title, amount }: { id: string; title: string; amount: string }) {
  return (
    <Dialog>
      <DialogTrigger aria-label={`Take out ${title}`} title="Take out" className="press grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-[var(--focus)]">
        <Undo2 className="size-4" aria-hidden />
      </DialogTrigger>
      <DialogContent className="gap-4 rounded-[20px] bg-surface p-5 text-ink sm:max-w-sm" showCloseButton={false}>
        <DialogTitle className="text-[1.0625rem] leading-snug font-medium break-words">Take out “{title}”?</DialogTitle>
        <DialogDescription className="text-sm text-ink-2">{amount} and its receipt leave the ledger. The history keeps what it said. If it was a mistake, add it again with the right details.</DialogDescription>
        <ActionForm action={removeFinanceEntry} className="grid gap-3">
          <input type="hidden" name="entryId" value={id} />
          <Field id={`reason-${id}`} label="What was wrong with it?"><Input id={`reason-${id}`} name="reason" required maxLength={500} placeholder="Wrong amount" autoComplete="off" /></Field>
          <div className="flex flex-wrap justify-end gap-2">
            <DialogClose type="button" className={buttonClass("secondary")}>Keep it</DialogClose>
            <WButton type="submit" variant="danger">Take it out</WButton>
          </div>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
