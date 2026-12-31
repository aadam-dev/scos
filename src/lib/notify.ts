import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dayTime } from "@/lib/dates";
import { sendEmailEvent } from "@/lib/email";
import { pushReady, sendPushes } from "@/lib/push";
import { createAdminClient, isAdminClient } from "@/lib/supabase/admin";

/**
 * The notification catalogue. Every notification SCOS sends is one of these
 * events. `buildNotification` turns an event into who receives it and what it
 * says; `notify` hands it to the database function `notify_event`, which checks
 * the sender may reach that audience, applies each person's preferences,
 * writes the in-app rows, queues email and audits the send.
 */

import type { NotificationCategory } from "@/lib/notification-categories";

export { CATEGORY_LABELS, MANDATORY_CATEGORIES, NOTIFICATION_CATEGORIES, type NotificationCategory } from "@/lib/notification-categories";

export type Audience = "member" | "admins" | "committee" | "treasurer" | "officers" | "chairs" | "everyone";

export type NotifyEvent =
  | { kind: "log.recorded"; committeeId: string; memberName: string; title: string; activityId: string; hasEvidence: boolean }
  | {
      kind: "log.stage";
      committeeId: string;
      memberId: string;
      title: string;
      activityId: string;
      stage: "logged" | "exported" | "submitted_to_iou" | "iou_reviewed";
      note?: string | null;
    }
  | { kind: "meeting.regular"; committeeId: string; memberId: string; meetingId: string; title: string; when: string }
  | { kind: "meeting.start"; committeeId: string; memberId: string; meetingId: string; title: string }
  | { kind: "meeting.confirm"; committeeId: string; memberId: string; meetingId: string; title: string; when: string }
  | { kind: "meeting.checkin_open"; committeeId: string; meetingId: string; title: string }
  | { kind: "meeting.invited"; committeeId: string; memberId: string; meetingId: string; title: string; when: string; byName: string }
  | {
      kind: "meeting.changed";
      committeeId: string;
      memberId: string;
      meetingId: string;
      title: string;
      change: "rescheduled" | "cancelled";
      detail: string;
    }
  | { kind: "meeting.reminder"; committeeId: string; memberId: string; meetingId: string; title: string; when: string; where: string }
  | { kind: "meeting.rsvp_declined"; committeeId: string; meetingId: string; title: string; memberName: string; note: string | null }
  | { kind: "minutes.published"; committeeId: string; meetingId: string; title?: string }
  | { kind: "minutes.submitted"; committeeId: string; memberId: string; meetingId: string; title: string; byName: string }
  | { kind: "minutes.returned"; committeeId: string; memberId: string; meetingId: string; title: string; note: string; byName: string }
  | { kind: "minutes.overdue"; committeeId: string; memberId: string; meetingId: string; title: string; when: string; started: boolean }
  | { kind: "minutes.unsigned"; committeeId: string; memberId: string; meetingId: string; title: string }
  | { kind: "task.assigned"; committeeId: string; memberId: string; titles: string[]; due: string | null }
  | { kind: "task.due"; committeeId: string; memberId: string; tasks: { title: string; due: string }[]; overdue: number }
  | { kind: "task.overdue_digest"; committeeId: string; count: number; examples: string[] }
  | { kind: "outreach.assigned"; committeeId: string; memberId: string; personId: string }
  | { kind: "outreach.due"; committeeId: string; memberId: string; count: number }
  | { kind: "event.published"; committeeId: string | null; eventId: string; title: string; when: string }
  | { kind: "event.reminder"; committeeId: string | null; memberId: string; title: string; when: string; where: string }
  | { kind: "event.cancelled"; committeeId: string | null; eventId: string; title: string }
  | { kind: "semester.closed"; committeeId: string; name: string }
  | { kind: "committee.weekly"; committeeId: string; title: string; body: string }
  | { kind: "membership.requested"; committeeId: string; applicantName: string }
  | { kind: "certificate.changed"; committeeId: string; memberId: string; withdrawn: boolean; reason: string | null }
  | { kind: "membership.decided"; committeeId: string; memberId: string; approved: boolean }
  | { kind: "awareness.cycle_opened"; cycleId: string; title: string; due: string }
  | { kind: "awareness.due"; committeeId: string; title: string; daysLeft: number }
  | { kind: "awareness.submitted"; committeeId: string; committeeName: string; reportId: string }
  | { kind: "awareness.entry_tagged"; committeeId: string; memberId: string; byName: string; title: string; entryId: string }
  | { kind: "awareness.comment_mention"; committeeId: string; memberId: string; byName: string; excerpt: string; href: string }
  | { kind: "awareness.chair_review_requested"; committeeId: string; byName: string; cycleTitle: string }
  | { kind: "awareness.chair_returned"; committeeId: string; memberId: string; note: string }
  | { kind: "awareness.nudge"; committeeId: string; cycleTitle: string; due: string; message: string | null }
  | { kind: "awareness.deadline_extended"; committeeId: string; cycleTitle: string; due: string }
  | { kind: "awareness.officer_digest"; title: string; body: string }
  | { kind: "awareness.results"; cycleId: string; title: string }
  | { kind: "prize.named"; committeeId: string; memberId: string; cycleId: string; place: number; choose: boolean }
  | { kind: "request.sent"; what: string; committeeName: string }
  | { kind: "request.answered"; committeeId: string; memberId: string; title: string; outcome: "approved" | "declined" | "answered" }
  | { kind: "funding.sent"; requestId: string; title: string; committeeName: string; amount: string }
  | { kind: "funding.reported"; requestId: string; title: string; committeeName: string }
  | { kind: "funding.decided"; committeeId: string; requestId: string; title: string; outcome: "approved" | "question" | "declined" | "reopen" | "closed" | "report_returned"; reduced: boolean; amount: string | null; note: string | null }
  /** An issue's title is about a student, so it stays out of notifications and email. */
  | { kind: "issue.to_officers"; requestId: string; committeeName: string; urgent: boolean }
  | { kind: "issue.to_owner"; memberId: string; requestId: string; committeeName: string; urgent: boolean; handed: boolean }
  | { kind: "issue.reply"; committeeId: string; memberId: string; requestId: string; to: "looking" | "waiting" | "solved" }
  | { kind: "rep_meeting.planned" | "rep_meeting.moved" | "rep_meeting.removed"; title: string; startsAt: string }
  | { kind: "reward.claimed"; memberName: string; reward: string }
  | { kind: "reward.moved"; committeeId: string; memberId: string; reward: string; to: "confirmed" | "declined" | "sent" | "given"; note: string | null }
  | { kind: "hours.added"; committeeId: string; memberId: string; logs: { title: string; minutes: number }[]; photos: number }
  | { kind: "form.sent"; formId: string; name: string; hours: string }
  | { kind: "form.signed" | "form.returned"; committeeId: string; memberId: string; formId: string; note: string | null }
  | { kind: "form.remind"; committeeId: string; memberId: string; formId: string; step: "signed" | "uploaded" }
  | { kind: "form.to_confirm"; committeeId: string; name: string }
  | { kind: "form.confirmed"; committeeId: string; memberId: string; formId: string; hours: string }
  | { kind: "event.unmarked"; committeeId: string; eventId: string; title: string }
  | { kind: "log.send_point"; committeeId: string; memberId: string; hours: number }
  | { kind: "prize.moved"; committeeId: string; memberId: string; cycleId: string; prize: string; to: "confirmed" | "sent" | "given" }
  | {
      kind: "awareness.reviewed";
      committeeId: string;
      reportId: string;
      outcome: "accepted" | "returned";
      note?: string | null;
    }
  | { kind: "finance.posted"; committeeId: string; label: string; amount: string }
  | { kind: "finance.receipt_missing"; committeeId: string; count: number }
  | { kind: "evidence.requested"; committeeId: string; memberId: string; title: string; activityId: string }
  | { kind: "account.role_changed"; committeeId: string; memberId: string; role: string };

