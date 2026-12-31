import { patternText } from "@/lib/meetings/regular";
import { optionText } from "@/lib/awareness/prizes";
import { rewardTitle } from "@/lib/rewards";
import { dayTime, hours, longDate, plural } from "@/lib/dates";
import { STAGE } from "@/lib/log-stages";

/**
 * Turns audit rows into sentences people can read. Pure: no database, so every
 * wording is covered by audit-text.test.ts. Only fields named in FIELDS are ever
 * shown; anything else that changed is reported as "Other details changed", so a
 * new column can never leak its contents onto the page by accident.
 */

export interface AuditRow {
  id: string;
  created_at: string;
  actor_id: string | null;
  committee_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  parent_type: string | null;
  parent_id: string | null;
  subject_id: string | null;
  meta: Record<string, unknown> | null;
}

export interface Person {
  name: string;
  officer: boolean;
}
export type People = ReadonlyMap<string, Person>;

export type AuditTone = "pos" | "neg" | "warn" | "brand";

export interface AuditLine {
  id: string;
  at: string;
  actor: string;
  officer: boolean;
  /** "scheduled a meeting": follows the actor's name. */
  did: string;
  /** What it was done to: a log's title, a member's name. */
  record: string | null;
  /** Before and after, and the smaller things done in the same go. */
  details: string[];
  tone: AuditTone;
  area: AreaKey;
  committeeId: string | null;
}

/* ── Areas ─────────────────────────────────────────────────────────────── */

export const AREAS = {
  logbook: { label: "Logbook", types: ["activities", "activity_participants", "activity_media", "certificates", "service_form", "service_people"] },
  meetings: { label: "Meetings", types: ["meetings", "meeting", "meeting_minutes", "meeting_participants", "meeting_resolutions", "attendance", "rep_meeting", "meeting_plan"] },
  members: { label: "Members", types: ["profiles", "profile", "membership_requests", "committee_roster", "committee_invites", "officer_invites", "reward", "taking_part"] },
  awareness: { label: "Awareness Month", types: ["awareness_reports", "awareness_report", "awareness_report_versions", "awareness_cycles", "awareness_programme", "awareness_entries", "awareness_entry", "awareness_entry_members", "awareness_judging", "prize_award"] },
  money: { label: "Money", types: ["finance_entries", "funding_request", "funding_pot"] },
  documents: { label: "Documents", types: ["documents", "document", "committee_assets"] },
  plans: { label: "Events and plans", types: ["events", "announcements", "planning_items"] },
  outreach: { label: "Outreach", types: ["outreach_visits", "outreach_contacts", "outreach", "saved_links"] },
  committee: { label: "Committee", types: ["committees", "committee", "committee_semesters", "officer_request"] },
  audit: { label: "Exports", types: ["audit", "report_pack"] },
  notices: { label: "Notices sent", types: ["notification"] },
} as const;
export type AreaKey = keyof typeof AREAS;

const AREA_OF = new Map<string, AreaKey>(Object.entries(AREAS).flatMap(([key, a]) => a.types.map((t) => [t, key as AreaKey] as const)));
export const areaOf = (entityType: string): AreaKey => AREA_OF.get(entityType) ?? "committee";

/* ── Fields ────────────────────────────────────────────────────────────── */

