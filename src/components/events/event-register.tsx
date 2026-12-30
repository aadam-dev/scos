"use client";

import { saveEventRegister } from "@/actions/events";
import { ServiceKindFields } from "@/components/activities/service-kind-fields";
import { PeopleTicks } from "@/components/activities/who-was-there";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { SafeForm } from "@/components/ui/safe-form";
import type { Mate } from "@/lib/outreach-data";

/** Who came, in one go. Saving it writes the hours into each person's logbook. */
export function EventRegister({ event, people, came, done }: { event: { id: string; title: string; service_kind: string | null; hours_suggest: number | null }; people: Mate[]; came: string[]; done: boolean }) {
  return (
    <SafeForm action={saveEventRegister} className="grid gap-4">
      <input type="hidden" name="eventId" value={event.id} />
      <ServiceKindFields id={`register-${event.id}`} kind={event.service_kind ?? (event.hours_suggest ? "Other on-ground event" : "")} hours={event.hours_suggest ? Number(event.hours_suggest) : null} />
      <PeopleTicks people={people} chosen={came} label={`Who came to ${event.title}`} />
      <div className="flex flex-wrap items-center gap-3">
        <FormSubmitButton pendingLabel="Saving...">{done ? "Save changes" : "Save who came"}</FormSubmitButton>
        <p className="text-[0.8125rem] text-ink-3">If nobody from the committee came, save it with no names.</p>
      </div>
    </SafeForm>
  );
}
