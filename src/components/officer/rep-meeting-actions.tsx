"use client";

import { changeRepMeeting, moveRepMeeting, planRepMeeting } from "@/actions/requests";
import { ActionForm } from "@/components/ui/action-form";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { WButton, buttonClass } from "@/components/workspace/button";

export interface RepMeeting { id: string; title: string; starts_at: string; link: string | null; agenda: string | null }

/** Planning a meeting and changing one ask the same things. Times are in GMT, as for every All Rep meeting. */
export function RepMeetingForm({ meeting, today }: { meeting?: RepMeeting; today: string }) {
  const id = (n: string) => (meeting ? `${n}-${meeting.id}` : n);
  const at = meeting ? new Date(meeting.starts_at).toISOString() : null;
  return (
    <ActionForm action={meeting ? changeRepMeeting : planRepMeeting} className="grid gap-4">
      {meeting ? <><input type="hidden" name="meetingId" value={meeting.id} /><input type="hidden" name="was" value={meeting.starts_at} /></> : null}
      <Field id={id("title")} label="Name"><Input id={id("title")} name="title" required minLength={3} maxLength={160} defaultValue={meeting?.title ?? "All Rep meeting"} /></Field>
      <div className="grid gap-4 sm:max-lg:grid-cols-2">
        <Field id={id("date")} label="Day"><Input id={id("date")} name="date" type="date" required min={today} defaultValue={at?.slice(0, 10)} /></Field>
        <Field id={id("time")} label="Time (GMT)"><Input id={id("time")} name="time" type="time" required defaultValue={at?.slice(11, 16)} /></Field>
      </div>
      <Field id={id("link")} label="Link to join"><Input id={id("link")} name="link" type="url" placeholder="https://" defaultValue={meeting?.link ?? ""} /></Field>
      <Field id={id("agenda")} label="What it covers"><Textarea id={id("agenda")} name="agenda" rows={4} maxLength={4000} defaultValue={meeting?.agenda ?? ""} /></Field>
      <WButton type="submit" className="justify-self-start">{meeting ? "Save the changes" : "Plan the meeting"}</WButton>
    </ActionForm>
  );
}

const panel = "max-h-[85dvh] gap-4 overflow-y-auto rounded-[20px] bg-surface p-5 text-ink sm:max-w-md";

export function ChangeRepMeeting({ meeting, today }: { meeting: RepMeeting; today: string }) {
  return (
    <Dialog>
      <DialogTrigger aria-label={`Change ${meeting.title}`} className={buttonClass("secondary", "sm")}>Change</DialogTrigger>
      <DialogContent className={panel}>
        <DialogTitle className="pr-8 text-[1.0625rem] leading-snug font-medium">Change this meeting</DialogTitle>
        <DialogDescription className="text-sm text-ink-2">Every member is told if the day or time moves.</DialogDescription>
        <RepMeetingForm meeting={meeting} today={today} />
      </DialogContent>
    </Dialog>
  );
}

export function RemoveRepMeeting({ meeting }: { meeting: RepMeeting }) {
  return (
    <Dialog>
      <DialogTrigger aria-label={`Remove ${meeting.title}`} className={buttonClass("quiet", "sm")}>Remove</DialogTrigger>
      <DialogContent className={panel} showCloseButton={false}>
        <DialogTitle className="text-[1.0625rem] leading-snug font-medium">Remove “{meeting.title}”?</DialogTitle>
        <DialogDescription className="text-sm text-ink-2">Every member is told that it won&apos;t take place.</DialogDescription>
        <ActionForm action={moveRepMeeting} className="flex flex-wrap justify-end gap-2">
          <input type="hidden" name="meetingId" value={meeting.id} />
          <input type="hidden" name="to" value="cancel" />
          <DialogClose type="button" className={buttonClass("secondary")}>Keep it</DialogClose>
          <WButton type="submit" variant="danger">Remove the meeting</WButton>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
