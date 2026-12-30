import { waitingMessages } from "@/lib/announcement-data";
import { reportDue, reportIsLate } from "@/lib/funding";
import { isOverdue } from "@/lib/requests";
import { OPEN_STATUSES } from "@/lib/outreach";
import "server-only";
import { jobTitle, missingJobs, roleKey, type Holder } from "@/content/duties";
import { attentionFrom, type AttentionFacts, type Need } from "@/lib/attention";
import type { AppSignal } from "@/components/layout/launcher";
import { asStatus, needsAnswer } from "@/lib/meetings/lifecycle";
import { rhythmOf, type RhythmRow } from "@/lib/meetings/rhythm";
import { currentCycle } from "@/lib/awareness/load";
import { daysTo, dayTime, plural, shortDate } from "@/lib/dates";
import { getShellData } from "@/lib/shell";
import { semesterStage } from "@/lib/semester";
import { isFalling, kindWords, needsCall } from "@/lib/taking-part";
import { myStanding, peopleStanding, standingCounts } from "@/lib/taking-part-data";
import { standingOf, type StandingRow } from "@/lib/standing";
import { createClient } from "@/lib/supabase/server";
import type { MemberSemesterStats } from "@/lib/types";

type Rows<T> = PromiseLike<{ data: unknown; error: unknown }> & { __t?: T };
/** A home with one missing card is better than no home: a failed read is an empty list. */
async function rows<T>(q: Rows<T>): Promise<T[]> {
  try {
    const { data, error } = await q;
    if (error) console.error("home: a read failed", error);
    return error || !Array.isArray(data) ? [] : (data as T[]);
  } catch (e) {
    console.error("home: a read failed", e);
    return [];
  }
}

export interface MonthPoint {
  month: string;
  minutes_claimed: number;
  logs: number;
  meetings_held: number;
  attendance_present: number;
  attendance_expected: number;
}
export async function monthsFor(committeeId: string | null, months = 6) {
  const supabase = await createClient();
  return rows<MonthPoint>(supabase.rpc("programme_months", { p_committee: committeeId, p_months: months }));
}
export async function standings() {
  const supabase = await createClient();
  const list = await rows<StandingRow>(supabase.rpc("committee_standing"));
  return list.map((row) => ({ row, standing: standingOf(row) }));
}

export interface MyLog {
  id: string;
  title: string;
  date: string;
  category: string;
  minutes: number;
  stage: string;
  hasEvidence: boolean;
  /** They wrote it, rather than being added to a team log. */
  mine: boolean;
  /** The register it came from. Null when they wrote it themselves. */
  source: "meeting" | "rep_meeting" | "event" | "visit" | "activity" | null;
}

/** Which of these logs have a photo or file, wherever it was stored. */
export async function evidencedLogs(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const supabase = await createClient();
  // The register is the evidence for a meeting, and one photo covers everyone on a team activity.
  const parts: string[][] = [];
  for (let i = 0; i < ids.length; i += 1000) parts.push(ids.slice(i, i + 1000));
  const found = await Promise.all(parts.map((p) => rows<string>(supabase.rpc("evidenced_logs", { p_logs: p }))));
  return new Set(found.flat());
}

/** The files behind each log, ready to open. Logs with none are left out. */
export async function evidenceFiles(ids: string[]) {
  const found = new Map<string, { id: string; href: string; name: string; image: boolean }[]>();
  if (!ids.length) return found;
  const supabase = await createClient();
  // Logs from the same register share their photos, whoever added them.
  type Sourced = { id: string; source_type: string | null; source_id: string | null };
  const asked = (await rows<Sourced>(supabase.from("activities").select("id, source_type, source_id").in("id", ids))).filter((l) => l.source_id && !["meeting", "rep_meeting"].includes(l.source_type!));
  const kin = asked.length ? await rows<Sourced>(supabase.from("activities").select("id, source_type, source_id").in("source_id", [...new Set(asked.map((l) => l.source_id!))])) : [];
  const logsFor = new Map<string, string[]>(ids.map((id) => [id, [id]]));
  for (const l of asked) logsFor.set(l.id, [...new Set([l.id, ...(l.source_type === "activity" ? [l.source_id!] : []), ...kin.filter((k) => k.source_id === l.source_id).map((k) => k.id)])]);
  const all = [...new Set([...logsFor.values()].flat())];
  const [media, docs] = await Promise.all([
    rows<{ id: string; activity_id: string; mime_type: string | null }>(supabase.from("activity_media").select("id, activity_id, mime_type").in("activity_id", all)),
    rows<{ id: string; entity_id: string; name: string; mime: string }>(supabase.from("documents").select("id, entity_id, name, mime").eq("entity_type", "activity").is("deleted_at", null).in("entity_id", all)),
  ]);
  const add = (log: string, file: { id: string; href: string; name: string; image: boolean }) => {
    for (const [id, from] of logsFor) if (from.includes(log)) found.set(id, [...(found.get(id) ?? []), file]);
  };
  for (const m of media) add(m.activity_id, { id: m.id, href: `/api/library/evidence/${m.id}`, name: "Evidence", image: Boolean(m.mime_type?.startsWith("image/")) });
  for (const d of docs) add(d.entity_id, { id: d.id, href: `/api/documents/${d.id}`, name: d.name, image: d.mime.startsWith("image/") });
  return found;
}

