import { notFound } from "next/navigation";
import { returnMinutes, signOffMinutes } from "@/actions/minutes";
import { MinutesView } from "@/components/meetings/minutes-view";
import { StructuredMinutesForm } from "@/components/meetings/structured-minutes-form";
import { SyncActionsPanel } from "@/components/meetings/sync-actions-panel";
import { Alert } from "@/components/ui/alert";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ButtonLink, PageHeader, Section, StatusChip } from "@/components/workspace";
import type { AgendaItem, StructuredMinutes } from "@/lib/meeting-minutes";
import { asMinutesStatus, MINUTES_STATUS } from "@/lib/meetings/lifecycle";
import { MEETING_COLUMNS, toMeeting } from "@/lib/meetings/load";
import { signOffCandidates } from "@/lib/meetings/resolutions";
import { formatMeetingTime } from "@/lib/meetings/time";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Minutes - SCOS" };

type MinutesRow = {
  id: string;
  status: string;
  structured_minutes: StructuredMinutes | null;
  summary: string | null;
  attendees_present: string[] | null;
  prepared_by: string | null;
  submitted_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  return_note: string | null;
  version: number;
  actions_synced_at: string | null;
};

const ACTION_LABEL: Record<string, string> = {
  started: "Started",
  submitted: "Sent for sign-off",
  returned: "Sent back",
  published: "Signed off and published",
};

