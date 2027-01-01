import { notFound } from "next/navigation";
import { CalendarPlus, ExternalLink } from "lucide-react";
import {
  cancelMeeting,
  endMeeting,
  inviteToMeeting,
  openScheduledCheckIn,
  publishDraftMeeting,
  rescheduleMeeting,
} from "@/actions/meeting-schedule";
import { saveAgenda } from "@/actions/meeting-plan";
import { DidItHappen } from "@/components/meetings/did-it-happen";
import { STANDARD_AGENDA } from "@/lib/meetings/regular";
import { HistorySection } from "@/components/audit/history-section";
import { MeetingWhere, RsvpButtons } from "@/components/meetings/meeting-bits";
import { MeetingDocumentUpload } from "@/components/meetings/document-upload";
import { MinutesView } from "@/components/meetings/minutes-view";
import { removeMeetingDocument } from "@/actions/meeting-documents";
import { documentUrl } from "@/lib/documents";
import { ActionForm } from "@/components/ui/action-form";
import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ButtonLink, PageHeader, Section, StatusChip, WButton } from "@/components/workspace";
import type { AgendaItem, StructuredMinutes } from "@/lib/meeting-minutes";
import { MEETING_CATEGORIES } from "@/lib/meetings/categories";
import { asMinutesStatus, isFinal, MINUTES_STATUS, needsAnswer, RSVP_LABEL, statusLabel, type Rsvp } from "@/lib/meetings/lifecycle";
import { MEETING_COLUMNS, toMeeting, type ParticipantRow } from "@/lib/meetings/load";
import { formatMeetingTime, utcToLocalInput } from "@/lib/meetings/time";
import { requireProfile } from "@/lib/profile";
import { isCommitteeAdmin } from "@/lib/rbac";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Meeting | SCOS" };

