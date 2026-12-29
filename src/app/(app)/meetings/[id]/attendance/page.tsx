import { notFound } from "next/navigation";
import { markRestAbsent, recordAttendance } from "@/actions/attendance-register";
import { ActionForm } from "@/components/ui/action-form";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ButtonLink, PageHeader, Section, StatusChip, WButton } from "@/components/workspace";
import { RSVP_LABEL, type Rsvp } from "@/lib/meetings/lifecycle";
import { MEETING_COLUMNS, toMeeting } from "@/lib/meetings/load";
import { REGISTER_LABEL, registerPeople, SOURCE_LABEL, type RegisterStatus } from "@/lib/meetings/register";
import { formatMeetingTime } from "@/lib/meetings/time";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Attendance register - SCOS" };

type Row = {
  member_id: string;
  status: RegisterStatus;
  source: string;
  marked_at: string;
  recorded_by: string | null;
  correction_reason: string | null;
  corrected_at: string | null;
};

const TONE = { present: "pos", absent: "neg", excused: "warn" } as const;

export default async function AttendanceRegisterPage({ params }: PageProps<"/meetings/[id]/attendance">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requireProfile();
  const supabase = await createClient();
  const { data: row } = await supabase.from("meetings").select(MEETING_COLUMNS).eq("id", id).maybeSingle();
  if (!row) notFound();
  const meeting = toMeeting(row as Record<string, unknown>);

  const [{ data: manage }, { data: review }, { data: dir }, { data: parts }, { data: att }] = await Promise.all([
    supabase.rpc("can_manage_meeting", { p_meeting: id }),
    supabase.rpc("can_review_minutes", { p_meeting: id }),
    supabase.rpc("committee_directory"),
    supabase.from("meeting_participants").select("profile_id, rsvp").eq("meeting_id", id),
    supabase.from("attendance").select("member_id, status, source, marked_at, recorded_by, correction_reason, corrected_at").eq("meeting_id", id),
  ]);
  if (!manage && !review) notFound();

  const people = (dir ?? []) as { id: string; full_name: string; joined_date: string | null }[];
  const nameOf = (pid: string | null) => people.find((p) => p.id === pid)?.full_name ?? "An organiser";
  const rsvp = new Map((parts ?? []).map((p) => [p.profile_id, p.rsvp as Rsvp]));
  const records = new Map(((att ?? []) as Row[]).map((r) => [r.member_id, r]));
  const expected = registerPeople(people, parts ?? [], meeting.visibility, meeting.scheduled_at);
  // Someone who checked in but wasn't expected (e.g. invited later) still shows.
  const extra = people.filter((p) => records.has(p.id) && !expected.some((e) => e.id === p.id));
  const list = [...expected, ...extra].sort((a, b) => a.full_name.localeCompare(b.full_name));
  const count = (s: RegisterStatus | "none") => list.filter((p) => (records.get(p.id)?.status ?? "none") === s).length;
  const canEdit = Boolean(manage) && meeting.status !== "draft" && meeting.status !== "scheduled" && meeting.status !== "cancelled";
  const time = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: meeting.timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <>
      <PageHeader
        title="Attendance register"
        description={`${meeting.title} · ${formatMeetingTime(meeting.scheduled_at, meeting.ends_at, meeting.timezone)}`}
        meta={`${count("present")} present · ${count("absent")} absent · ${count("excused")} excused · ${count("none")} not recorded`}
        actions={
          <div className="flex flex-wrap gap-2">
            <a href={`/api/meetings/${id}/attendance`} className="inline-flex h-9 items-center rounded-control border border-line px-3 text-[0.875rem] text-ink hover:bg-surface-2">
              Download CSV
            </a>
            <ButtonLink href={`/meetings/${id}`} variant="secondary">
              Back to the meeting
            </ButtonLink>
          </div>
        }
      />

      <Section
        title="Members"
        description="Answers given beforehand are shown for planning only; they are never counted as attendance. Changing a recorded status needs a reason, which is kept with the record."
        actions={
          canEdit ? (
            <ActionForm action={markRestAbsent}>
              <input type="hidden" name="meetingId" value={id} />
              <WButton type="submit" size="sm" variant="secondary">
                Mark everyone not recorded as absent
              </WButton>
            </ActionForm>
          ) : null
        }
      >
        <ul className="grid gap-2">
          {list.map((p) => {
            const r = records.get(p.id);
            const answer = rsvp.get(p.id);
            return (
              <li key={p.id} className="grid gap-2 rounded-card bg-surface p-3 shadow-card md:grid-cols-[1fr_auto] md:items-center">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-[0.9375rem] text-ink">
                    {p.full_name}
                    {r ? <StatusChip label={REGISTER_LABEL[r.status]} tone={TONE[r.status]} /> : <StatusChip label="Not recorded" tone="neutral" />}
                  </p>
                  <p className="text-[0.8125rem] text-ink-3">
                    {answer ? `Answered: ${RSVP_LABEL[answer]}` : "Not invited"}
                    {r ? ` · ${SOURCE_LABEL[r.source] ?? r.source}${r.source === "manual" ? ` (${nameOf(r.recorded_by)})` : ""}, ${time(r.marked_at)}` : ""}
                  </p>
                  {r?.correction_reason ? (
                    <p className="text-[0.8125rem] text-ink-2">
                      Corrected{r.corrected_at ? ` ${time(r.corrected_at)}` : ""}: “{r.correction_reason}”
                    </p>
                  ) : null}
                </div>
                {canEdit ? (
                  <ActionForm action={recordAttendance} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="meetingId" value={id} />
                    <input type="hidden" name="memberId" value={p.id} />
                    <Select name="status" defaultValue={r?.status ?? (answer === "declined" ? "excused" : "absent")} aria-label={`Attendance for ${p.full_name}`} className="w-32">
                      <option value="present">Present</option>
                      <option value="absent">Absent</option>
                      <option value="excused">Excused</option>
                    </Select>
                    {r ? <Input name="reason" required minLength={3} maxLength={300} placeholder="Reason for the change" aria-label={`Reason for changing ${p.full_name}`} className="w-52" /> : null}
                    <WButton type="submit" size="sm" variant="secondary">
                      {r ? "Correct" : "Record"}
                    </WButton>
                  </ActionForm>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Section>
    </>
  );
}