/** The signed-in person's own logs, newest first, with whether each has evidence. */
export async function myLogs(profileId: string): Promise<MyLog[]> {
  const supabase = await createClient();
  type Row = { claimed_minutes: number | null; submitted_minutes: number | null; activities: { id: string; title: string; date: string; category: string; lifecycle_status: string | null; created_by: string; source_type: MyLog["source"] } | null };
  const list = await rows<Row>(supabase.from("activity_participants").select("claimed_minutes, submitted_minutes, activities(id, title, date, category, lifecycle_status, created_by, source_type)").eq("member_id", profileId));
  const evidenced = await evidencedLogs(list.flatMap((r) => (r.activities ? [r.activities.id] : [])));
  return list
    .flatMap((r) => (r.activities ? [{ id: r.activities.id, title: r.activities.title, date: r.activities.date, category: r.activities.category, minutes: Number(r.claimed_minutes ?? r.submitted_minutes ?? 0), stage: r.activities.lifecycle_status ?? "logged", hasEvidence: evidenced.has(r.activities.id), mine: r.activities.created_by === profileId, source: r.activities.source_type }] : []))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Events that are over with nobody marked yet, from the last 30 days. */
const eventsToMark = (supabase: Awaited<ReturnType<typeof createClient>>, committeeId: string) =>
  supabase.from("events").select("id, title, starts_at").eq("committee_id", committeeId).eq("published", true).neq("status", "cancelled").is("register_done_at", null)
    .lt("starts_at", new Date(Date.now() - 2 * 3_600_000).toISOString()).gt("starts_at", new Date(Date.now() - 30 * 86_400_000).toISOString()).order("starts_at").limit(3);

export interface UpNext {
  id: string;
  title: string;
  at: string;
  kind: "Meeting" | "Event";
  answer: string | null;
  href: string;
}

export async function loadHome() {
  const { profile, viewer, apps, badges } = await getShellData();
  if (!profile) return null;
  const supabase = await createClient();
  const committeeId = profile.committee_id;
  const now = new Date().toISOString();
  const none = Promise.resolve([] as never[]);

  type Meeting = { id: string; title: string; scheduled_at: string; status: string };
  type Invite = { rsvp: string; meetings: Meeting | null };
  type Mine = Meeting & { ends_at: string | null; chair_id: string | null; secretary_id: string | null; meeting_minutes: { status: string } | { status: string }[] | null };
  const soon = new Date(Date.now() + 10 * 60_000).toISOString();
  const [[unsettled, unwritten, meetingDay, rhythm], [stats, committee, logs, open, came, invites, plans, cycle, rsvps, held, minutes, requests, toSend, receipts, standing, months, follow]] = await Promise.all([Promise.all([
    viewer.active && committeeId ? rows<Mine>(supabase.from("meetings").select("id, title, scheduled_at, ends_at, status, chair_id, secretary_id").eq("committee_id", committeeId).in("status", ["scheduled", "open"]).lte("scheduled_at", soon).order("scheduled_at")) : none,
    viewer.active && !viewer.admin ? rows<Mine>(supabase.from("meetings").select("id, title, scheduled_at, status, meeting_minutes(status)").eq("secretary_id", profile.id).eq("status", "completed").order("scheduled_at", { ascending: false }).limit(12)) : none,
    viewer.admin && committeeId ? rows<{ committee_id: string }>(supabase.from("committee_meeting_plans").select("committee_id").eq("committee_id", committeeId)) : none,
    viewer.officer ? rows<RhythmRow>(supabase.rpc("meeting_rhythm")) : none,
  ]), Promise.all([
    rows<MemberSemesterStats>(supabase.from("member_semester_stats").select("*").eq("committee_id", committeeId)),
    rows<{ name: string; semester_start: string; semester_end: string }>(supabase.from("committees").select("name, semester_start, semester_end").eq("id", committeeId).limit(1)),
    viewer.officer ? none : myLogs(profile.id),
    viewer.active ? rows<Meeting>(supabase.from("meetings").select("id, title, scheduled_at, status").eq("committee_id", committeeId).in("status", ["open", "live"])) : none,
    rows<{ meeting_id: string }>(supabase.from("attendance").select("meeting_id").eq("member_id", profile.id).eq("status", "present").order("marked_at", { ascending: false }).limit(20)),
    rows<Invite>(supabase.from("meeting_participants").select("rsvp, meetings!inner(id, title, scheduled_at, status)").eq("profile_id", profile.id).eq("meetings.status", "scheduled").gte("meetings.scheduled_at", now)),
    rows<{ id: string; title: string; target_date: string }>(supabase.from("planning_items").select("id, title, target_date").eq("owner_id", profile.id).in("status", ["planned", "scheduled", "active"]).not("target_date", "is", null)),
    currentCycle(supabase).catch(() => null),
    rows<{ events: { id: string; title: string; starts_at: string; status: string } | null }>(supabase.from("event_rsvps").select("events!inner(id, title, starts_at, status)").eq("profile_id", profile.id).eq("status", "going").gte("events.starts_at", now)),
    viewer.admin ? rows<Meeting>(supabase.from("meetings").select("id, title, scheduled_at, status").eq("committee_id", committeeId).eq("status", "completed").order("scheduled_at", { ascending: false }).limit(12)) : none,
    viewer.admin ? rows<{ meeting_id: string; status: string; prepared_by: string | null }>(supabase.from("meeting_minutes").select("meeting_id, status, prepared_by, meetings!inner(committee_id)").eq("meetings.committee_id", committeeId)) : none,
    viewer.admin ? rows<{ id: string }>(supabase.from("membership_requests").select("id").eq("committee_id", committeeId).eq("status", "pending")) : none,
    viewer.admin ? rows<{ id: string }>(supabase.from("activities").select("id").eq("committee_id", committeeId).in("lifecycle_status", ["logged", "exported"])) : none,
    viewer.admin || viewer.treasurer ? rows<{ id: string; entry_type: string; amount: number; currency: string; receipt_path: string | null; funding_id: string | null; funding_line_id: string | null }>(supabase.from("finance_entries").select("id, funding_id, funding_line_id, entry_type, amount, currency, receipt_path").eq("committee_id", committeeId)) : none,
    viewer.admin || viewer.officer ? standings() : none,
    viewer.officer ? monthsFor(null) : committeeId ? monthsFor(committeeId) : none,
    viewer.active ? rows<{ next_on: string }>(supabase.from("outreach_contacts").select("next_on").eq("assigned_to", profile.id).in("status", OPEN_STATUSES).lte("next_on", now.slice(0, 10))) : none,
  ])]);
  const runs = unsettled.filter((m) => viewer.admin || m.chair_id === profile.id || m.secretary_id === profile.id);
  const written = (m: Mine) => [m.meeting_minutes].flat().some((x) => x && ["submitted", "published"].includes(x.status));

  const receiptIds = receipts.filter((r) => r.entry_type === "out" && !(r.funding_id && !r.funding_line_id) && !r.receipt_path).map((r) => r.id);
  const [receiptDocs, reports, myEntries] = await Promise.all([
    receiptIds.length ? rows<{ entity_id: string }>(supabase.from("documents").select("entity_id").eq("entity_type", "finance_entry").in("entity_id", receiptIds)) : none,
    cycle && (viewer.admin || viewer.officer)
      ? rows<{ id: string; committee_id: string; status: string; submitted_at: string | null; deadline_override: string | null; internal_status: string | null; prepared_by: string | null; committees: { name: string } | null }>(supabase.from("awareness_reports").select("id, committee_id, status, submitted_at, deadline_override, internal_status, prepared_by, committees(name)").eq("cycle_id", cycle.id))
      : none,
    cycle && viewer.active ? rows<{ id: string }>(supabase.from("awareness_entries").select("id").eq("cycle_id", cycle.id).eq("author_id", profile.id)) : none,
  ]);

  const mine = stats.find((s) => s.member_id === profile.id) ?? null;
  const attended = new Set(came.map((c) => c.meeting_id));
  const withMinutes = new Map(minutes.map((m) => [m.meeting_id, m.status]));
  const iWrote = new Set(minutes.filter((m) => m.prepared_by === profile.id).map((m) => m.meeting_id));
  const ourReport = reports.find((r) => r.committee_id === committeeId);
  const shortName = (n: string) => n.replace(/ Student Committee$/, "");
  const withoutReceipt = receiptIds.filter((id) => !receiptDocs.some((d) => d.entity_id === id)).length;
  const today = Date.now();
  const active = standing.filter((s) => s.standing.key !== "not_started");

  const term = committee[0];
  const unmarked = viewer.admin && committeeId ? await rows<{ id: string; title: string; starts_at: string }>(eventsToMark(supabase, committeeId)) : [];
  const myForms = viewer.officer ? [] : await rows<{ id: string; status: "returned" | "signed" }>(supabase.from("service_forms").select("id, status").eq("member_id", profile.id).in("status", ["returned", "signed"]).order("sent_at").limit(3));
  const { data: closed } = viewer.admin && committeeId ? await supabase.from("committee_semesters").select("starts_on, ends_on, reopened_at").eq("committee_id", committeeId) : { data: [] };
  const semester = viewer.admin && term?.semester_start && term.semester_end ? semesterStage(term, closed ?? [], now.slice(0, 10)) : null;

  type Award = { cycle_id: string; profile_id: string | null; committee_id: string; choice: string | null; part: string };
  const seesMoney = viewer.admin || viewer.treasurer;
  const [awards, askedOfficers, rewards, ourFunding, budgets, issuesWaiting, messages] = await Promise.all([
    rows<Award>(supabase.from("prize_awards").select("cycle_id, profile_id, committee_id, choice, part").eq("status", "named")),
    viewer.officer ? rows<{ id: string; kind: string; urgent: boolean; first_reply_at: string | null; created_at: string }>(supabase.from("officer_requests").select("id, kind, urgent, first_reply_at, created_at").eq("status", "open")) : none,
    viewer.officer ? rows<{ id: string }>(supabase.from("reward_claims").select("id").eq("status", "claimed")) : none,
    seesMoney && committeeId
      ? rows<{ id: string; title: string; status: "draft" | "question" | "approved" | "received"; programme_on: string }>(supabase.from("funding_requests").select("id, title, status, programme_on").eq("committee_id", committeeId).in("status", ["draft", "question", "approved", "received"]))
      : none,
    viewer.officer ? rows<{ status: string }>(supabase.from("funding_requests").select("status").in("status", ["sent", "reported"])) : none,
    viewer.officer ? none : rows<{ id: string; title: string }>(supabase.from("officer_requests").select("id, title").eq("committee_id", committeeId).eq("status", "waiting")),
    viewer.active ? rows<{ announcements: { id: string; title: string; ask: "coming" | "confirm" | "answer"; urgent: boolean; happens_at: string | null; reply_by: string | null } }>(waitingMessages(supabase, profile.id)) : none,
  ]);

  // A vice chair without admin rights still signs off what the chair wrote. The database only shows them what they may read.
  const isVice = viewer.active && !viewer.admin && profile.position === "vice_chair";
  type ToSign = { prepared_by: string | null; meetings: { id: string; title: string; chair_id: string | null } };
  const [people, chairWrote, viceReport] = await Promise.all([
    viewer.admin && committeeId ? rows<Holder & { id: string }>(supabase.from("profiles").select("id, role, position, platform_role").eq("committee_id", committeeId).eq("membership_status", "active").neq("platform_role", "officer")) : none,
    isVice && committeeId ? rows<ToSign>(supabase.from("meeting_minutes").select("prepared_by, meetings!inner(id, title, chair_id, committee_id)").eq("status", "submitted").eq("meetings.committee_id", committeeId).limit(10)) : none,
    isVice && cycle ? rows<{ prepared_by: string | null; deadline_override: string | null; status: string }>(supabase.from("awareness_reports").select("prepared_by, deadline_override, status").eq("cycle_id", cycle.id).eq("committee_id", committeeId).eq("internal_status", "chair_review").in("status", ["draft", "returned"])) : none,
  ]);
  const mayISign = await Promise.all(chairWrote.map(async (m) => Boolean((await supabase.rpc("can_sign_off_minutes", { p_meeting: m.meetings.id, p_preparer: m.prepared_by })).data)));
  const reportForVice = viceReport.find((r) => r.prepared_by !== profile.id);

  const [myPart, ourPeople, counts] = await Promise.all([
    viewer.active && !viewer.officer ? myStanding().catch(() => null) : null,
    viewer.admin && committeeId ? peopleStanding(committeeId).catch(() => null) : null,
    viewer.officer ? standingCounts().catch(() => null) : null,
  ]);
  const fallenIn = standing.filter((s) => counts?.get(s.row.committee_id)?.fallen);

  const facts: AttentionFacts = {
    missed: myPart && isFalling(myPart) ? { title: kindWords(myPart).title, reason: "See where you stand, say you're away, or ask for help." } : null,
    roleUnread: profile.orientation_completed_at && profile.role_read !== roleKey(profile) ? jobTitle(profile) : null,
    vice: isVice ? { minutes: chairWrote.filter((_, i) => mayISign[i]).map((m) => ({ id: m.meetings.id, title: m.meetings.title })), report: reportForVice ? { deadline: reportForVice.deadline_override ?? cycle?.deadline ?? null } : null } : undefined,
    myMeetings: {
      starting: runs.filter((m) => m.status === "scheduled" && !needsAnswer({ ...m, status: "scheduled" })),
      toConfirm: runs.filter((m) => needsAnswer({ ...m, status: asStatus(m.status) })).map((m) => ({ id: m.id, title: m.title, at: m.scheduled_at })),
      minutes: unwritten.filter((m) => !written(m)).slice(0, 3).map((m) => ({ id: m.id, title: m.title, at: m.scheduled_at })),
    },
    forms: { mine: myForms, toSign: badges.formsToSign ?? 0, toConfirm: badges.formsToConfirm ?? 0 },
    prizes: {
      choose: awards.filter((a) => a.profile_id === profile.id && !a.choice).length,
      name: profile.role === "chair" ? awards.filter((a) => a.committee_id === committeeId && a.part === "member" && !a.profile_id).length : 0,
    },
    openMeetings: viewer.officer ? [] : open.filter((m) => !attended.has(m.id) && !unsettled.some((u) => u.id === m.id && needsAnswer({ ...u, status: "open" }))),
    invites: viewer.officer ? [] : invites.flatMap((i) => (i.rsvp === "pending" && i.meetings ? [{ id: i.meetings.id, title: i.meetings.title, at: i.meetings.scheduled_at }] : [])).sort((a, b) => a.at.localeCompare(b.at)),
    myLogsWithoutEvidence: logs.filter((l) => !l.hasEvidence && ["draft", "logged"].includes(l.stage)).length,
    plans: plans.map((p) => ({ id: p.id, title: p.title, due: p.target_date })),
    followUps: { due: follow.length, overdue: follow.filter((p) => p.next_on < now.slice(0, 10)).length },
    orientationPending: !viewer.officer && !profile.orientation_completed_at,
    quizPending: !viewer.officer && !profile.academy_quiz_passed_at,
    awareness: cycle && !viewer.officer ? { title: cycle.title, deadline: cycle.deadline, myEntries: myEntries.length } : null,
    admin: viewer.admin
      ? {
          // An empty list is a failed read: the reader is on it themselves.
          missing: people.length ? missingJobs(people) : [],
          noMeetingDay: Boolean(committeeId) && !meetingDay.length,
          requests: requests.length,
          calls: (ourPeople ?? []).filter((p) => p.profile_id !== profile.id && needsCall(p)).map((p) => p.full_name),
          eventsToMark: unmarked.map((e) => ({ id: e.id, title: e.title, at: e.starts_at })),
          logsToSend: toSend.length,
          semester: semester === "over" || semester === "closed" ? semester : null,
          minutesOwed: held.filter((m) => !withMinutes.has(m.id) || ["draft", "returned"].includes(withMinutes.get(m.id)!)).slice(0, 3).map((m) => ({ id: m.id, title: m.title, at: m.scheduled_at })),
          minutesToSign: viewer.chair ? held.filter((m) => withMinutes.get(m.id) === "submitted" && !iWrote.has(m.id)).map((m) => ({ id: m.id, title: m.title })) : [],
          report: cycle ? { status: (ourReport?.status ?? "none") as "none", deadline: ourReport?.deadline_override ?? cycle.deadline, toSign: ourReport?.internal_status === "chair_review" && ourReport.prepared_by !== profile.id && (profile.role === "chair" || profile.position === "vice_chair") } : null,
        }
      : null,
    issuesWaiting,
    messages: messages.map((m) => m.announcements),
    funding: ourFunding.flatMap((r): NonNullable<AttentionFacts["funding"]> => {
      const day = now.slice(0, 10);
      if (r.status === "draft") return viewer.admin ? [{ id: r.id, title: r.title, step: "send" as const }] : [];
      if (r.status === "question") return [{ id: r.id, title: r.title, step: "question" as const }];
      if (r.status === "approved") return [{ id: r.id, title: r.title, step: "arrived" as const }];
      return r.programme_on <= day ? [{ id: r.id, title: r.title, step: "report" as const, due: reportDue(r), late: reportIsLate(r, day) }] : [];
    }),
    finance: viewer.treasurer || viewer.admin ? { withoutReceipt } : null,
    officer: viewer.officer
      ? {
          fallen: { members: fallenIn.reduce((n, s) => n + counts!.get(s.row.committee_id)!.fallen, 0), committees: fallenIn.map((s) => shortName(s.row.name)) },
          behind: rhythm.filter((r) => Number(r.members) && rhythmOf(r).key === "behind").map((r) => shortName(r.name)),
          waiting: reports.filter((r) => r.status === "submitted").map((r) => ({ id: r.id, committee: shortName(r.committees?.name ?? "A committee"), at: r.submitted_at })),
          late: reports.filter((r) => ["draft", "returned"].includes(r.status) && (r.deadline_override ?? cycle?.deadline) && new Date((r.deadline_override ?? cycle!.deadline)!).getTime() < today).map((r) => shortName(r.committees?.name ?? "")),
          quiet: active.filter((s) => s.standing.key === "quiet").map((s) => shortName(s.row.name)),
          requests: askedOfficers.filter((r) => r.kind !== "issue" || !isOverdue(r)).length,
          issues: { overdue: askedOfficers.filter((r) => r.kind === "issue" && isOverdue(r)).length, urgent: askedOfficers.filter((r) => r.kind === "issue" && isOverdue(r) && r.urgent).length },
          budgets: { decide: budgets.filter((r) => r.status === "sent").length, reports: budgets.filter((r) => r.status === "reported").length },
          rewards: rewards.length,
          prizes: awards.filter((a) => a.choice && a.profile_id !== profile.id).length,
          prizesIn: awards.find((a) => a.choice && a.profile_id !== profile.id)?.cycle_id,
        }
      : null,
  };
  const needs: Need[] = attentionFrom(facts);

  const upNext: UpNext[] = [
    ...(viewer.officer ? [] : invites).flatMap((i) => (i.meetings && i.rsvp !== "declined" ? [{ id: i.meetings.id, title: i.meetings.title, at: i.meetings.scheduled_at, kind: "Meeting" as const, answer: i.rsvp === "accepted" ? "You're going" : i.rsvp === "tentative" ? "Maybe" : "Not answered", href: `/meetings/${i.meetings.id}` }] : [])),
    ...rsvps.flatMap((r) => (r.events ? [{ id: r.events.id, title: r.events.title, at: r.events.starts_at, kind: "Event" as const, answer: "You're going", href: "/my-events" }] : [])),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const balance = receipts.length ? { currency: receipts[0]!.currency, value: receipts.filter((r) => r.currency === receipts[0]!.currency).reduce((n, r) => n + (r.entry_type === "in" ? 1 : -1) * Number(r.amount), 0) } : null;

  const signals: Partial<Record<string, AppSignal>> = {};
  const nextMeeting = upNext.find((u) => u.kind === "Meeting");
  const nextEvent = upNext.find((u) => u.kind === "Event");
  if (nextMeeting) signals.meetings = { text: `${nextMeeting.title}, ${dayTime(nextMeeting.at)}` };
  if (nextEvent) signals.events = { text: `${nextEvent.title}, ${shortDate(nextEvent.at)}` };
  if (logs[0]) signals.logbook = { text: `Last entry: ${logs[0].title}` };
  if (cycle?.deadline && daysTo(cycle.deadline) >= 0) signals.awareness = { text: `${cycle.title} closes ${shortDate(cycle.deadline)}`, tone: daysTo(cycle.deadline) <= 7 ? "warn" : undefined };
  if (balance) signals.finance = { text: `Balance ${balance.currency} ${balance.value.toLocaleString("en-GB", { minimumFractionDigits: 2 })}` };
  if (viewer.officer && active.length) signals.officer = { text: `${plural(active.length, "committee")} active this semester` };

  return { profile, viewer, apps, stats: mine, team: viewer.admin ? stats : [], people: ourPeople ?? [], committee: committee[0] ?? null, logs, needs, upNext, cycle, reports, standing: active, months, balance, signals };
}