type Kind = "text" | "long" | "minutes" | "date" | "time" | "person" | "stage" | "yesno" | "number" | "role" | "position" | "word";
const FIELDS: Record<string, [label: string, kind: Kind]> = {
  title: ["Title", "text"],
  name: ["Name", "text"],
  full_name: ["Name", "text"],
  date: ["Date", "date"],
  category: ["Category", "word"],
  location: ["Place", "text"],
  duration_minutes: ["Time spent", "minutes"],
  claimed_minutes: ["Hours claimed", "minutes"],
  lifecycle_status: ["Stage", "stage"],
  sent_without_evidence_reason: ["Why there is no evidence", "text"],
  reopen_reason: ["Reason", "text"],
  scheduled_at: ["Starts", "time"],
  starts_at: ["Starts", "time"],
  ends_at: ["Ends", "time"],
  chair_id: ["Chairing", "person"],
  secretary_id: ["Writing the minutes", "person"],
  owner_id: ["Owner", "person"],
  target_date: ["Due", "date"],
  visibility: ["Who can see it", "word"],
  cancelled_reason: ["Reason", "text"],
  return_note: ["Note", "text"],
  officer_notes: ["Note", "text"],
  chair_review_note: ["Chair's note", "text"],
  correction_reason: ["Reason", "text"],
  withdrawn_reason: ["Reason", "text"],
  visited_on: ["Day of the visit", "date"],
  place: ["Place", "text"],
  follow_up: ["Follow-up", "word"],
  next_on: ["Next step", "date"],
  assigned_to: ["Following up", "person"],
  amount: ["Amount", "number"],
  currency: ["Currency", "text"],
  entry_type: ["Money", "word"],
  campaign: ["Project", "text"],
  note: ["What it was for", "text"],
  local_currency: ["Paid in", "text"],
  local_amount: ["Amount paid", "number"],
  rate: ["Exchange rate", "text"],
  role: ["Role", "role"],
  position: ["Position", "position"],
  platform_role: ["Programme role", "role"],
  deadline: ["Deadline", "time"],
  deadline_override: ["Deadline for this committee", "time"],
  starts_on: ["Starts", "date"],
  emailed_at: ["Invitation emailed", "time"],
  ends_on: ["Ends", "date"],
  semester_start: ["Semester starts", "date"],
  semester_end: ["Semester ends", "date"],
  published: ["Published", "yesno"],
  is_public: ["Listed on the public site", "yesno"],
  downloadable: ["Can be downloaded", "yesno"],
  description: ["Description", "long"],
  summary: ["Summary", "long"],
  body: ["Text", "long"],
  structured_minutes: ["The minutes", "long"],
  agenda_items: ["Agenda", "long"],
  lessons: ["Lessons", "long"],
};
/** Changes that only restate the sentence itself, or are SCOS keeping its own notes. */
const QUIET = new Set([
  "status", "membership_status", "internal_status", "approved_at", "approved_by", "submitted_at", "published_at", "prepared_by", "version", "reviewed_at", "reviewed_by", "submitted_to_iou_at", "exported_at", "opened_at",
  "closed_at", "session_expires_at", "cancelled_at", "chair_approved_by", "chair_approved_at", "pdf_document_id", "accepted_at", "claimed_at", "claimed_by", "emailed_by", "marked_at", "marked_via", "source", "recorded_by", "corrected_at",
  "responded_at", "rsvp", "deleted_at", "reminder_sent_at", "minutes_reminder_sent_at", "due_reminded_on", "source_type", "source_id", "register_done_at", "register_done_by", "register_asked", "plan_date", "did_not_happen", "funding_id", "funding_line_id", "actions_synced_at", "synced_from_minutes_at", "receipt_path", "committee_id", "confirmed", "approved_minutes", "attendance_mode", "withdrawn_at", "withdrawn_by", "details",
]);

const REMINDERS = new Set(["register_asked", "reminder_sent_at", "minutes_reminder_sent_at", "due_reminded_on"]);

const ROLE: Record<string, string> = { chair: "Chair", secretary: "Secretary", member: "Member", officer: "IOU officer" };
const POSITION: Record<string, string> = { none: "None", vice_chair: "Vice chair", assistant_secretary: "Assistant secretary", treasurer: "Treasurer", assistant_treasurer: "Assistant treasurer", outreach: "Outreach", events: "Events", it: "IT" };