export type BuiltNotification = {
  audience: Audience;
  category: NotificationCategory;
  type: string;
  title: string;
  body: string;
  href: string | null;
  committeeId: string | null;
  memberId: string | null;
  priority: "normal" | "high";
};

export function buildNotification(event: NotifyEvent): BuiltNotification {
  const base = { committeeId: null, memberId: null, priority: "normal" as const, href: null };
  switch (event.kind) {
    case "log.recorded":
      return {
        ...base,
        audience: "admins",
        category: "logbook",
        type: event.kind,
        title: `${event.memberName} logged “${event.title}”`,
        body: event.hasEvidence ? "Evidence attached. Ready for the next IOU export." : "No evidence yet. Ask for a photo or document before export.",
        href: `/admin/activities?focus=${event.activityId}`,
        committeeId: event.committeeId,
      };
    case "log.stage": {
      const stage = {
        logged: "is back with your committee",
        exported: "was included in the committee export",
        submitted_to_iou: "was submitted to the IOU SC Officers",
        iou_reviewed: "was reviewed by IOU",
      }[event.stage];
      return {
        ...base,
        audience: "member",
        category: "record",
        type: event.kind,
        title: `Your log “${event.title}” ${stage}`,
        body: event.note?.trim() || "Final approval of hours rests with the IOU review.",
        href: `/activities?focus=${event.activityId}`,
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
    }
    case "meeting.regular":
      return {
        ...base,
        audience: "member",
        category: "meetings",
        type: event.kind,
        title: `In your calendar: ${event.title}`,
        body: `${event.when}. This is your committee's regular meeting. Let them know if you can come.`,
        href: `/meetings/${event.meetingId}`,
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
    case "meeting.start":
      return {
        ...base,
        audience: "member",
        category: "meetings",
        type: event.kind,
        title: `It's time: ${event.title}`,
        body: "Open check-in, so everyone who comes is counted.",
        href: `/meetings/${event.meetingId}`,
        committeeId: event.committeeId,
        memberId: event.memberId,
        priority: "high",
      };
    case "meeting.confirm":
      return {
        ...base,
        audience: "member",
        category: "meetings",
        type: event.kind,
        title: `Did it take place? ${event.title}`,
        body: `It was due on ${event.when}. Say yes and write the minutes, or say why it didn't happen.`,
        href: `/meetings/${event.meetingId}`,
        committeeId: event.committeeId,
        memberId: event.memberId,
        priority: "high",
      };
    case "meeting.invited":
      return {
        ...base,
        audience: "member",
        category: "meetings",
        type: event.kind,
        title: `You're invited: ${event.title}`,
        body: `${event.when}. ${event.byName} asked you to attend. Let them know if you can come.`,
        href: `/meetings/${event.meetingId}`,
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
    case "meeting.changed":
      return {
        ...base,
        audience: "member",
        category: "meetings",
        type: event.kind,
        title: event.change === "cancelled" ? `Cancelled: ${event.title}` : `Moved: ${event.title}`,
        body: event.detail,
        href: `/meetings/${event.meetingId}`,
        committeeId: event.committeeId,
        memberId: event.memberId,
        priority: "high",
      };
    // Neither names the person: a notice may go out by email, and their details stay in SCOS.
    case "outreach.assigned":
      return { ...base, audience: "member", category: "tasks", type: event.kind, title: "Someone to follow up", body: "You have been asked to follow up with a person met on a visit.", href: `/visits/people/${event.personId}`, committeeId: event.committeeId, memberId: event.memberId };
    case "outreach.due":
      return { ...base, audience: "member", category: "tasks", type: event.kind, title: event.count === 1 ? "1 person to follow up" : `${event.count} people to follow up`, body: "The day you set to get back to them has come.", href: "/visits/people?show=due", committeeId: event.committeeId, memberId: event.memberId };
    case "task.assigned": {
      const n = event.titles.length;
      return {
        ...base,
        audience: "member",
        category: "tasks",
        type: event.kind,
        title: n === 1 ? `Yours to do: ${event.titles[0]}` : `${n} things are yours to do`,
        body: n === 1 ? (event.due ? `Due ${event.due}. Mark it done when it is.` : "Mark it done when it is.") : `${event.titles.slice(0, 3).join("; ")}${n > 3 ? `; and ${n - 3} more` : ""}.`,
        href: "/planning",
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
    }
    case "task.due": {
      const n = event.tasks.length;
      const first = event.tasks[0];
      return {
        ...base,
        audience: "member",
        category: "tasks",
        type: event.kind,
        priority: event.overdue > 0 ? "high" : "normal",
        title:
          n === 1
            ? `${first.title}: ${first.due}`
            : event.overdue > 0
              ? `${n} tasks need you, ${event.overdue} overdue`
              : `${n} tasks due soon`,
        body: event.tasks
          .slice(0, 5)
          .map((t) => `${t.title} (${t.due})`)
          .join("; ") + (n > 5 ? `; and ${n - 5} more.` : "."),
        href: "/planning",
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
    }
    case "task.overdue_digest":
      return {
        ...base,
        audience: "admins",
        category: "tasks",
        type: event.kind,
        title: event.count === 1 ? "1 committee task is overdue" : `${event.count} committee tasks are overdue`,
        body: event.examples.join("; ") + (event.count > event.examples.length ? `; and ${event.count - event.examples.length} more.` : "."),
        href: "/admin/planning",
        committeeId: event.committeeId,
      };
    case "meeting.reminder":
      return {
        ...base,
        audience: "member",
        category: "meetings",
        type: event.kind,
        title: `Coming up: ${event.title}`,
        body: `${event.when}. ${event.where}`,
        href: `/meetings/${event.meetingId}`,
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
    case "meeting.rsvp_declined":
      return {
        ...base,
        audience: "admins",
        category: "meetings",
        type: event.kind,
        title: `${event.memberName} can't attend ${event.title}`,
        body: event.note?.trim() || "No reason given.",
        href: `/meetings/${event.meetingId}`,
        committeeId: event.committeeId,
      };
    case "meeting.checkin_open":
      return {
        ...base,
        audience: "committee",
        category: "meetings",
        type: event.kind,
        title: `Check-in is open: ${event.title}`,
        body: "Mark yourself present before the session closes.",
        href: "/meetings/live",
        committeeId: event.committeeId,
        priority: "high",
      };
    case "minutes.published":
      return {
        ...base,
        audience: "committee",
        category: "meetings",
        type: event.kind,
        title: event.title ? `Minutes published: ${event.title}` : "Meeting minutes published",
        body: "Decisions and action items are in the record.",
        href: `/meetings/${event.meetingId}`,
        committeeId: event.committeeId,
      };
    case "minutes.submitted":
      return {
        ...base,
        audience: "member",
        category: "meetings",
        type: event.kind,
        title: `Minutes to sign off: ${event.title}`,
        body: `${event.byName} has written the minutes. Read them, then sign them off or send them back.`,
        href: `/admin/meetings/${event.meetingId}/minutes`,
        committeeId: event.committeeId,
        memberId: event.memberId,
        priority: "high",
      };
    case "minutes.returned":
      return {
        ...base,
        audience: "member",
        category: "meetings",
        type: event.kind,
        title: `Minutes sent back: ${event.title}`,
        body: `${event.byName}: ${event.note}`,
        href: `/admin/meetings/${event.meetingId}/minutes`,
        committeeId: event.committeeId,
        memberId: event.memberId,
        priority: "high",
      };
    case "minutes.overdue":
      return {
        ...base,
        audience: "member",
        category: "meetings",
        type: event.kind,
        title: `Minutes needed: ${event.title}`,
        body: `Held on ${event.when}. ${event.started ? "They are started but not sent for sign-off." : "Mark who came, then fill in the template."}`,
        href: `/admin/meetings/${event.meetingId}/minutes`,
        committeeId: event.committeeId,
        memberId: event.memberId,
        priority: "high",
      };
    case "minutes.unsigned":
      return {
        ...base,
        audience: "member",
        category: "meetings",
        type: event.kind,
        title: `Minutes waiting for sign-off: ${event.title}`,
        body: "Read them, then sign them off or send them back. Members can't see them until then.",
        href: `/admin/meetings/${event.meetingId}/minutes`,
        committeeId: event.committeeId,
        memberId: event.memberId,
        priority: "high",
      };
    case "event.published":
      return {
        ...base,
        audience: event.committeeId ? "committee" : "everyone",
        category: "events",
        type: event.kind,
        title: `New event: ${event.title}`,
        body: event.when,
        href: "/my-events",
        committeeId: event.committeeId,
      };
    case "event.reminder":
      return {
        ...base,
        audience: "member",
        category: "events",
        type: event.kind,
        title: `Coming up: ${event.title}`,
        body: `${event.when}. ${event.where}`,
        href: "/my-events",
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
    case "event.cancelled":
      return {
        ...base,
        audience: event.committeeId ? "committee" : "everyone",
        category: "events",
        type: event.kind,
        title: `Cancelled: ${event.title}`,
        body: "This event will not go ahead.",
        href: "/my-events",
        committeeId: event.committeeId,
        priority: "high",
      };
    case "semester.closed":
      return {
        ...base,
        audience: "committee",
        category: "logbook",
        type: event.kind,
        title: `The semester is closed: ${event.name}`,
        body: "Its logs and attendance are final. Download your record and certificate from My reports.",
        href: "/reports",
        committeeId: event.committeeId,
      };
    case "committee.weekly":
      return { ...base, audience: "admins", category: "logbook", type: event.kind, title: event.title, body: event.body, href: "/dashboard", committeeId: event.committeeId };
    case "membership.requested":
      return {
        ...base,
        audience: "admins",
        category: "membership",
        type: event.kind,
        title: `${event.applicantName} asked to join`,
        body: "Review the request in Members.",
        href: "/admin/members",
        committeeId: event.committeeId,
      };
    case "certificate.changed":
      return {
        ...base,
        audience: "member",
        category: "record",
        type: event.withdrawn ? "certificate_withdrawn" : "certificate_restored",
        title: event.withdrawn ? "Your certificate was withdrawn" : "Your certificate was restored",
        body: event.withdrawn ? `Reason: ${event.reason ?? "none given"}. Anyone who checks its code will see that it no longer stands.` : "Anyone who checks its code will see that it is genuine again.",
        href: "/reports",
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
    case "membership.decided":
      return {
        ...base,
        audience: "member",
        category: "record",
        type: event.approved ? "membership_approved" : "membership_rejected",
        title: event.approved ? "SC membership approved" : "Your request to join was declined",
        body: event.approved
          ? "You can now complete orientation and access SCOS."
          : "Open it to read why. You can ask again, or choose another committee.",
        href: event.approved ? "/orientation" : "/membership",
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
    case "awareness.cycle_opened":
      return {
        ...base,
        audience: "chairs",
        category: "awareness",
        type: event.kind,
        title: `${event.title} is open`,
        body: `Reports are due ${event.due}.`,
        href: "/awareness",
      };
    case "awareness.results":
      return {
        ...base,
        audience: "everyone",
        category: "awareness",
        type: event.kind,
        title: `The results are in: ${event.title}`,
        body: "See the top reports, the honourable mentions and your own committee's scores.",
        href: `/awareness/results?cycle=${event.cycleId}`,
      };
    case "request.sent":
      return { ...base, audience: "officers", category: "record", type: event.kind, title: `${event.committeeName} sent a request`, body: `${event.what}. It is waiting for an answer.`, href: "/officer/requests" };
    case "request.answered":
      return { ...base, audience: "member", category: "record", type: event.kind, title: `“${event.title}” was ${event.outcome}`, body: "Open it to read what the SC Officers said.", href: "/requests", committeeId: event.committeeId, memberId: event.memberId };
    case "funding.sent":
      return { ...base, audience: "officers", category: "record", type: event.kind, title: `${event.committeeName} asked for ${event.amount}`, body: `For “${event.title}”. The budget is ready to look at.`, href: `/officer/funding/${event.requestId}` };
    case "funding.reported":
      return { ...base, audience: "officers", category: "record", type: event.kind, title: `${event.committeeName} sent a funding report`, body: `For “${event.title}”. Check what was spent against the budget.`, href: `/officer/funding/${event.requestId}` };
    case "funding.decided": {
      const title = {
        approved: `Funding approved: ${event.amount ?? ""}`,
        question: "The officers have a question about your budget",
        declined: "Your funding request was declined",
        reopen: "The officers are looking at your budget again",
        closed: "Your funding report was accepted",
        report_returned: "Your funding report needs something more",
      }[event.outcome];
      return { ...base, audience: "treasurer", category: "record", type: event.kind, title, body: [`“${event.title}”.`, event.reduced ? "Less than you asked for." : null, event.note].filter(Boolean).join(" "), href: `/funding/${event.requestId}`, committeeId: event.committeeId };
    }
    case "issue.to_officers":
      return { ...base, audience: "officers", category: "record", type: event.kind, title: `${event.urgent ? "Urgent: " : ""}${event.committeeName} sent a student's issue`, body: "Nobody has taken it yet.", href: `/officer/requests/${event.requestId}` };
    case "issue.to_owner":
      return { ...base, audience: "member", category: "record", type: event.kind, title: event.handed ? "An issue was given to you" : `${event.committeeName} answered on an issue`, body: event.urgent ? "It is marked urgent." : "Open it to read the conversation.", href: `/officer/requests/${event.requestId}`, memberId: event.memberId };
    case "issue.reply":
      return { ...base, audience: "member", category: "record", type: event.kind, title: { looking: "An officer replied to your issue", waiting: "An officer needs something from you", solved: "Your issue was marked as solved" }[event.to], body: event.to === "solved" ? "Reply if it isn't." : "Open it to read the conversation.", href: `/requests/${event.requestId}`, committeeId: event.committeeId, memberId: event.memberId };
    case "rep_meeting.moved":
      return { ...base, audience: "everyone", category: "meetings", type: event.kind, title: `New time: ${event.title}`, body: `Now ${dayTime(event.startsAt)} GMT.`, href: "/meetings/all-rep" };
    case "rep_meeting.removed":
      return { ...base, audience: "everyone", category: "meetings", type: event.kind, title: `Not taking place: ${event.title}`, body: `It was planned for ${dayTime(event.startsAt)} GMT.`, href: "/meetings/all-rep" };
    case "rep_meeting.planned":
      return { ...base, audience: "everyone", category: "meetings", type: event.kind, title: event.title, body: `${dayTime(event.startsAt)} GMT, for every committee. Being there counts towards your rewards.`, href: "/meetings/all-rep" };
    case "reward.claimed":
      return { ...base, audience: "officers", category: "record", type: event.kind, title: `${event.memberName} asked for a reward`, body: `${event.reward}. SCOS has checked it against IOU's list.`, href: "/officer/rewards" };
    case "reward.moved":
      return {
        ...base,
        audience: "member",
        category: "record",
        type: event.kind,
        title: { confirmed: "Your reward is confirmed", declined: "Your reward was declined", sent: "Your reward has gone to IOU", given: "Your reward has been given" }[event.to],
        body: event.note ? `${event.reward}. ${event.note}` : `${event.reward}.`,
        href: "/rewards",
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
    case "hours.added": {
      const h = (n: number) => (n / 60).toLocaleString("en-GB", { maximumFractionDigits: 2 });
      const total = event.logs.reduce((n, l) => n + l.minutes, 0);
      const list = event.logs.slice(0, 3).map((l) => `${l.title} (${h(l.minutes)} h)`).join(", ");
      const more = event.logs.length > 3 ? ` and ${event.logs.length - 3} more` : "";
      return { ...base, audience: "member", category: "logbook", type: event.kind, title: `${h(total)} hours added to your logbook`, body: `${list}${more}. If you weren't there, remove it.${event.photos ? " IOU asks for a photo of outreach, so add one if you have it." : ""}`, href: "/activities", committeeId: event.committeeId, memberId: event.memberId };
    }
    case "form.sent":
      return { ...base, audience: "officers", category: "record", type: event.kind, title: `${event.name} sent a supervisor form`, body: `${event.hours} hours to check, grade and sign.`, href: `/officer/forms/${event.formId}` };
    case "form.signed":
      return { ...base, audience: "member", category: "record", type: event.kind, title: "Your supervisor form is signed", body: "Download it, then upload it on IOU's community service portal.", href: `/service-forms/${event.formId}`, committeeId: event.committeeId, memberId: event.memberId };
    case "form.returned":
      return { ...base, audience: "member", category: "record", type: event.kind, title: "Your supervisor form needs a change", body: event.note ?? "Open it to see what to change.", href: `/service-forms/${event.formId}`, committeeId: event.committeeId, memberId: event.memberId };
    case "form.remind":
      return { ...base, audience: "member", category: "record", type: event.kind, title: event.step === "signed" ? "Upload your signed form to IOU" : "Has IOU answered?", body: event.step === "signed" ? "It's signed and ready. IOU can't approve your hours until it's on their portal. If you've done it, say so in SCOS." : "If IOU has approved your form or turned it down, say so in SCOS, so your record is right.", href: `/service-forms/${event.formId}`, committeeId: event.committeeId, memberId: event.memberId };
    case "form.to_confirm":
      return { ...base, audience: "admins", category: "record", type: event.kind, title: `${event.name} says IOU approved their form`, body: "Ask to see it, then confirm. Their hours count after that.", href: "/admin/service-forms", committeeId: event.committeeId };
    case "form.confirmed":
      return { ...base, audience: "member", category: "record", type: event.kind, title: `${event.hours} hours approved by IOU`, body: "They now count as reviewed on your record, and you can use them for your certificate.", href: `/service-forms/${event.formId}`, committeeId: event.committeeId, memberId: event.memberId };
    case "event.unmarked":
      return { ...base, audience: "admins", category: "events", type: event.kind, title: `Who came to “${event.title}”?`, body: "Tick the names, and their hours go in their logbooks.", href: `/admin/events#event-${event.eventId}`, committeeId: event.committeeId };
    case "log.send_point":
      return { ...base, audience: "member", category: "record", type: event.kind, title: `You have logged ${event.hours} hours`, body: "IOU asks for your record at this point. Check your evidence, and your chair can send it.", href: "/activities", committeeId: event.committeeId, memberId: event.memberId };
    case "prize.named":
      return {
        ...base,
        audience: "member",
        category: "awareness",
        type: event.kind,
        title: "You have an Awareness Month prize",
        body: `Your committee came in place ${event.place}, and your chair named you.${event.choose ? " Pick your prize." : ""}`,
        href: `/awareness/results?cycle=${event.cycleId}`,
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
    case "prize.moved":
      return {
        ...base,
        audience: "member",
        category: "awareness",
        type: event.kind,
        title: { confirmed: "Your prize is confirmed", sent: "Your prize has gone to IOU", given: "Your prize has been given" }[event.to],
        body: `${event.prize}.${event.to === "confirmed" ? " The SC Officers send it to IOU next." : event.to === "sent" ? " IOU will arrange it." : ""}`,
        href: `/awareness/results?cycle=${event.cycleId}`,
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
    case "awareness.due":
      return {
        ...base,
        audience: "admins",
        category: "awareness",
        type: event.kind,
        title:
          event.daysLeft < 0
            ? `${event.title} report is late`
            : event.daysLeft === 0
              ? `${event.title} report is due today`
              : `${event.title} report due in ${event.daysLeft} day${event.daysLeft === 1 ? "" : "s"}`,
        body: "Submit your committee's report to the IOU SC Officers.",
        href: "/awareness/report",
        committeeId: event.committeeId,
        priority: event.daysLeft <= 1 ? "high" : "normal",
      };
    case "awareness.submitted":
      return {
        ...base,
        audience: "officers",
        category: "awareness",
        type: event.kind,
        title: `${event.committeeName} submitted their Awareness report`,
        body: "Ready for your review.",
        href: `/officer/awareness/${event.reportId}`,
        committeeId: event.committeeId,
      };
    case "awareness.reviewed":
      return {
        ...base,
        audience: "admins",
        category: "awareness",
        type: event.kind,
        title: event.outcome === "accepted" ? "Awareness report accepted" : "Awareness report returned",
        body: event.outcome === "accepted" ? "The IOU SC Officers accepted your report." : event.note?.trim() || "See the officer's note.",
        href: "/awareness/report",
        committeeId: event.committeeId,
        priority: event.outcome === "returned" ? "high" : "normal",
      };
    case "awareness.entry_tagged":
      return {
        ...base,
        audience: "member",
        category: "awareness",
        type: event.kind,
        title: `${event.byName} tagged you in Awareness evidence`,
        body: `"${event.title}". Confirm it, or ask to be removed.`,
        href: `/awareness#entry-${event.entryId.slice(0, 8)}`,
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
    case "awareness.comment_mention":
      return {
        ...base,
        audience: "member",
        category: "awareness",
        type: event.kind,
        title: `${event.byName} mentioned you in the Awareness report`,
        body: event.excerpt,
        href: event.href,
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
    case "awareness.chair_review_requested":
      return {
        ...base,
        audience: "admins",
        category: "awareness",
        type: event.kind,
        title: "Awareness report ready for the chair",
        body: `${event.byName} sent the ${event.cycleTitle} report for sign-off.`,
        href: "/awareness/report",
        committeeId: event.committeeId,
        priority: "high",
      };
    case "awareness.chair_returned":
      return {
        ...base,
        audience: "member",
        category: "awareness",
        type: event.kind,
        title: "The chair asked for changes to the Awareness report",
        body: event.note,
        href: "/awareness/report",
        committeeId: event.committeeId,
        memberId: event.memberId,
        priority: "high",
      };
    case "awareness.nudge":
      return {
        ...base,
        audience: "admins",
        category: "awareness",
        type: event.kind,
        title: `Reminder: ${event.cycleTitle} report due ${event.due}`,
        body: event.message?.trim() || "The IOU SC Officers are waiting for your committee's report.",
        href: "/awareness/report",
        committeeId: event.committeeId,
        priority: "high",
      };
    case "awareness.deadline_extended":
      return {
        ...base,
        audience: "admins",
        category: "awareness",
        type: event.kind,
        title: "Awareness deadline extended",
        body: `Your ${event.cycleTitle} report is now due ${event.due}.`,
        href: "/awareness/report",
        committeeId: event.committeeId,
      };
    case "awareness.officer_digest":
      return {
        ...base,
        audience: "officers",
        category: "awareness",
        type: event.kind,
        title: event.title,
        body: event.body,
        href: "/officer/awareness",
      };
    case "finance.posted":
      return {
        ...base,
        audience: "treasurer",
        category: "finance",
        type: event.kind,
        title: `Entry posted: ${event.label}`,
        body: event.amount,
        href: "/finance",
        committeeId: event.committeeId,
      };
    case "finance.receipt_missing":
      return {
        ...base,
        audience: "treasurer",
        category: "finance",
        type: event.kind,
        title: `${event.count} ${event.count === 1 ? "expense has" : "expenses have"} no receipt`,
        body: "Add a photo of each one, so the ledger can be checked.",
        href: "/finance?show=missing",
        committeeId: event.committeeId,
      };
    case "evidence.requested":
      return {
        ...base,
        audience: "member",
        category: "record",
        type: event.kind,
        title: `Evidence needed for “${event.title}”`,
        body: "Add a photo or file, so your committee can send it to IOU.",
        href: `/activities?focus=${event.activityId}`,
        committeeId: event.committeeId,
        memberId: event.memberId,
        priority: "high",
      };
    case "account.role_changed":
      return {
        ...base,
        audience: "member",
        category: "account",
        type: event.kind,
        title: "Your SCOS role changed",
        body: `You are now ${event.role}. See what is yours to do.`,
        href: "/your-role",
        committeeId: event.committeeId,
        memberId: event.memberId,
      };
  }
}

export type NotifyResult = { ok: true; delivered: number } | { ok: false; error: string };

/**
 * Send one catalogue event. Never throws: a failed notification must not undo
 * the action that caused it. Instant emails are sent after the response.
 */
export async function notify(supabase: SupabaseClient, event: NotifyEvent): Promise<NotifyResult> {
  const n = buildNotification(event);
  // Only the server may send, so nobody can write their own "official" message. It says who is acting,
  // and the database checks that person may reach these people.
  let actor: string | null = null;
  if (!isAdminClient(supabase)) {
    actor = (await supabase.auth.getUser()).data.user?.id ?? null;
    if (!actor) return { ok: false, error: "Nobody is signed in." };
  }
  const { data, error } = await createAdminClient().rpc("notify_event", {
    p_audience: n.audience,
    p_category: n.category,
    p_type: n.type,
    p_title: n.title,
    p_body: n.body,
    p_href: n.href,
    p_committee: n.committeeId,
    p_member: n.memberId,
    p_priority: n.priority,
    p_email_subject: null,
    p_actor: actor,
  });

  if (error) {
    console.error(`[notify] ${event.kind} failed:`, error.message);
    return { ok: false, error: error.message };
  }

  const result = (data ?? {}) as { delivered?: number; emails?: string[] };
  deliverAfter(result.emails ?? []);
  return { ok: true, delivered: result.delivered ?? 0 };
}

/** Once the page has answered: send the emails that go out right away, and alert people's phones. */
export function deliverAfter(emails: string[]) {
  if (pushReady()) after(async () => void (await sendPushes().catch((e) => console.error("[push]", e instanceof Error ? e.message : e))));
  if (!emails.length || !process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) return;
  after(async () => {
    for (const id of emails) {
      try {
        await sendEmailEvent(id);
      } catch (e) {
        console.error("[notify] email send failed:", e instanceof Error ? e.message : e);
      }
    }
  });
}

/** Tell a list of people, a few at a time, so inviting a whole committee doesn't keep the sender waiting on each one. */
export async function notifyAll(supabase: SupabaseClient, events: NotifyEvent[]): Promise<void> {
  for (let i = 0; i < events.length; i += 6) await Promise.all(events.slice(i, i + 6).map((event) => notify(supabase, event)));
}