export default async function MeetingMinutesPage({ params, searchParams }: PageProps<"/admin/meetings/[id]/minutes">) {
  const { id } = await params;
  const query = (await searchParams) as { message?: string };
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const profile = await requireProfile();
  const supabase = await createClient();

  const { data: row } = await supabase.from("meetings").select(MEETING_COLUMNS).eq("id", id).maybeSingle();
  if (!row) notFound();
  const meeting = toMeeting(row as Record<string, unknown>);

  const [{ data: manage }, { data: review }, { data: minutesRow }, { data: dir }, { data: history }, { data: synced }] = await Promise.all([
    supabase.rpc("can_manage_meeting", { p_meeting: id }),
    supabase.rpc("can_review_minutes", { p_meeting: id }),
    supabase
      .from("meeting_minutes")
      .select("id, status, structured_minutes, summary, attendees_present, prepared_by, submitted_at, approved_by, approved_at, return_note, version, actions_synced_at")
      .eq("meeting_id", id)
      .maybeSingle(),
    supabase.rpc("committee_directory"),
    supabase.from("meeting_minutes_revisions").select("id, version, action, note, actor_id, created_at").eq("meeting_id", id).order("created_at"),
    supabase.from("planning_items").select("source_agenda_order").eq("source_meeting_id", id),
  ]);
  if (!manage && !review) notFound();

  const minutes = minutesRow as MinutesRow | null;
  const status = asMinutesStatus(minutes?.status);
  const people = (dir ?? []) as { id: string; full_name: string; role: string | null; position: string | null }[];
  const nameOf = (pid: string | null | undefined) => (pid ? (people.find((p) => p.id === pid)?.full_name ?? "A former member") : "Someone");
  const editable = Boolean(manage) && (status === "draft" || status === "returned");

  let canSignOff = false;
  if (status === "submitted" && minutes) {
    const { data } = await supabase.rpc("can_sign_off_minutes", { p_meeting: id, p_preparer: minutes.prepared_by });
    canSignOff = Boolean(data);
  }
  const waitingOn =
    status === "submitted" && minutes?.prepared_by
      ? signOffCandidates({ preparerId: minutes.prepared_by, meetingChairId: meeting.chair_id, people }).map(nameOf)
      : [];

  const agenda = (meeting.agenda_items ?? []) as AgendaItem[];
  const resolvedAgenda = agenda.length ? agenda : [{ order: 1, topic: "General business" }];
  const st = MINUTES_STATUS[status];

  return (
    <>
      <PageHeader
        title={`Minutes: ${meeting.title}`}
        meta={<StatusChip label={minutes ? st.label : "Not started"} tone={minutes ? st.tone : "neutral"} />}
        description={formatMeetingTime(meeting.scheduled_at, meeting.ends_at, meeting.timezone)}
        actions={
          <ButtonLink href={`/meetings/${id}`} variant="secondary">
            Back to the meeting
          </ButtonLink>
        }
      />
      {query.message ? <Alert variant="success" className="mt-4">{query.message}</Alert> : null}

      {status === "returned" && minutes?.return_note ? (
        <Alert variant="warning" className="mt-4">
          Sent back by {nameOf(history?.filter((h) => h.action === "returned").at(-1)?.actor_id)}: {minutes.return_note}
        </Alert>
      ) : null}

      {editable ? (
        <Section
          title="Write the minutes"
          description="Write one decision per line under Decisions: each becomes a numbered resolution when the minutes are signed off. Someone other than you signs them off."
        >
          <div className="rounded-card bg-surface p-4 shadow-card">
            <StructuredMinutesForm
              meetingId={id}
              agenda={resolvedAgenda}
              existing={minutes?.structured_minutes ?? null}
              attendeesPresent={minutes?.attendees_present ?? []}
              members={people.map((p) => ({ id: p.id, full_name: p.full_name }))}
            />
          </div>
        </Section>
      ) : null}

      {!editable && status !== "published" && !minutes ? (
        <Section title="Not started">
          <p className="text-[0.875rem] text-ink-3">The minute-taker hasn&apos;t started these minutes yet.</p>
        </Section>
      ) : null}

      {status === "submitted" && minutes ? (
        <>
          <Section
            title="Check and sign off"
            description={`Written by ${nameOf(minutes.prepared_by)}${minutes.version > 1 ? `, version ${minutes.version}` : ""}. Signing off publishes them to the committee and files the decisions.`}
          >
            {canSignOff ? (
              <div className="grid gap-4 rounded-card bg-surface p-4 shadow-card md:grid-cols-2">
                <form action={signOffMinutes}>
                  <input type="hidden" name="meetingId" value={id} />
                  <p className="mb-2 text-[0.875rem] text-ink-2">I have read these minutes and they are a true record.</p>
                  <FormSubmitButton pendingLabel="Signing off...">Sign off and publish</FormSubmitButton>
                </form>
                <form action={returnMinutes} className="grid gap-2">
                  <input type="hidden" name="meetingId" value={id} />
                  <Label htmlFor="return-note">Or send them back</Label>
                  <Textarea id="return-note" name="note" rows={3} required minLength={3} maxLength={1000} placeholder="What needs changing" />
                  <div>
                    <FormSubmitButton variant="outline" pendingLabel="Sending...">
                      Send back with this note
                    </FormSubmitButton>
                  </div>
                </form>
              </div>
            ) : (
              <p className="rounded-card bg-surface p-4 text-[0.875rem] text-ink-2 shadow-card">
                {minutes.prepared_by === profile.id ? "You wrote these minutes, so someone else signs them off. " : ""}
                {waitingOn.length ? `Waiting for ${waitingOn.join(" or ")}.` : "No one in the committee can sign these off yet: name a vice chair, or ask an IOU officer."}
              </p>
            )}
          </Section>
          <Section title="The minutes as sent">
            <MinutesView structured={minutes.structured_minutes} summary={minutes.summary} />
          </Section>
        </>
      ) : null}

      {status === "published" && minutes ? (
        <>
          <Section
            title="Signed off"
            description={
              minutes.approved_at
                ? `Signed off by ${nameOf(minutes.approved_by)} on ${new Date(minutes.approved_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}. Published minutes can't be edited: record any correction in the next meeting's minutes.`
                : "Published before sign-off was introduced."
            }
          >
            <MinutesView structured={minutes.structured_minutes} summary={minutes.summary} />
          </Section>
          {manage ? (
            <Section title="Planning follow-up">
              <div className="rounded-card bg-surface p-4 shadow-card">
                <SyncActionsPanel
                  meetingId={id}
                  meetingTitle={meeting.title}
                  published
                  actionsSyncedAt={minutes.actions_synced_at}
                  structured={minutes.structured_minutes}
                  existingSyncedOrders={(synced ?? []).map((r) => r.source_agenda_order).filter((o): o is number => typeof o === "number")}
                />
              </div>
            </Section>
          ) : null}
        </>
      ) : null}

      {history?.length ? (
        <Section title="History">
          <ol className="grid gap-1 rounded-card bg-surface p-4 text-[0.875rem] shadow-card">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap gap-x-2">
                <span className="text-ink-3">{new Date(h.created_at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                <span className="text-ink">{ACTION_LABEL[h.action] ?? h.action}</span>
                <span className="text-ink-2">by {nameOf(h.actor_id)}</span>
                {h.version > 1 ? <span className="text-ink-3">· version {h.version}</span> : null}
                {h.note ? <span className="w-full text-ink-3">“{h.note}”</span> : null}
              </li>
            ))}
          </ol>
        </Section>
      ) : null}
    </>
  );
}
