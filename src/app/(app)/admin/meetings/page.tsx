import { SafeForm } from "@/components/ui/safe-form";
import { CalendarDays } from "lucide-react";
import { closeMeetingSession, openMeetingSession } from "@/actions/meetings";
import { AgendaPlanningPicker } from "@/components/meetings/agenda-planning-picker";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ButtonLink, EmptyState, PageHeader, Section, StatusChip } from "@/components/workspace";
import { getMeetings, getPlanningItemsForAgenda } from "@/lib/data";
import { dayTime } from "@/lib/dates";

export const metadata = { title: "Manage meetings | SCOS" };

const stateOf = (m: { opened_at: string | null; closed_at: string | null }) =>
  m.closed_at ? { label: "Held", tone: "neutral" as const } : m.opened_at ? { label: "Open now", tone: "pos" as const } : { label: "Scheduled", tone: "brand" as const };

export default async function ManageMeetingsPage({ searchParams }: PageProps<"/admin/meetings">) {
  const [meetings, plans, params] = await Promise.all([getMeetings(), getPlanningItemsForAgenda(), searchParams]);
  return (
    <>
      <PageHeader
        title="Manage meetings"
        description="Open check-in, close the meeting, then write the minutes."
        actions={<ButtonLink href="/meetings/new">Schedule a meeting</ButtonLink>}
      />
      {typeof params.message === "string" ? <Alert className="mt-4">{params.message}</Alert> : null}
      <Section id="meetings" title="Meetings">
        {meetings.length ? (
          <ul role="list" className="grid divide-y divide-line">
            {meetings.map((m) => {
              const s = stateOf(m);
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3.5 first:pt-0 last:pb-0">
                  <div className="grid min-w-48 flex-1 gap-0.5">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {m.title} <StatusChip label={s.label} tone={s.tone} />
                    </span>
                    <span className="text-xs text-ink-3">{[dayTime(m.scheduled_at), m.location].filter(Boolean).join(", ")}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {m.opened_at && !m.closed_at ? (
                      <>
                      <ButtonLink href={`/admin/meetings/${m.id}/check-in`} variant="secondary" size="sm">QR code</ButtonLink>
                      <SafeForm action={closeMeetingSession}>
                        <input type="hidden" name="meetingId" value={m.id} />
                        <FormSubmitButton size="sm" pendingLabel="Closing...">Close meeting</FormSubmitButton>
                      </SafeForm>
                      </>
                    ) : null}
                    {m.closed_at ? <ButtonLink href={`/admin/meetings/${m.id}/minutes`} variant="secondary" size="sm">Minutes</ButtonLink> : null}
                    <ButtonLink href={`/meetings/${m.id}`} variant="quiet" size="sm" aria-label={`Open ${m.title}`}>Open</ButtonLink>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={<CalendarDays />} title="No meetings yet">Schedule one so members are invited and can answer.</EmptyState>
        )}
      </Section>
      <Section id="start" title="Start one right now" description="For a meeting nobody scheduled. Check-in opens straight away.">
        <SafeForm action={openMeetingSession} className="grid gap-4 md:grid-cols-2">
          <Field id="title" label="What is it called?" className="md:col-span-2">
            <Input id="title" name="title" required />
          </Field>
          <Field id="scheduledAt" label="When">
            <Input id="scheduledAt" name="scheduledAt" type="datetime-local" required />
          </Field>
          <Field id="location" label="Where">
            <Input id="location" name="location" required />
          </Field>
          <Field id="attendanceMode" label="How people check in">
            <Select id="attendanceMode" name="attendanceMode" defaultValue="button">
              <option value="button">They press a button</option>
              <option value="code">They type a code you read out</option>
            </Select>
          </Field>
          <Field id="sessionCode" label="The code" hint="Only if they type a code.">
            <Input id="sessionCode" name="sessionCode" autoComplete="off" />
          </Field>
          <Field id="sessionMinutes" label="Check-in stays open for (minutes)">
            <Input id="sessionMinutes" name="sessionMinutes" type="number" min={5} max={180} defaultValue={20} />
          </Field>
          <Field id="agenda" label="Agenda, one item per line" className="md:col-span-2">
            <Textarea id="agenda" name="agenda" rows={4} placeholder="Opening and attendance" />
          </Field>
          <div className="md:col-span-2">
            <AgendaPlanningPicker items={plans} />
          </div>
          <div className="md:col-span-2">
            <FormSubmitButton pendingLabel="Opening...">Open check-in</FormSubmitButton>
          </div>
        </SafeForm>
      </Section>
    </>
  );
}