export default async function MeetingDetailPage({ params, searchParams }: PageProps<"/meetings/[id]">) {
  const { id } = await params;
  const query = (await searchParams) as { message?: string };
  const profile = await requireProfile();
  const supabase = await createClient();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const { data: row } = await supabase.from("meetings").select(`${MEETING_COLUMNS}, meeting_minutes(*)`).eq("id", id).maybeSingle();
  if (!row) notFound();
  const meeting = toMeeting(row as Record<string, unknown>);
  const rawMinutes = (row as { meeting_minutes?: unknown }).meeting_minutes;
  const minutes = (Array.isArray(rawMinutes) ? rawMinutes[0] : rawMinutes) as {
    summary?: string;
    status?: string;
    published_at?: string | null;
    structured_minutes?: StructuredMinutes;
  } | null;
  const minutesStatus = asMinutesStatus(minutes?.status ?? (minutes?.published_at ? "published" : "draft"));
  const published = minutesStatus === "published";
  const structured = minutes?.structured_minutes;
  const agenda = meeting.agenda_items as AgendaItem[];

  const [{ data: canManage }, { data: canReview }, { data: parts }, { data: dir }, { data: attendance }, { data: docs }] = await Promise.all([
    supabase.rpc("can_manage_meeting", { p_meeting: meeting.id }),
    supabase.rpc("can_review_minutes", { p_meeting: meeting.id }),
    supabase.from("meeting_participants").select("meeting_id, profile_id, role, rsvp, rsvp_note, responded_at").eq("meeting_id", meeting.id),
    supabase.rpc("committee_directory"),
    supabase.from("attendance").select("member_id, status").eq("meeting_id", meeting.id),
    supabase
      .from("documents")
      .select("id, name, mime, size_bytes, access, downloadable, created_at")
      .eq("entity_type", "meeting")
      .eq("entity_id", meeting.id)
      .is("deleted_at", null)
      .order("created_at"),
  ]);
  const participants = (parts ?? []) as ParticipantRow[];
  const people = new Map(((dir ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]));
  const nameOf = (pid: string | null) => (pid ? (people.get(pid) ?? "A former member") : null);
  const mine = participants.find((p) => p.profile_id === profile.id);
  const manage = Boolean(canManage);
  const review = Boolean(canReview);
  const st = statusLabel(meeting);
  const over = needsAnswer(meeting);
  const final = isFinal(meeting.status);
  const tally = (r: Rsvp) => participants.filter((p) => p.rsvp === r);
  const notInvited = [...people.entries()].filter(([pid]) => !participants.some((p) => p.profile_id === pid));
  const present = (attendance ?? []).filter((a) => a.status === "present").length;

  return (
    <>
      <PageHeader
        title={meeting.title}
        meta={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusChip label={st.label} tone={st.tone} />
            <span>{MEETING_CATEGORIES[meeting.category].label}</span>
          </span>
        }
        description={
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <span>{formatMeetingTime(meeting.scheduled_at, meeting.ends_at, meeting.timezone)}{meeting.timezone !== "Africa/Accra" ? ` (${meeting.timezone})` : ""}</span>
            <MeetingWhere m={meeting} />
          </span>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {meeting.join_url && !final ? (
              <ButtonLink href={meeting.join_url} target="_blank" rel="noopener noreferrer">
                <ExternalLink aria-hidden /> Join online
              </ButtonLink>
            ) : null}
            {meeting.status === "open" ? <ButtonLink href="/meetings/live">Check in</ButtonLink> : null}
            {!final ? (
              <ButtonLink href={`/api/meetings/${meeting.id}/ics`} prefetch={false} variant="secondary">
                <CalendarPlus aria-hidden /> Add to calendar
              </ButtonLink>
            ) : null}
            {(manage || review) && (meeting.status === "open" || meeting.status === "live" || meeting.status === "completed") ? (
              <ButtonLink href={`/meetings/${meeting.id}/attendance`} variant="secondary">
                Attendance register
              </ButtonLink>
            ) : null}
            {published ? (
              <a href={`/api/exports/meeting-minutes/${meeting.id}`} className="inline-flex h-9 items-center rounded-control border border-line px-3 text-[0.875rem] text-ink hover:bg-surface-2">
                Minutes PDF
              </a>
            ) : null}
          </div>
        }
      />

      {query.message ? <Alert variant="success" className="mt-4">{query.message}</Alert> : null}
      {meeting.status === "cancelled" ? (
        <Alert variant="warning" className="mt-4">{meeting.did_not_happen ? "This meeting didn't take place" : "Cancelled"}{meeting.cancelled_reason ? `: ${meeting.cancelled_reason}` : "."}</Alert>
      ) : null}
      {meeting.status === "draft" ? <Alert variant="warning" className="mt-4">This is a draft. Only organisers can see it, and no one has been invited yet.</Alert> : null}

      {over && manage ? (
        <Section title="Did this meeting take place?" description="Its time is over. SCOS keeps reminding you until you answer.">
          <div className="rounded-card bg-surface p-4 shadow-card"><DidItHappen meetingId={meeting.id} title={meeting.title} /></div>
        </Section>
      ) : null}

      {mine && !final && !over && meeting.status !== "draft" ? (
        <Section title="Can you come?" description="Your answer helps the organisers plan. You still check in on the day.">
          <div className="flex flex-wrap items-center gap-3 rounded-card bg-surface p-4 shadow-card">
            <span className="text-[0.875rem] text-ink-2">You: {RSVP_LABEL[mine.rsvp]}</span>
            <RsvpButtons meetingId={meeting.id} title={meeting.title} current={mine.rsvp} />
          </div>
        </Section>
      ) : null}

      {meeting.description ? (
        <Section title="Notes">
          <p className="whitespace-pre-wrap rounded-card bg-surface p-4 text-[0.9375rem] text-ink-2 shadow-card">{meeting.description}</p>
        </Section>
      ) : null}

      <Section title="Agenda">
        {agenda.length ? (
          <ol className="grid gap-1.5 rounded-card bg-surface p-4 text-[0.9375rem] shadow-card">
            {agenda.map((item) => (
              <li key={item.order} className="flex gap-2">
                <span className="w-6 text-ink-3">{item.order}.</span>
                <span className="text-ink">{item.topic}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-[0.875rem] text-ink-3">No agenda yet.</p>
        )}
        {manage && !minutes && meeting.status !== "cancelled" ? (
          <details className="mt-3">
            <summary className="w-fit cursor-pointer text-[0.875rem] font-medium text-brand hover:underline">{agenda.length ? "Change the agenda" : "Write the agenda"}</summary>
            <ActionForm action={saveAgenda} className="mt-3 grid gap-2">
              <input type="hidden" name="meetingId" value={meeting.id} />
              <Label htmlFor="m-agenda">One item per line</Label>
              <Textarea id="m-agenda" name="agenda" rows={8} maxLength={4000} required defaultValue={(agenda.length ? agenda.map((a) => a.topic) : STANDARD_AGENDA).join("\n")} />
              <div><WButton type="submit" size="sm" variant="secondary">Save the agenda</WButton></div>
            </ActionForm>
          </details>
        ) : null}
      </Section>

      {docs?.length || (manage && meeting.status !== "cancelled") ? (
        <Section title="Documents" description={manage ? "Agendas, reports, slides and previous minutes for this meeting." : undefined}>
          <div className="grid gap-3 rounded-card bg-surface p-4 shadow-card">
            {docs?.length ? (
              <ul className="grid gap-2">
                {docs.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 text-[0.875rem]">
                    <span className="min-w-0">
                      <a href={documentUrl(d.id)} target="_blank" rel="noopener noreferrer" className="text-ink hover:underline">
                        {d.name}
                      </a>
                      <span className="text-ink-3">
                        {" "}
                        · {d.size_bytes > 1_048_576 ? `${(d.size_bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(d.size_bytes / 1024))} KB`}
                        {manage && d.access !== "committee" ? (d.access === "participants" ? " · invited only" : " · organisers and officers") : ""}
                        {manage && !d.downloadable ? " · view only" : ""}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      {d.downloadable ? (
                        <a href={documentUrl(d.id, { download: true })} className="text-[0.8125rem] text-brand-strong hover:underline">
                          Download
                        </a>
                      ) : null}
                      {manage ? (
                        <ActionForm action={removeMeetingDocument}>
                          <input type="hidden" name="meetingId" value={meeting.id} />
                          <input type="hidden" name="documentId" value={d.id} />
                          <WButton type="submit" size="sm" variant="quiet" aria-label={`Remove ${d.name}`}>
                            Remove
                          </WButton>
                        </ActionForm>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[0.875rem] text-ink-3">No documents yet.</p>
            )}
            {manage && meeting.status !== "cancelled" ? <MeetingDocumentUpload meetingId={meeting.id} participantsOnly={meeting.visibility === "participants"} /> : null}
          </div>
        </Section>
      ) : null}

      <Section
        title="Who's coming"
        description={
          meeting.status === "completed"
            ? `${manage || review ? `${present} checked in. ` : present ? "You were there. " : ""}Answers below were given before the meeting.`
            : `${tally("accepted").length} coming · ${tally("tentative").length} maybe · ${tally("declined").length} can't · ${tally("pending").length} not answered`
        }
      >
        <div className="grid gap-3 rounded-card bg-surface p-4 shadow-card sm:grid-cols-2">
          {meeting.chair_id || meeting.secretary_id ? (
            <p className="text-[0.875rem] text-ink-2 sm:col-span-2">
              {meeting.chair_id ? <>Chairing: <span className="text-ink">{nameOf(meeting.chair_id)}</span></> : null}
              {meeting.chair_id && meeting.secretary_id ? " · " : null}
              {meeting.secretary_id ? <>Minutes: <span className="text-ink">{nameOf(meeting.secretary_id)}</span></> : null}
            </p>
          ) : null}
          {(["accepted", "tentative", "declined", "pending"] as Rsvp[]).map((r) =>
            tally(r).length ? (
              <div key={r}>
                <p className="mb-1 text-[0.8125rem] font-medium text-ink-2">{RSVP_LABEL[r]}</p>
                <ul className="grid gap-0.5 text-[0.875rem] text-ink">
                  {tally(r).map((p) => (
                    <li key={p.profile_id}>
                      {nameOf(p.profile_id)}
                      {p.role === "presenter" ? <span className="text-ink-3"> · presenting</span> : null}
                      {manage && p.rsvp_note ? <span className="block text-[0.8125rem] text-ink-3">“{p.rsvp_note}”</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
          {!participants.length ? <p className="text-[0.875rem] text-ink-3">No one has been invited.</p> : null}
        </div>
      </Section>

      {manage && !final ? (
        <Section title="Organise" description="Only the chair, secretary and this meeting's chair or minute-taker see this.">
          <div className="grid gap-4 lg:grid-cols-2">
            {meeting.status === "draft" ? (
              <div className="rounded-card bg-surface p-4 shadow-card">
                <p className="mb-2 text-[0.875rem] font-medium text-ink">Publish</p>
                <ActionForm action={publishDraftMeeting}>
                  <input type="hidden" name="meetingId" value={meeting.id} />
                  <WButton type="submit" size="sm">Publish and send invitations</WButton>
                </ActionForm>
              </div>
            ) : null}
            {meeting.status === "scheduled" ? (
              <div className="rounded-card bg-surface p-4 shadow-card">
                <p className="mb-2 text-[0.875rem] font-medium text-ink">Open check-in</p>
                <ActionForm action={openScheduledCheckIn} className="grid gap-2 sm:grid-cols-3">
                  <input type="hidden" name="meetingId" value={meeting.id} />
                  <div>
                    <Label htmlFor="ci-mode">How</Label>
                    <Select id="ci-mode" name="attendanceMode" defaultValue="button">
                      <option value="button">Tap to check in</option>
                      <option value="code">With a code</option>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="ci-min">Open for (min)</Label>
                    <Input id="ci-min" name="sessionMinutes" type="number" min={5} max={240} defaultValue={30} />
                  </div>
                  <div>
                    <Label htmlFor="ci-code">Code (if used)</Label>
                    <Input id="ci-code" name="sessionCode" autoComplete="off" />
                  </div>
                  <div className="sm:col-span-3">
                    <WButton type="submit" size="sm">Open check-in now</WButton>
                  </div>
                </ActionForm>
              </div>
            ) : null}
            {meeting.status === "open" || meeting.status === "live" ? (
              <div className="rounded-card bg-surface p-4 shadow-card">
                <ButtonLink href={`/admin/meetings/${meeting.id}/check-in`} variant="secondary" size="sm" className="mb-4">Show the check-in QR code</ButtonLink>
                <p className="mb-2 text-[0.875rem] font-medium text-ink">End the meeting</p>
                <p className="mb-2 text-[0.8125rem] text-ink-3">Check-in closes. You can still correct the register afterwards.</p>
                <ActionForm action={endMeeting}>
                  <input type="hidden" name="meetingId" value={meeting.id} />
                  <WButton type="submit" size="sm">End the meeting</WButton>
                </ActionForm>
              </div>
            ) : null}
            {meeting.status === "draft" || meeting.status === "scheduled" ? (
              <div className="rounded-card bg-surface p-4 shadow-card">
                <p className="mb-2 text-[0.875rem] font-medium text-ink">Move it</p>
                <ActionForm action={rescheduleMeeting} className="grid gap-2 sm:grid-cols-2">
                  <input type="hidden" name="meetingId" value={meeting.id} />
                  <div>
                    <Label htmlFor="rs-start">Starts</Label>
                    <Input id="rs-start" name="startsAt" type="datetime-local" required defaultValue={utcToLocalInput(meeting.scheduled_at, meeting.timezone)} />
                  </div>
                  <div>
                    <Label htmlFor="rs-end">Ends</Label>
                    <Input id="rs-end" name="endsAt" type="datetime-local" defaultValue={meeting.ends_at ? utcToLocalInput(meeting.ends_at, meeting.timezone) : ""} />
                  </div>
                  <Textarea name="note" rows={2} maxLength={300} placeholder="Why it moved (optional)" aria-label="Why it moved" className="sm:col-span-2" />
                  <div className="sm:col-span-2">
                    <WButton type="submit" size="sm" variant="secondary">Move and tell everyone</WButton>
                  </div>
                </ActionForm>
              </div>
            ) : null}
            {notInvited.length ? (
              <div className="rounded-card bg-surface p-4 shadow-card">
                <p className="mb-2 text-[0.875rem] font-medium text-ink">Invite more people</p>
                <ActionForm action={inviteToMeeting} className="grid gap-2">
                  <input type="hidden" name="meetingId" value={meeting.id} />
                  <ul className="max-h-48 overflow-y-auto rounded-control border border-line py-1">
                    {notInvited.map(([pid, name]) => (
                      <li key={pid} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
                        <label className="flex items-center gap-2">
                          <input type="checkbox" name="invitees" value={pid} className="size-4 accent-[var(--brand)]" /> {name}
                        </label>
                        <label className="flex items-center gap-1 text-[0.75rem] text-ink-3">
                          <input type="checkbox" name="presenters" value={pid} className="size-3.5" /> presenting
                        </label>
                      </li>
                    ))}
                  </ul>
                  <div>
                    <WButton type="submit" size="sm" variant="secondary">Invite</WButton>
                  </div>
                </ActionForm>
              </div>
            ) : null}
            {meeting.status !== "live" && !over ? (
              <div className="rounded-card bg-surface p-4 shadow-card">
                <p className="mb-2 text-[0.875rem] font-medium text-ink">Cancel the meeting</p>
                <ActionForm action={cancelMeeting} className="grid gap-2">
                  <input type="hidden" name="meetingId" value={meeting.id} />
                  <Textarea name="reason" rows={2} required minLength={3} maxLength={300} placeholder="Why, so members know" aria-label="Reason for cancelling" />
                  <div>
                    <WButton type="submit" size="sm" variant="danger">Cancel and tell everyone</WButton>
                  </div>
                </ActionForm>
              </div>
            ) : null}
          </div>
        </Section>
      ) : null}

      <Section
        title="Minutes"
        actions={
          (manage || review) && minutesStatus !== "published" && meeting.status !== "draft" && meeting.status !== "cancelled" ? (
            <ButtonLink href={`/admin/meetings/${meeting.id}/minutes`} variant="secondary" size="sm">
              {minutesStatus === "submitted" && review ? "Review and sign off" : minutes ? "Open the minutes" : "Write minutes"}
            </ButtonLink>
          ) : null
        }
      >
        {published ? (
          <MinutesView structured={structured} summary={minutes?.summary} nameOf={nameOf} />
        ) : minutes && (manage || review) ? (
          <p className="flex flex-wrap items-center gap-2 text-[0.875rem] text-ink-2">
            <StatusChip label={MINUTES_STATUS[minutesStatus].label} tone={MINUTES_STATUS[minutesStatus].tone} />
            Members see the minutes once they are signed off.
          </p>
        ) : (
          <p className="text-[0.875rem] text-ink-3">Minutes are not published yet. They appear here once the chair signs them off.</p>
        )}
      </Section>

      {isCommitteeAdmin(profile.role) || profile.platform_role === "officer" || profile.sandbox_view === "officer" ? <HistorySection id={meeting.id} title={meeting.title} /> : null}
    </>
  );
}
