"use client";

import { useState } from "react";
import { meetingDidNotHappen, meetingHappened } from "@/actions/meeting-plan";
import { ActionForm } from "@/components/ui/action-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { WButton } from "@/components/workspace";

/** The question SCOS asks once a meeting's time is over. Either answer ends the reminders. */
export function DidItHappen({ meetingId, title }: { meetingId: string; title: string }) {
  const [no, setNo] = useState(false);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <ActionForm action={meetingHappened}>
          <input type="hidden" name="meetingId" value={meetingId} />
          <WButton type="submit" size="sm" aria-label={`Yes, ${title} took place. Write the minutes`}>Yes, write the minutes</WButton>
        </ActionForm>
        <WButton type="button" size="sm" variant="secondary" aria-expanded={no} onClick={() => setNo(!no)} aria-label={`No, ${title} didn't take place`}>No, it didn&apos;t</WButton>
      </div>
      {no ? (
        <ActionForm action={meetingDidNotHappen} className="grid gap-3 rounded-control bg-surface-2 p-3 sm:grid-cols-2">
          <input type="hidden" name="meetingId" value={meetingId} />
          <div className="sm:col-span-2">
            <Label htmlFor={`why-${meetingId}`}>Why not?</Label>
            <Textarea id={`why-${meetingId}`} name="reason" rows={2} required minLength={3} maxLength={300} placeholder="Most members had exams that week" />
            <p className="mt-1 text-[0.8125rem] text-ink-3">The reason stays on the record. SC Officers can read it.</p>
          </div>
          <div>
            <Label htmlFor={`new-${meetingId}`}>New date (optional)</Label>
            <Input id={`new-${meetingId}`} name="newStart" type="datetime-local" />
          </div>
          <div className="self-end">
            <WButton type="submit" size="sm">Save the reason</WButton>
          </div>
        </ActionForm>
      ) : null}
    </div>
  );
}
