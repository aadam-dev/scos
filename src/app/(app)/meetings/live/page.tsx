import { SafeForm } from "@/components/ui/safe-form";
import { CalendarCheck, Check } from "lucide-react";
import { markPresent } from "@/actions/meetings";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { ButtonLink, EmptyState, PageHeader, Section } from "@/components/workspace";
import { getActiveMeetings } from "@/lib/data";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Check in | SCOS" };

const time = (iso: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Accra" }).format(new Date(iso));

export default async function CheckInPage({ searchParams }: PageProps<"/meetings/live">) {
  const [profile, meetings, params, supabase] = await Promise.all([requireProfile(), getActiveMeetings(), searchParams, createClient()]);
  const { data: mine } = meetings.length
    ? await supabase.from("attendance").select("meeting_id").eq("member_id", profile.id).eq("status", "present").in("meeting_id", meetings.map((m) => m.id))
    : { data: [] };
  const present = new Set((mine ?? []).map((a) => a.meeting_id));

  return (
    <>
      <PageHeader title="Check in" description="Say you are here while the meeting is open. This is what counts as attendance." />
      {typeof params.message === "string" ? <Alert className="mt-4">{params.message}</Alert> : null}
      {meetings.length ? (
        meetings.map((m) => (
          <Section key={m.id} id={`meeting-${m.id}`} title={m.title} description={[m.location, m.session_expires_at ? `check-in closes at ${time(m.session_expires_at)}` : "open until the meeting ends"].filter(Boolean).join(", ")} className="max-w-2xl">
            {present.has(m.id) ? (
              <p className="flex items-center gap-3 py-2 text-[1.0625rem]">
                <span className="grid size-10 place-items-center rounded-full bg-pos-soft text-pos"><Check className="size-5" aria-hidden /></span>
                You&apos;re checked in.
              </p>
            ) : (
              <SafeForm action={markPresent} className="grid gap-4">
                <input type="hidden" name="meetingId" value={m.id} />
                <input type="hidden" name="markedVia" value={m.attendance_mode} />
                {m.attendance_mode === "code" ? (
                  <Field id={`code-${m.id}`} label="Code" hint="It is on the screen, or the person running the meeting reads it out.">
                    <Input id={`code-${m.id}`} name="sessionCode" defaultValue={typeof params.code === "string" ? params.code.slice(0, 40) : undefined} required autoComplete="off" autoCapitalize="characters" className="h-14 text-center text-[1.5rem] tracking-[0.3em] uppercase" />
                  </Field>
                ) : null}
                <FormSubmitButton pendingLabel="Checking in..." className="h-12 w-full text-base">I&apos;m here</FormSubmitButton>
              </SafeForm>
            )}
          </Section>
        ))
      ) : (
        <Section title="Right now" className="max-w-2xl">
          <EmptyState icon={<CalendarCheck />} title="No meeting is open" action={<ButtonLink href="/meetings" variant="secondary" size="sm">See what&apos;s next</ButtonLink>}>
            When your chair or secretary opens a meeting, you check in here.
          </EmptyState>
        </Section>
      )}
    </>
  );
}