const words = (v: string) => {
  const s = v.replaceAll("_", " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const clip = (s: string, max = 160) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

function show(kind: Kind, v: unknown, people: People): string {
  if (v === null || v === undefined || v === "") return "nothing";
  const s = typeof v === "string" ? v : typeof v === "object" ? "" : String(v);
  switch (kind) {
    case "minutes":
      return `${hours(Number(v))} h`;
    case "date":
      return longDate(s);
    case "time":
      return dayTime(s);
    case "person":
      return people.get(s)?.name ?? "someone else";
    case "stage":
      return STAGE[s]?.label ?? words(s);
    case "yesno":
      return v ? "yes" : "no";
    case "role":
      return ROLE[s] ?? words(s);
    case "position":
      return POSITION[s] ?? words(s);
    case "number":
      return Number(v).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case "word":
      return words(s);
    default:
      return clip(s);
  }
}

type Changes = Record<string, { from: unknown; to: unknown }>;
const changesOf = (row: AuditRow) => (row.meta?.changes ?? {}) as Changes;
const beforeOf = (row: AuditRow) => (row.meta?.before ?? {}) as Record<string, unknown>;
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const NOTES = new Set(["return_note", "officer_notes", "chair_review_note", "cancelled_reason", "correction_reason", "withdrawn_reason"]);

function changeDetails(row: AuditRow, people: People): string[] {
  const out: string[] = [];
  let other = false;
  for (const [key, c] of Object.entries(changesOf(row))) {
    if (QUIET.has(key)) continue;
    const field = FIELDS[key];
    if (!field) {
      other = true;
      continue;
    }
    const [label, kind] = field;
    if (kind === "long") out.push(`${label} rewritten`);
    else if (NOTES.has(key)) {
      if (text(c.to)) out.push(`${label}: ${clip(String(c.to), 400)}`);
    } else out.push(`${label}: ${show(kind, c.from, people)} → ${show(kind, c.to, people)}`);
  }
  if (other) out.push("Other details changed");
  return out;
}

/** People whose names a row needs: who did it, whose it is, and anyone named in a change. */
export function peopleIn(rows: AuditRow[]): string[] {
  const ids = new Set<string>();
  for (const r of rows) {
    if (r.actor_id) ids.add(r.actor_id);
    if (r.subject_id) ids.add(r.subject_id);
    if (typeof r.meta?.owner_id === "string") ids.add(r.meta.owner_id);
    for (const [key, c] of Object.entries(changesOf(r))) {
      if (FIELDS[key]?.[1] !== "person") continue;
      for (const v of [c.from, c.to]) if (typeof v === "string") ids.add(v);
    }
  }
  return [...ids];
}

/* ── Sentences ─────────────────────────────────────────────────────────── */

type Said = { did: string; record?: string | null; details?: string[]; tone?: AuditTone; bare?: boolean };
type Ctx = { title: string | null; who: string | null; row: AuditRow; self: boolean; people: People };

const CREATE: Record<string, (c: Ctx) => Said> = {
  activities: ({ title }) => ({ did: "logged", record: title }),
  activity_participants: ({ who }) => ({ did: "added a person to a log:", record: who }),
  activity_media: ({ title }) => ({ did: "added evidence to", record: title, tone: "pos" }),
  certificates: ({ who, self }) => (self ? { did: "was issued a certificate", tone: "pos" } : { did: "issued a certificate to", record: who, tone: "pos" }),
  attendance: ({ who, title, self }) => (self ? { did: "checked in to", record: title, tone: "pos" } : { did: "recorded attendance for", record: who }),
  meetings: ({ title }) => ({ did: "scheduled a meeting:", record: title }),
  meeting_participants: ({ who }) => ({ did: "invited", record: who }),
  meeting_minutes: ({ title }) => ({ did: "started the minutes for", record: title }),
  meeting_resolutions: ({ title }) => ({ did: "filed a decision from", record: title }),
  finance_entries: ({ title, row }) => ({
    did: "added to the ledger:",
    record: title,
    details: row.meta?.amount ? [`${row.meta.entry_type === "in" ? "Money in" : "Money out"}: ${show("number", row.meta.amount, new Map())} ${String(row.meta.currency ?? "")}`.trim()] : [],
  }),
  awareness_reports: ({ title }) => ({ did: "started the report for", record: title }),
  awareness_report_versions: ({ title }) => ({ did: "filed a copy of the report for", record: title }),
  awareness_cycles: ({ title }) => ({ did: "opened", record: title }),
  awareness_entries: ({ title }) => ({ did: "added Awareness evidence:", record: title }),
  awareness_entry_members: ({ who, title }) => ({ did: `credited ${who ?? "someone"} in`, record: title }),
  membership_requests: ({ who, self }) => (self ? { did: "asked to join", record: null } : { did: "recorded a request to join from", record: who }),
  committee_roster: ({ title }) => ({ did: "added to the member list:", record: title }),
  committee_invites: ({ title }) => ({ did: "invited to the committee:", record: title }),
  officer_invites: ({ title }) => ({ did: "named as an SC Officer:", record: title }),
  documents: ({ title }) => ({ did: "added a file:", record: title }),
  committee_assets: ({ title }) => ({ did: "added to the archive:", record: title }),
  events: ({ title }) => ({ did: "created an event:", record: title }),
  announcements: ({ title }) => ({ did: "posted an announcement:", record: title }),
  planning_items: ({ title }) => ({ did: "added a plan:", record: title }),
  outreach_visits: ({ title }) => ({ did: "recorded a visit:", record: title }),
  outreach_contacts: ({ title }) => ({ did: "added a person met at", record: title }),
  saved_links: ({ title }) => ({ did: "saved a link:", record: title }),
  committees: ({ title }) => ({ did: "added a committee:", record: title }),
  committee_semesters: ({ title }) => ({ did: "closed the semester", record: title, tone: "warn" }),
};

/** What one of each is called, for "changed" and "deleted". */
const THING: Record<string, string> = {
  activities: "a log:", activity_participants: "someone's part in a log:", activity_media: "evidence on", attendance: "attendance for", meetings: "a meeting:", meeting_participants: "the invitation for",
  meeting_minutes: "the minutes for", meeting_resolutions: "a decision from", finance_entries: "a ledger entry:", awareness_reports: "the report for", awareness_report_versions: "a filed copy of", awareness_cycles: "an Awareness Month:",
  awareness_entries: "Awareness evidence:", awareness_entry_members: "the people credited in", membership_requests: "a request to join from", committee_roster: "the member list:", saved_links: "a saved link:", committee_invites: "an invitation:", officer_invites: "an officer invitation:",
  documents: "a file:", committee_assets: "an archive item:", events: "an event:", announcements: "an announcement:", planning_items: "a plan:", committees: "committee details:", committee_semesters: "a semester:", outreach_visits: "a visit:", outreach_contacts: "the details of a person met at", profiles: "the account of",
};
/** Tables whose rows are about a person, so the person is the record. */
const ABOUT_PERSON = new Set(["activity_participants", "attendance", "meeting_participants", "membership_requests", "profiles"]);

const STATUS: Record<string, Record<string, [did: string, tone?: AuditTone]>> = {
  meetings: {
    scheduled: ["published a meeting:"], open: ["opened check-in for", "pos"], live: ["started", "pos"], completed: ["closed", "pos"], cancelled: ["cancelled", "neg"],
  },
  meeting_minutes: {
    draft: ["reopened the minutes for", "warn"], submitted: ["asked for sign-off on the minutes for"], returned: ["sent back the minutes for", "warn"], published: ["signed off and published the minutes for", "pos"],
  },
  attendance: { present: ["marked present:", "pos"], absent: ["marked absent:", "warn"], excused: ["excused", "brand"] },
  awareness_reports: {
    draft: ["reopened the report for", "warn"], submitted: ["submitted the report for", "brand"], returned: ["returned for changes the report for", "warn"], accepted: ["accepted the report for", "pos"],
  },
  membership_requests: { approved: ["accepted the request to join from", "pos"], rejected: ["declined the request to join from", "neg"], pending: ["reopened the request to join from"] },
  planning_items: {
    idea: ["moved back to ideas:"], planned: ["marked as planned:"], scheduled: ["gave a date to"], active: ["started work on"], completed: ["finished", "pos"], cancelled: ["dropped", "neg"],
  },
  events: { draft: ["moved back to draft:", "warn"], scheduled: ["scheduled an event:"], live: ["started an event:", "pos"], completed: ["closed an event:", "pos"], cancelled: ["cancelled an event:", "neg"] },
};

const dollars = (row: AuditRow, key: string, label: string) => (row.meta?.[key] == null ? [] : [`${label}: USD ${show("number", row.meta[key], new Map())}`]);

const planDetails = (row: AuditRow) => (row.meta?.start_time ? [patternText(row.meta as unknown as Parameters<typeof patternText>[0])] : []);

const APP: Record<string, (c: Ctx) => Said> = {
  "document.download": ({ row }) => ({ did: "downloaded", record: text(row.meta?.name) }),
  "evidence.request": ({ who, title }) => ({ did: `asked ${who ?? "the member"} for evidence on`, record: title }),
  "export.semester_record": ({ row }) => ({ did: `made the semester record ${row.meta?.format === "xlsx" ? "spreadsheet" : "PDF"}` }),
  "document.upload": ({ row }) => ({ did: "added a file:", record: text(row.meta?.name) }),
  "document.delete": () => ({ did: "removed a file", tone: "warn" }),
  "export.awareness_report": ({ row }) => ({ did: row.entity_type === "awareness_programme" ? "exported the Awareness summary for every committee" : "downloaded the Awareness report" }),
  "judging.setup": ({ row, title }) => ({ did: "set the places and closing day for judging", record: title, details: [row.meta?.winners ? `Top places: ${Number(row.meta.winners)}` : "", row.meta?.closes_at ? `Closes: ${show("time", row.meta.closes_at, new Map())}` : ""].filter(Boolean) }),
  "judging.criteria": ({ title }) => ({ did: "changed the judging criteria for", record: title }),
  "judging.judge_added": ({ row }) => ({ did: "added a judge:", record: text(row.meta?.judge) }),
  "judging.judge_removed": ({ row }) => ({ did: "removed a judge:", record: text(row.meta?.judge), tone: "warn", details: reason(row) }),
  "judging.link_renewed": ({ row }) => ({ did: "made a new link for a judge:", record: text(row.meta?.judge) }),
  "judging.opened": ({ title }) => ({ did: "opened judging for", record: title, tone: "pos" }),
  "judging.closed": ({ title }) => ({ did: "closed judging for", record: title }),
  "judging.reopened": ({ row, title }) => ({ did: "reopened judging for", record: title, tone: "warn", details: reason(row) }),
  "judging.published": ({ title }) => ({ did: "published the results of", record: title, tone: "pos" }),
  "judging.taken_back": ({ row, title }) => ({ did: "took back the results of", record: title, tone: "warn", details: reason(row) }),
  "judging.scored": ({ row }) => ({ did: "recorded a full set of scores for", record: text(row.meta?.committee), details: text(row.meta?.judge) ? [`Judge: ${String(row.meta!.judge)}`] : [] }),
  "judging.score_changed": ({ row }) => ({
    did: "changed a judge's score for",
    record: text(row.meta?.committee),
    tone: "warn",
    details: [`${String(row.meta?.criterion ?? "Score")}: ${String(row.meta?.from ?? "")} → ${String(row.meta?.to ?? "")}`, `Judge: ${String(row.meta?.judge ?? "")}`, ...reason(row)],
  }),
  "judging.tie_settled": ({ row }) => ({ did: "settled a tie in favour of", record: text(row.meta?.committee) }),
  "request.sent": ({ row }) => ({ did: "sent the SC Officers a request:", record: text(row.meta?.title) ?? "a student's issue" }),
  "request.withdrawn": () => ({ did: "took back a request to the SC Officers" }),
  "request.approved": ({ row }) => ({ did: "approved the request", record: text(row.meta?.title), tone: "pos" }),
  "request.declined": ({ row }) => ({ did: "declined the request", record: text(row.meta?.title), tone: "warn" }),
  "request.answered": ({ row }) => ({ did: "answered", record: text(row.meta?.title) ?? "a student's issue" }),
  "issue.taken": ({ row, people }) => ({ did: `gave a student's issue to ${people.get(String(row.meta?.owner_id))?.name ?? "an officer"}` }),
  "issue.open": () => ({ did: "reopened a student's issue", tone: "warn" }),
  "issue.looking": () => ({ did: "moved a student's issue to being looked at" }),
  "issue.waiting": () => ({ did: "asked the committee about a student's issue" }),
  "issue.solved": () => ({ did: "marked a student's issue as solved", tone: "pos" }),
  "announcement.remind": ({ row }) => ({ did: `reminded ${typeof row.meta?.people === "number" ? `${row.meta.people} ${row.meta.people === 1 ? "person" : "people"}` : "people"} about`, record: text(row.meta?.title) }),
  "finance.removed": ({ row }) => ({ did: "gave the reason for taking out the ledger entry", record: text(row.meta?.title), tone: "warn", details: [...dollars(row, "amount", "Amount"), `Reason: ${text(row.meta?.reason)}`] }),
  "funding.sent": ({ row }) => ({ did: "asked for funding for", record: text(row.meta?.title), details: dollars(row, "amount", "Asked") }),
  "funding.withdrawn": ({ row }) => ({ did: "took back the funding request for", record: text(row.meta?.title) }),
  "funding.question": ({ row }) => ({ did: "asked a question about the budget for", record: text(row.meta?.title) }),
  "funding.approved": ({ row }) => ({ did: "approved funding for", record: text(row.meta?.title), tone: "pos", details: [...dollars(row, "asked", "Asked"), ...dollars(row, "amount", "Approved")] }),
  "funding.declined": ({ row }) => ({ did: "declined funding for", record: text(row.meta?.title), tone: "warn", details: dollars(row, "asked", "Asked") }),
  "funding.reopen": ({ row }) => ({ did: "reopened the funding decision for", record: text(row.meta?.title), tone: "warn" }),
  "funding.received": ({ row }) => ({ did: "confirmed that funding arrived for", record: text(row.meta?.title), tone: "pos", details: dollars(row, "amount", "Received") }),
  "funding.reported": ({ row }) => ({ did: "sent the funding report for", record: text(row.meta?.title) }),
  "funding.report_returned": ({ row }) => ({ did: "sent back the funding report for", record: text(row.meta?.title), tone: "warn" }),
  "funding.closed": ({ row }) => ({ did: "accepted the funding report for", record: text(row.meta?.title), tone: "pos" }),
  "funding.pot": ({ row }) => ({ did: "set the funds available for", record: text(row.meta?.title), details: dollars(row, "amount", "Available") }),
  "service_form.send": ({ row }) => ({ did: "sent a supervisor form for signing", record: text(row.meta?.title), details: [`Hours: ${hours(Number(row.meta?.minutes ?? 0))}`] }),
  "service_form.sign": ({ row }) => ({ did: "signed the supervisor form of", record: text(row.meta?.title), details: [`Hours: ${hours(Number(row.meta?.minutes ?? 0))}`], tone: "pos" }),
  "service_form.sign_outside": ({ row }) => ({ did: "recorded an outside supervisor's signature for", record: text(row.meta?.title), details: [`Hours: ${hours(Number(row.meta?.minutes ?? 0))}`], tone: "pos" }),
  "service_form.return": ({ row }) => ({ did: "sent back the supervisor form of", record: text(row.meta?.title), details: [`Reason: ${text(row.meta?.reason)}`], tone: "warn" }),
  "service_form.unsign": ({ row }) => ({ did: "took back their signature on the form of", record: text(row.meta?.title), details: [`Reason: ${text(row.meta?.reason)}`], tone: "warn" }),
  "service_form.withdrawn": ({ row }) => ({ did: "took back a supervisor form", record: text(row.meta?.title) }),
  "service_form.uploaded": ({ row }) => ({ did: "said they uploaded their form to IOU", record: text(row.meta?.title) }),
  "service_form.not_uploaded": ({ row }) => ({ did: "said their form isn't uploaded after all", record: text(row.meta?.title) }),
  "service_form.accepted": ({ row }) => ({ did: "said IOU approved their form", record: text(row.meta?.title), tone: "pos" }),
  "service_form.declined": ({ row }) => ({ did: "said IOU didn't approve their form", record: text(row.meta?.title), details: [`Reason: ${text(row.meta?.reason)}`], tone: "warn" }),
  "service_form.confirm": ({ row }) => ({ did: "confirmed IOU's approval for", record: text(row.meta?.title), details: [`Hours: ${hours(Number(row.meta?.minutes ?? 0))}`], tone: "pos" }),
  "rep_meeting.planned": ({ row }) => ({ did: "planned", record: text(row.meta?.title) }),
  "rep_meeting.changed": ({ row }) => ({ did: "changed the meeting", record: text(row.meta?.title), details: [`Starts: ${show("time", row.meta?.starts_at, new Map())}`] }),
  "rep_meeting.open": ({ row }) => ({ did: "opened check-in for", record: text(row.meta?.title) }),
  "rep_meeting.close": ({ row }) => ({ did: "closed check-in for", record: text(row.meta?.title) }),
  "rep_meeting.cancel": ({ row }) => ({ did: "removed the meeting", record: text(row.meta?.title), tone: "warn" }),
  "reward.item_confirmed": ({ row, who }) => ({ did: `confirmed “${CHECK[String(row.meta?.item)] ?? "an item"}” for`, record: who, tone: "pos" }),
  "reward.item_cleared": ({ row, who }) => ({ did: `took back “${CHECK[String(row.meta?.item)] ?? "an item"}” for`, record: who, tone: "warn" }),
  "reward.claimed": ({ row }) => ({ did: "asked for", record: rewardTitle(String(row.meta?.reward)) }),
  "reward.confirmed": ({ row }) => ({ did: "confirmed the reward of", record: text(row.meta?.person), tone: "pos", details: [rewardTitle(String(row.meta?.reward))] }),
  "reward.declined": ({ row }) => ({ did: "declined the reward of", record: text(row.meta?.person), tone: "warn", details: [rewardTitle(String(row.meta?.reward)), ...reason(row)] }),
  "reward.sent": ({ row }) => ({ did: "sent to IOU the reward of", record: text(row.meta?.person), details: [rewardTitle(String(row.meta?.reward))] }),
  "reward.given": ({ row }) => ({ did: "marked as given the reward of", record: text(row.meta?.person), tone: "pos", details: [rewardTitle(String(row.meta?.reward))] }),
  "judging.prizes": ({ title }) => ({ did: "changed the prizes for", record: title }),
  "prize.named": ({ row }) => ({ did: "named someone for a prize:", record: text(row.meta?.person), details: prize(row) }),
  "prize.cleared": ({ row }) => ({ did: "took a name off a prize", tone: "warn", details: prize(row) }),
  "prize.chosen": ({ row }) => ({ did: "chose a prize", details: prize(row) }),
  "prize.confirmed": ({ row }) => ({ did: "confirmed the prize of", record: text(row.meta?.person), tone: "pos", details: prize(row) }),
  "prize.reopened": ({ row }) => ({ did: "opened again the prize of", record: text(row.meta?.person), tone: "warn", details: prize(row) }),
  "prize.sent": ({ row }) => ({ did: "sent to IOU the prize of", record: text(row.meta?.person), details: prize(row) }),
  "prize.given": ({ row }) => ({ did: "marked as given the prize of", record: text(row.meta?.person), tone: "pos", details: prize(row) }),
  "judging.honour": ({ row }) => ({ did: "gave an honourable mention to", record: text(row.meta?.committee), tone: "pos", details: text(row.meta?.citation) ? [`For: ${clip(String(row.meta!.citation), 200)}`] : [] }),
  "judging.honour_removed": ({ row }) => ({ did: "removed the honourable mention of", record: text(row.meta?.committee), tone: "warn" }),
  "export.outreach": ({ row }) => ({ did: "exported the list of people met on visits", details: typeof row.meta?.rows === "number" ? [plural(row.meta.rows, "person", "people")] : [] }),
  "export.meeting_attendance": () => ({ did: "exported the attendance register" }),
  "export.audit": ({ row }) => ({ did: "exported the audit trail", details: typeof row.meta?.rows === "number" ? [plural(row.meta.rows, "entry", "entries")] : [] }),
  "export.report_pack": ({ row }) => ({
    did: `made the report pack ${row.meta?.format === "xlsx" ? "spreadsheet" : "PDF"}`,
    details: row.meta?.from && row.meta?.to ? [`For ${show("date", row.meta.from, new Map())} to ${show("date", row.meta.to, new Map())}`] : [],
  }),
  "meeting_plan.set": ({ row }) => ({ did: "set the regular meeting:", record: text(row.meta?.title), details: planDetails(row), tone: "pos" }),
  "meeting_plan.changed": ({ row }) => ({ did: "changed the regular meeting:", record: text(row.meta?.title), details: planDetails(row) }),
  "meeting.rescheduled": ({ row }) => ({ did: "moved the meeting", details: [`Starts: ${show("time", row.meta?.from, new Map())} → ${show("time", row.meta?.to, new Map())}`], tone: "warn" }),
  "part.away": ({ row, who, self }) => ({ did: self ? "said they'll be away" : "marked as away:", record: self ? null : who, details: row.meta?.until ? [`Until: ${show("date", row.meta.until, new Map())}`] : [] }),
  "part.back": ({ who, self }) => ({ did: self ? "said they're back" : "marked as back:", record: self ? null : who, tone: "pos" }),
  "part.contacted": ({ who }) => ({ did: "got in touch with", record: who, tone: "pos" }),
  "member.approved": ({ who }) => ({ did: "accepted as a member:", record: who, tone: "pos" }),
  "member.rejected": ({ who }) => ({ did: "declined the request to join from", record: who, tone: "neg" }),
  "member.suspended": ({ who, row }) => ({ did: "suspended", record: who, tone: "neg", details: reason(row) }),
  "member.reinstated": ({ who, row }) => ({ did: "reinstated", record: who, tone: "pos", details: reason(row) }),
  "member.offboarded": ({ who, row }) => ({ did: "removed from the committee:", record: who, tone: "neg", details: reason(row) }),
  "member.role_changed": ({ who }) => ({ did: "changed the role of", record: who, tone: "warn" }),
  "member.transfer": ({ who }) => ({ did: "moved to another committee:", record: who, tone: "warn" }),
  "term.rollover": ({ row }) => ({ did: "handed over to a new term:", record: text(row.meta?.term_label), tone: "warn" }),
  "notification.send": ({ row, title }) => ({
    did: "sent a notice:",
    record: title,
    details: typeof row.meta?.recipients === "number" ? [`To ${row.meta.recipients} ${row.meta.recipients === 1 ? "person" : "people"}`] : [],
  }),
};
const CHECK: Record<string, string> = { awareness: "Took part in Awareness Month", role: "Carried out their role", active: "Active" };
const prize = (row: AuditRow) => [...(row.meta?.place ? [`Place ${String(row.meta.place)}`] : []), ...(text(row.meta?.choice) ? [optionText(String(row.meta!.choice))] : [])];
const reason = (row: AuditRow) => (text(row.meta?.reason) ? [`Reason: ${clip(String(row.meta!.reason), 400)}`] : []);

function say(row: AuditRow, people: People): Said {
  const ctx: Ctx = {
    row,
    title: text(row.meta?.title),
    who: row.subject_id ? (people.get(row.subject_id)?.name ?? null) : null,
    self: Boolean(row.actor_id && row.actor_id === row.subject_id),
    people,
  };
  const app = APP[row.action];
  if (app) return app(ctx);

  const type = row.entity_type;
  const record = ABOUT_PERSON.has(type) ? (ctx.who ?? ctx.title) : ctx.title;
  const thing = THING[type] ?? "a record:";
  if (row.action === "create") return CREATE[type]?.(ctx) ?? { did: "added a record:", record };
  if (row.action === "delete") {
    const amount = type === "finance_entries" ? beforeOf(row) : null;
    return { did: `deleted ${thing}`, record, tone: "neg", details: amount?.amount ? [`It was ${show("number", amount.amount, people)} ${String(amount.currency ?? "")}`.trim()] : [] };
  }

  const changes = changesOf(row);
  const details = changeDetails(row, people);
  if (type === "activities" && changes.lifecycle_status) {
    const to = String(changes.lifecycle_status.to);
    const rest = details.filter((d) => !d.startsWith("Stage:"));
    if (to === "submitted_to_iou" && changes.lifecycle_status.from === "iou_reviewed") return { did: "put back to waiting for IOU:", record, tone: "warn", details: rest };
    if (to === "submitted_to_iou") return { did: "marked as sent to IOU:", record, tone: "brand", details: rest };
    if (to === "iou_reviewed") return { did: "marked as reviewed by IOU:", record, tone: "pos", details: rest };
    if (to === "logged" && changes.lifecycle_status.from === "submitted_to_iou") return { did: "took back from IOU:", record, tone: "warn", details: rest };
    return { did: "moved on a log:", record, details };
  }
  if (type === "certificates" && changes.withdrawn_at) {
    return changes.withdrawn_at.to ? { did: "withdrew the certificate of", record: ctx.who, tone: "neg", details } : { did: "restored the certificate of", record: ctx.who, tone: "pos", details };
  }
  if (type === "committee_semesters" && changes.reopened_at?.to) return { did: "reopened the semester", record, tone: "warn", details };
  if (type === "documents" && changes.deleted_at?.to) return { did: "removed a file:", record, tone: "warn", details };
  if (type === "meeting_participants" && changes.rsvp && ctx.self) {
    const answer: Record<string, string> = { accepted: "said they can come to", declined: "said they can't come to", tentative: "said maybe to", pending: "took back their answer to" };
    return { did: answer[String(changes.rsvp.to)] ?? "answered the invitation to", record: ctx.title ?? "the meeting" };
  }
  if (type === "awareness_entry_members" && changes.confirmed?.to) return { did: "confirmed they took part in", record: ctx.title, tone: "pos" };
  if (type === "awareness_reports" && changes.internal_status && !changes.status) {
    const to = String(changes.internal_status.to);
    if (to === "chair_review") return { did: "asked the chair to sign off the report for", record, details };
    if (to === "compiling" && changes.internal_status.from === "chair_review") return { did: "asked for changes to the report for", record, tone: "warn", details };
  }
  if (Object.keys(changes).length && Object.keys(changes).every((k) => REMINDERS.has(k))) return { did: "noted that a reminder went out for", record };
  if (type === "profiles" && changes.membership_status) {
    const to = String(changes.membership_status.to);
    const did = to === "active" ? "made an active member:" : to === "suspended" ? "suspended" : to === "former" ? "removed from the committee:" : "changed the membership of";
    return { did, record, tone: to === "active" ? "pos" : "neg", details };
  }
  if (row.action.startsWith("status:")) {
    const known = STATUS[type]?.[row.action.slice(7)];
    if (known) return { did: known[0], record, tone: known[1], details };
  }
  return { did: `changed ${thing}`, record, details, tone: type === "finance_entries" || type === "attendance" ? "warn" : "brand" };
}

const actorOf = (row: AuditRow, people: People): { actor: string; officer: boolean } => {
  if (!row.actor_id) return { actor: "SCOS", officer: false };
  const p = people.get(row.actor_id);
  return { actor: p?.name ?? "Someone no longer listed", officer: p?.officer ?? false };
};

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** What SCOS itself recorded, such as "prize.given". Two different ones are two different acts, however close. */
const isStep = (r: AuditRow) => r.action.includes(".");
const rootOf = (r: AuditRow) => (r.parent_id && r.parent_type !== "awareness_entry" ? r.parent_id : r.entity_id);

/** How a step reads when it is folded under a bigger one. Many of one kind become a count. */
const MANY: Record<string, (n: number) => string> = {
  "meeting_participants:create": (n) => `Invited ${n} people`,
  "attendance:create": (n) => `Recorded attendance for ${n} people`,
  "meeting_resolutions:create": (n) => `Filed ${n} decisions`,
  "activity_participants:create": (n) => `Added ${n} people`,
  "activity_media:create": (n) => `Added ${n} pieces of evidence`,
  "documents:create": (n) => `Added ${n} files`,
};

/**
 * One line per thing somebody did. Scheduling a meeting writes a row for the
 * meeting and one for every invitation; those share a person, a record and a
 * moment, so they are told as one line with the rest underneath.
 */
export function toLines(rows: AuditRow[], people: People): AuditLine[] {
  const groups: AuditRow[][] = [];
  for (const row of rows) {
    const root = rootOf(row);
    const at = Date.parse(row.created_at);
    // Two people can be busy at the same moment, so look past the last group to any still within reach.
    let home: AuditRow[] | undefined;
    for (let i = groups.length - 1; root && i >= 0 && !home; i--) {
      const g = groups[i]!;
      if (Math.abs(Date.parse(g.at(-1)!.created_at) - at) > 3000) break;
      if (rootOf(g[0]!) === root && g[0]!.actor_id === row.actor_id && !(isStep(row) && g.some((r) => isStep(r) && r.action !== row.action))) home = g;
    }
    if (home) home.push(row);
    else groups.push([row]);
  }
  return groups.map((group) => {
    // The step that carries the meaning: what the app itself recorded, else the record, else the first.
    const main = group.find((r) => r.action.startsWith("member.") || r.action === "term.rollover") ?? group.find((r) => r.entity_id === rootOf(r)) ?? group.at(-1)!;
    // Invitations on their own (no meeting row beside them) are one act, not one per person.
    const invited = group.length > 1 && group.every((g) => g.entity_type === "meeting_participants" && g.action === "create");
    const title = typeof main.meta?.title === "string" ? main.meta.title : "a meeting";
    const said: ReturnType<typeof say> = invited ? { did: `invited ${group.length} people to`, record: title } : say(main, people);
    const details = [...(said.details ?? [])];
    const kinds = new Map<string, AuditRow[]>();
    for (const r of group) if (r !== main && !invited) kinds.set(`${r.entity_type}:${r.action}`, [...(kinds.get(`${r.entity_type}:${r.action}`) ?? []), r]);
    for (const [kind, list] of kinds) {
      if (list.length > 1 && MANY[kind]) {
        details.push(MANY[kind](list.length));
        continue;
      }
      for (const r of list) {
        const s = say(r, people);
        // The database's own note of the same change adds its before and after, not a second sentence.
        if (r.entity_id === main.entity_id && r.subject_id === main.subject_id) details.push(...(s.details ?? []));
        // A log's own author being on it goes without saying.
        else if (!(r.entity_type === "activity_participants" && r.action === "create" && r.subject_id === r.actor_id)) details.push(upper(`${s.record && s.record !== said.record ? `${s.did} ${s.record}` : withoutRecord(s.did)}`), ...(s.details ?? []));
      }
    }
    return {
      id: main.id,
      at: main.created_at,
      ...actorOf(main, people),
      did: said.record ? said.did : said.did.replace(/:$/, ""),
      record: said.record ?? null,
      details: [...new Set(details)],
      tone: said.tone ?? "brand",
      area: areaOf(main.entity_type),
      committeeId: main.committee_id,
    };
  });
}

/** "sent back the minutes for" with nothing after it: "sent back the minutes". */
export function withoutRecord(did: string): string {
  const s = did.replace(/( to| for| from| on| in|:)$/, "");
  return s.includes(" ") ? s : `${s} it`;
}

/** The line as one plain sentence, for the spreadsheet and screen readers. */
export const sentence = (l: AuditLine) => `${l.actor} ${l.did}${l.record ? ` ${l.record}` : ""}`;
