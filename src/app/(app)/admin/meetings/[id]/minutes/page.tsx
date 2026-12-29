import { SafeForm } from "@/components/ui/safe-form";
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
import { agendaForMinutes, type AgendaItem, type Mark, type StructuredMinutes } from "@/lib/meeting-minutes";
import { STANDARD_AGENDA } from "@/lib/meetings/regular";
import { registerPeople } from "@/lib/meetings/register";
import { shortDate } from "@/lib/dates";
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
  updated_at: string;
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
      .select("id, status, updated_at, structured_minutes, summary, attendees_present, prepared_by, submitted_at, approved_by, approved_at, return_note, version, actions_synced_at")
      .eq("meeting_id", id)
      .maybeSingle(),
    supabase.rpc("committee_directory"),
    supabase.from("meeting_minutes_revisions").select("id, version, action, note, actor_id, created_at").eq("meeting_id", id).order("created_at"),
    supabase.from("planning_items").select("source_agenda_order").eq("source_meeting_id", id),
  ]);
  if (!manage && !review) notFound();

  const minutes = minutesRow as MinutesRow | null;
  const status = asMinutesStatus(minutes?.status);
  const people = (dir ?? []) as { id: string; full_name: string; role: string | null; position: string | null; joined_date: string | null }[];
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

  const resolvedAgenda = agendaForMinutes(meeting.agenda_items as AgendaItem[], minutes?.structured_minutes, STANDARD_AGENDA);

  // The template arrives with what SCOS already knows: who checked in, who sent apologies, last time's tasks, the next date.
  let register: { id: string; name: string; mark: Mark | null; note?: string }[] = [];
  const hints: Record<number, string[]> = {};
  if (editable) {
    const [{ data: att }, { data: parts }, { data: previous }, { data: next }] = await Promise.all([
      supabase.from("attendance").select("member_id, status").eq("meeting_id", id),
      supabase.from("meeting_participants").select("profile_id, rsvp").eq("meeting_id", id),
      supabase.from("meetings").select("id, title, scheduled_at").eq("committee_id", meeting.committee_id).eq("category", meeting.category).eq("status", "completed").lt("scheduled_at", meeting.scheduled_at).order("scheduled_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("meetings").select("title, scheduled_at, ends_at, timezone").eq("committee_id", meeting.committee_id).eq("status", "scheduled").gt("scheduled_at", new Date().toISOString()).order("scheduled_at").limit(1).maybeSingle(),
    ]);
    const recorded = new Map((att ?? []).map((a) => [a.member_id as string, a.status as Mark]));
    const apologies = new Set((parts ?? []).filter((x) => x.rsvp === "declined").map((x) => x.profile_id));
    const expected = registerPeople(people, parts ?? [], meeting.visibility, meeting.scheduled_at);
    register = [...expected, ...people.filter((x) => recorded.has(x.id) && !expected.some((e) => e.id === x.id))]
      .sort((a, b) => a.full_name.localeCompare(b.full_name))
      .map((x) => ({ id: x.id, name: x.full_name, mark: recorded.get(x.id) ?? (apologies.has(x.id) ? "excused" : null), note: apologies.has(x.id) && !recorded.has(x.id) ? "Said they couldn't come" : undefined }));
    const { data: tasks } = previous ? await supabase.from("planning_items").select("title, status, target_date").eq("source_meeting_id", previous.id).order("source_agenda_order") : { data: [] };
    const last = resolvedAgenda.find((a) => /last meeting|previous minutes|matters arising/i.test(a.topic));
    if (last && previous) hints[last.order] = [`Last time: ${previous.title}, ${shortDate(previous.scheduled_at)}.`, ...(tasks ?? []).map((t) => `${t.title}: ${t.status === "completed" ? "done" : t.status === "cancelled" ? "dropped" : `still open${t.target_date ? `, due ${shortDate(t.target_date)}` : ""}`}.`)];
    const upcoming = resolvedAgenda.find((a) => /next meeting/i.test(a.topic));
    if (upcoming && next) hints[upcoming.order] = [`In the calendar: ${next.title}, ${formatMeetingTime(next.scheduled_at, next.ends_at, next.timezone)}.`];
  }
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
          description="Mark who came, then fill in what was discussed. Each line under Decisions becomes a numbered decision, and each action becomes a task for the person you choose. Someone other than you signs the minutes off."
        >
          <div className="rounded-card bg-surface p-4 shadow-card">
            <StructuredMinutesForm
              seen={minutes?.updated_at ?? ""}
              meetingId={id}
              agenda={resolvedAgenda}
              existing={minutes?.structured_minutes ?? null}
              people={register}
              hints={hints}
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
                <SafeForm action={signOffMinutes}>
                  <input type="hidden" name="meetingId" value={id} />
                  <p className="mb-2 text-[0.875rem] text-ink-2">I have read these minutes and they are a true record.</p>
                  <FormSubmitButton pendingLabel="Signing off...">Sign off and publish</FormSubmitButton>
                </SafeForm>
                <SafeForm action={returnMinutes} className="grid gap-2">
                  <input type="hidden" name="meetingId" value={id} />
                  <Label htmlFor="return-note">Or send them back</Label>
                  <Textarea id="return-note" name="note" rows={3} required minLength={3} maxLength={1000} placeholder="What needs changing" />
                  <div>
                    <FormSubmitButton variant="outline" pendingLabel="Sending...">
                      Send back with this note
                    </FormSubmitButton>
                  </div>
                </SafeForm>
              </div>
            ) : (
              <p className="rounded-card bg-surface p-4 text-[0.875rem] text-ink-2 shadow-card">
                {minutes.prepared_by === profile.id ? "You wrote these minutes, so someone else signs them off. " : ""}
                {waitingOn.length ? `Waiting for ${waitingOn.join(" or ")}.` : "No one in the committee can sign these off yet: name a vice chair, or ask an IOU officer."}
              </p>
            )}
          </Section>
          <Section title="The minutes as sent">
            <MinutesView structured={minutes.structured_minutes} summary={minutes.summary} nameOf={nameOf} />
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
            <MinutesView structured={minutes.structured_minutes} summary={minutes.summary} nameOf={nameOf} />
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
