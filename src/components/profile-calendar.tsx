"use client";

import { CalendarPlus, Check, Copy } from "lucide-react";
import { useState } from "react";
import { setCalendarLink } from "@/actions/semester";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { WButton, buttonClass } from "@/components/workspace/button";

/** Meetings and events in the calendar someone already uses. */
export function ProfileCalendar({ url }: { url: string | null }) {
  const [copied, setCopied] = useState(false);
  if (!url) {
    return (
      <form action={setCalendarLink} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="on" value="yes" />
        <p className="min-w-[min(14rem,100%)] flex-1 text-sm text-ink-2">Your meetings, and the events you said yes to, in Google Calendar, Apple Calendar or Outlook. Changes follow by themselves.</p>
        <FormSubmitButton pendingLabel="Setting up...">Set it up</FormSubmitButton>
      </form>
    );
  }
  const webcal = url.replace(/^https?:/, "webcal:");
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">
        <a href={webcal} className={buttonClass("primary")}><CalendarPlus className="size-4" aria-hidden /> Add to this device</a>
        <a href={`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`} target="_blank" rel="noreferrer" className={buttonClass("secondary")}>Google Calendar</a>
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="calendar-url" className="text-[0.8125rem] text-ink-2">Or paste this address into any calendar app</label>
        <div className="flex gap-2">
          <Input id="calendar-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
          <WButton
            type="button"
            variant="secondary"
            onClick={() => navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => undefined)}
          >
            {copied ? <Check className="size-4 text-pos" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
          </WButton>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.8125rem] text-ink-3">
        <p className="min-w-[min(14rem,100%)] flex-1">Anyone with this address can see your meetings, so keep it to yourself.</p>
        <form action={setCalendarLink}><input type="hidden" name="on" value="yes" /><FormSubmitButton size="sm" variant="ghost" pendingLabel="Replacing...">Replace the address</FormSubmitButton></form>
        <form action={setCalendarLink}><input type="hidden" name="on" value="no" /><FormSubmitButton size="sm" variant="ghost" pendingLabel="Turning off...">Turn off</FormSubmitButton></form>
      </div>
    </div>
  );
}
