import { daysTo, dayTime, plural, shortDate, whenText } from "@/lib/dates";

/**
 * "Needs you": what is waiting on one person, most urgent first. Pure rules over
 * facts loaded in lib/home.ts, so the order can be tested and explained.
 */
export type NeedIcon = "checkin" | "meeting" | "log" | "evidence" | "minutes" | "people" | "awareness" | "money" | "plan" | "learn" | "committee" | "message";

export interface Need {
  id: string;
  icon: NeedIcon;
  tone: "neg" | "warn" | "brand" | "pos" | "neutral";
  title: string;
  reason: string;
  pill?: string;
  due?: { label: string; overdue?: boolean };
  href: string;
  action: string;
  /** Higher first; ties go to the earlier date. */
  weight: number;
  at?: string | null;
}

export interface AttentionFacts {
  /** A meeting I run that is starting, meetings I run whose time is over with no answer, and minutes only I am down to write. */
  myMeetings?: { starting: { id: string; title: string }[]; toConfirm: { id: string; title: string; at: string }[]; minutes: { id: string; title: string; at: string }[] };
  openMeetings: { id: string; title: string }[];
  invites: { id: string; title: string; at: string }[];
  myLogsWithoutEvidence: number;
  plans: { id: string; title: string; due: string }[];
  /** People met on visits whose follow-up day has come, given to me. */
  followUps?: { due: number; overdue: number };
  /** My own standing, only when I have started missing meetings. Said kindly. */
  missed?: { title: string; reason: string } | null;
  orientationPending: boolean;
  quizPending: boolean;
  /** Their job, when they haven't read what it asks of them since it changed. */
  roleUnread?: string | null;
  /** Minutes and a report the chair wrote, which the vice chair signs off. */
  vice?: { minutes: { id: string; title: string }[]; report: { deadline: string | null } | null };
  awareness: { title: string; deadline: string | null; myEntries: number } | null;
  admin: null | {
    /** Jobs nobody on the committee holds. */
    missing?: { key: string; why: string }[];
    /** The committee hasn't set its regular meeting day. */
    noMeetingDay?: boolean;
    requests: number;
    /** Members slipping or fallen away whom nobody has contacted in two weeks. */
    calls?: string[];
    /** Events that are over, with nobody marked as having come. */
    eventsToMark?: { id: string; title: string; at: string }[];
    logsToSend: number;
    /** Set once the last day has passed, or the semester is closed with no next one. */
    semester?: "over" | "closed" | null;
    minutesOwed: { id: string; title: string; at: string }[];
    minutesToSign: { id: string; title: string }[];
    report: { status: "none" | "draft" | "submitted" | "returned" | "accepted"; deadline: string | null; toSign?: boolean } | null;
  };
  finance: null | { withoutReceipt: number };
  /** Our own funding requests that need a step from us. */
  funding?: { id: string; title: string; step: "send" | "question" | "arrived" | "report"; due?: string; late?: boolean }[];
  /** My issues, or my committee's, that an officer is waiting on. */
  issuesWaiting?: { id: string; title: string }[];
  officer: null | { fallen?: { members: number; committees: string[] }; prizesIn?: string; behind?: string[]; issues?: { urgent: number; overdue: number }; budgets?: { decide: number; reports: number }; waiting: { id: string; committee: string; at: string | null }[]; late: string[]; quiet: string[]; requests?: number; rewards?: number; prizes?: number };
  /** Messages from the officers or our chair that ask for something back. */
  messages?: { id: string; title: string; ask: "coming" | "confirm" | "answer"; urgent: boolean; happens_at: string | null; reply_by: string | null }[];
  /** My supervisor forms that wait on me, and how many wait on me as chair or officer. */
  forms?: { mine: { id: string; status: "returned" | "signed" }[]; toConfirm: number; toSign: number };
  /** An Awareness Month prize to choose, and prizes the chair still has to name someone for. */
  prizes?: { choose: number; name: number };
}

const names = (list: string[]) => (list.length <= 2 ? list.join(" and ") : `${list.slice(0, 2).join(", ")} and ${list.length - 2} more`);

export function attentionFrom(f: AttentionFacts, now = new Date()): Need[] {
  const out: Need[] = [];

  for (const m of f.openMeetings)
    out.push({ id: `checkin:${m.id}`, icon: "checkin", tone: "pos", title: m.title, reason: "Check-in is open. This is what counts as attendance.", pill: "Happening now", href: "/meetings/live", action: "Check in", weight: 100 });

  if (f.officer) {
    for (const r of f.officer.waiting)
      out.push({ id: `report:${r.id}`, icon: "awareness", tone: "brand", title: `${r.committee}: Awareness report`, reason: "Submitted and waiting for your decision.", pill: "To review", due: r.at ? { label: `Sent ${shortDate(r.at)}` } : undefined, href: `/officer/awareness/${r.id}`, action: "Review", weight: 90, at: r.at });
    if (f.officer.late.length)
      out.push({ id: "late", icon: "awareness", tone: "neg", title: `${plural(f.officer.late.length, "Awareness report")} overdue`, reason: names(f.officer.late), pill: "Late", href: "/officer/awareness", action: "Remind", weight: 80 });
    if (f.officer.quiet.length)
      out.push({ id: "quiet", icon: "committee", tone: "warn", title: `${plural(f.officer.quiet.length, "committee has", "committees have")} gone quiet`, reason: names(f.officer.quiet), pill: "Quiet", href: "/officer/committees", action: "See why", weight: 60 });
  }

  if (f.officer?.fallen?.members)
    out.push({ id: "fallen", icon: "people", tone: "warn", title: `${plural(f.officer.fallen.members, "member has", "members have")} fallen away`, reason: `In ${names(f.officer.fallen.committees)}. Ask the chair whether anyone has called.`, pill: "Falling away", href: "/officer/committees#all", action: "See where", weight: 59 });
  for (const m of f.myMeetings?.starting ?? [])
    out.push({ id: `start:${m.id}`, icon: "checkin", tone: "pos", title: m.title, reason: "It's time. Open check-in, so everyone who comes is counted.", pill: "Starting now", href: `/meetings/${m.id}`, action: "Open", weight: 99 });
  for (const m of f.myMeetings?.toConfirm ?? [])
    out.push({ id: `confirm:${m.id}`, icon: "meeting", tone: "warn", title: `Did it take place? ${m.title}`, reason: `It was due ${whenText(m.at, now)}. Say yes and write the minutes, or say why it didn't happen.`, pill: "To answer", href: `/meetings/${m.id}`, action: "Answer", weight: 80, at: m.at });
  for (const m of f.myMeetings?.minutes ?? [])
    out.push({ id: `minutes:${m.id}`, icon: "minutes", tone: "warn", title: `Minutes: ${m.title}`, reason: `Held ${whenText(m.at, now)}. You are down to write them.`, pill: "To write", href: `/admin/meetings/${m.id}/minutes`, action: "Write", weight: 75, at: m.at });
  if (f.admin?.noMeetingDay)
    out.push({ id: "meeting-day", icon: "meeting", tone: "brand", title: "Set when your committee meets", reason: "IOU asks for a meeting every month. Choose the day once and SCOS does the inviting and reminding.", pill: "Not set", href: "/meetings/regular", action: "Choose", weight: 73 });
  if (f.officer?.behind?.length)
    out.push({ id: "officer-meetings", icon: "meeting", tone: "warn", title: `${plural(f.officer.behind.length, "committee is", "committees are")} behind on meetings`, reason: names(f.officer.behind), pill: "Behind", href: "/officer/meetings?show=behind", action: "See why", weight: 58 });

  if (f.officer?.issues?.overdue) {
    const { urgent, overdue } = f.officer.issues;
    out.push({ id: "officer-issues", icon: "people", tone: "neg", title: `${plural(overdue, "student's issue", "students' issues")} with no reply`, reason: urgent ? `${urgent === overdue ? (urgent === 1 ? "It is" : "All are") : `${urgent} of them ${urgent === 1 ? "is" : "are"}`} marked urgent.` : "Sent three days ago or more.", pill: urgent ? "Urgent" : "Overdue", href: "/officer/requests", action: "Reply", weight: 94 });
  }
  if (f.officer?.budgets?.decide)
    out.push({ id: "officer-budgets", icon: "money", tone: "brand", title: `${plural(f.officer.budgets.decide, "budget")} to decide`, reason: "A committee is waiting before it spends anything.", pill: "To decide", href: "/officer/funding", action: "Open", weight: 85 });
  if (f.officer?.budgets?.reports)
    out.push({ id: "officer-funding-reports", icon: "money", tone: "brand", title: `${plural(f.officer.budgets.reports, "funding report")} to check`, reason: "See what was spent against the budget.", pill: "To check", href: "/officer/funding", action: "Open", weight: 65 });
  if (f.officer?.requests)
    out.push({ id: "officer-requests", icon: "committee", tone: "brand", title: `${plural(f.officer.requests, "request")} from committees`, reason: "Speakers, students' issues and ideas.", pill: "To answer", href: "/officer/requests", action: "Answer", weight: 84 });
  if (f.officer?.rewards)
    out.push({ id: "officer-rewards", icon: "people", tone: "brand", title: `${plural(f.officer.rewards, "reward")} to confirm`, reason: "Members who have finished everything on IOU's list.", pill: "To confirm", href: "/officer/rewards", action: "Open", weight: 64 });
  if (f.officer?.prizes)
    out.push({ id: "officer-prizes", icon: "awareness", tone: "brand", title: `${plural(f.officer.prizes, "Awareness prize")} to confirm`, reason: "The person is named and has picked.", pill: "To confirm", href: `/officer/awareness/judging${f.officer.prizesIn ? `?cycle=${f.officer.prizesIn}` : ""}`, action: "Open", weight: 63 });
  if (f.prizes?.choose)
    out.push({ id: "prize-choose", icon: "awareness", tone: "pos", title: "Pick your Awareness Month prize", reason: "Your committee placed in the top, and one of the prizes is yours.", pill: "Yours", href: "/awareness/results", action: "Choose", weight: 82 });
  if (f.prizes?.name)
    out.push({ id: "prize-name", icon: "awareness", tone: "brand", title: `Name ${plural(f.prizes.name, "member")} for a prize`, reason: "Choose the active members who earned it.", pill: "To name", href: "/awareness/results", action: "Name", weight: 81 });

  if (f.admin) {
    const { report } = f.admin;
    if (report && report.status !== "submitted" && report.status !== "accepted") {
      const left = report.deadline ? daysTo(report.deadline, now) : null;
      const returned = report.status === "returned";
      if (report.toSign || returned || (left !== null && left <= 21))
        out.push({
          id: "awareness-report",
          icon: "awareness",
          tone: returned || (left ?? 0) < 0 ? "neg" : (left ?? 99) <= 7 ? "warn" : "brand",
          title: "Our Awareness Month report",
          reason: report.toSign ? "Finished and waiting for your sign-off." : returned ? "The officer sent it back with notes. Make the changes and submit again." : report.status === "none" ? "Not started yet. Everyone's evidence feeds into it." : "Still being put together.",
          pill: report.toSign ? "To sign" : returned ? "Sent back" : (left ?? 0) < 0 ? "Overdue" : "Due soon",
          due: report.deadline ? { label: shortDate(report.deadline), overdue: (left ?? 0) < 0 } : undefined,
          href: "/awareness/report",
          action: report.toSign ? "Read" : "Open",
          weight: returned || report.toSign ? 88 : (left ?? 0) < 0 ? 86 : 70,
          at: report.deadline,
        });
    }
    for (const m of f.admin.minutesToSign)
      out.push({ id: `sign:${m.id}`, icon: "minutes", tone: "brand", title: `Minutes: ${m.title}`, reason: "Written up and waiting for your sign-off.", pill: "To sign", href: `/admin/meetings/${m.id}/minutes`, action: "Read", weight: 78 });
    for (const m of f.admin.minutesOwed) {
      const age = -daysTo(m.at, now);
      out.push({ id: `minutes:${m.id}`, icon: "minutes", tone: age > 7 ? "neg" : "warn", title: `Minutes: ${m.title}`, reason: `Held ${whenText(m.at, now)}. Members can't see decisions until the minutes are out.`, pill: age > 7 ? "Overdue" : "To write", href: `/admin/meetings/${m.id}/minutes`, action: "Write", weight: age > 7 ? 76 : 55, at: m.at });
    }
    for (const e of f.admin.eventsToMark ?? [])
      out.push({ id: `register:${e.id}`, icon: "people", tone: "warn", title: `Who came? ${e.title}`, reason: "Tick the names and their hours go in their logbooks.", pill: "To mark", href: `/admin/events#event-${e.id}`, action: "Mark", weight: 77, at: e.at });
    if (f.admin.calls?.length)
      out.push({ id: "calls", icon: "people", tone: "warn", title: `${plural(f.admin.calls.length, "member")} worth a call`, reason: `${names(f.admin.calls)} ${f.admin.calls.length === 1 ? "has" : "have"} started missing meetings.`, pill: "Falling away", href: "/admin/taking-part", action: "See why", weight: 73 });
    if (f.admin.requests)
      out.push({ id: "requests", icon: "people", tone: "brand", title: `${plural(f.admin.requests, "person wants", "people want")} to join`, reason: "Read their note and give them an answer.", pill: "To answer", href: "/admin/intake", action: "Answer", weight: 74 });
    if (f.admin.semester)
      out.push({ id: "semester", icon: "committee", tone: "warn", title: f.admin.semester === "over" ? "Close the semester" : "Start the next semester", reason: f.admin.semester === "over" ? "Its last day has passed. Closing it makes the records final and files a copy." : "Members can't log anything until it has dates.", pill: f.admin.semester === "over" ? "Ended" : "No dates", href: "/admin/semester", action: "Open", weight: f.admin.semester === "over" ? 52 : 72 });
    if (f.admin.logsToSend)
      out.push({ id: "logs", icon: "log", tone: "neutral", title: `${plural(f.admin.logsToSend, "log")} not yet sent to IOU`, reason: "Check the evidence, then export and mark them as sent.", pill: "To send", href: "/admin/activities", action: "Check", weight: 50 });
  }

  for (const j of f.admin?.missing ?? [])
    out.push({ id: `job:${j.key}`, icon: "people", tone: "warn", title: `Your committee has no ${j.key}`, reason: j.why, pill: "Nobody yet", href: "/admin/members", action: "Name one", weight: 89 });
  for (const m of f.vice?.minutes ?? [])
    out.push({ id: `sign:${m.id}`, icon: "minutes", tone: "brand", title: `Minutes: ${m.title}`, reason: "The chair wrote these, so you sign them off.", pill: "To sign", href: `/admin/meetings/${m.id}/minutes`, action: "Read", weight: 78 });
  if (f.vice?.report)
    out.push({ id: "awareness-report", icon: "awareness", tone: "brand", title: "Our Awareness Month report", reason: "Finished and waiting for your sign-off.", pill: "To sign", due: f.vice.report.deadline ? { label: shortDate(f.vice.report.deadline) } : undefined, href: "/awareness/report", action: "Read", weight: 88, at: f.vice.report.deadline });

  for (const form of f.forms?.mine ?? [])
    out.push(form.status === "signed"
      ? { id: `form:${form.id}`, icon: "log", tone: "pos", title: "Your supervisor form is signed", reason: "Download it and upload it to IOU's community service portal.", pill: "To upload", href: `/service-forms/${form.id}`, action: "Open", weight: 79 }
      : { id: `form:${form.id}`, icon: "log", tone: "warn", title: "Your supervisor form needs a change", reason: "It was sent back with a note.", pill: "Sent back", href: `/service-forms/${form.id}`, action: "Fix", weight: 79 });
  if (f.forms?.toSign)
    out.push({ id: "forms-sign", icon: "log", tone: "brand", title: `${plural(f.forms.toSign, "supervisor form")} to sign`, reason: "Students can't send their hours to IOU until you have.", pill: "To sign", href: "/officer/forms", action: "Open", weight: 86 });
  if (f.forms?.toConfirm)
    out.push({ id: "forms-confirm", icon: "log", tone: "brand", title: `Confirm IOU's approval for ${plural(f.forms.toConfirm, "form")}`, reason: "The hours count once you have checked.", pill: "To confirm", href: "/admin/service-forms", action: "Open", weight: 66 });

  for (const r of f.funding ?? []) {
    const say = {
      send: { reason: "The budget is written. Look it over and send it to the officers.", pill: "Draft", action: "Look over", weight: 48, tone: "neutral" as const },
      question: { reason: "The officers asked something before they decide.", pill: "Question", action: "Answer", weight: 87, tone: "warn" as const },
      arrived: { reason: "Funding is approved. Confirm here when the money reaches you.", pill: "Approved", action: "Open", weight: 57, tone: "pos" as const },
      report: { reason: "Tell the officers what you spent and how it went.", pill: r.late ? "Overdue" : "Report due", action: "Report", weight: r.late ? 85 : 67, tone: r.late ? ("neg" as const) : ("warn" as const) },
    }[r.step];
    out.push({ id: `funding:${r.id}`, icon: "money", title: r.title, href: `/funding/${r.id}`, due: r.due ? { label: shortDate(r.due), overdue: r.late } : undefined, at: r.due, ...say });
  }
  for (const i of f.issuesWaiting ?? [])
    out.push({ id: `issue:${i.id}`, icon: "people", tone: "warn", title: i.title, reason: "An officer needs something from you before they can go on.", pill: "To answer", href: `/requests/${i.id}`, action: "Answer", weight: 83 });

  for (const m of f.messages ?? []) {
    const left = m.reply_by ? daysTo(m.reply_by, now) : null;
    const say = { coming: ["Can you come? Say yes, maybe or no.", "Answer"], confirm: ["Read it, then confirm that you have.", "Read"], answer: ["They need a short answer from you.", "Answer"] }[m.ask] as [string, string];
    out.push({
      id: `message:${m.id}`,
      icon: "message",
      tone: m.urgent || (left ?? 0) < 0 ? "neg" : left !== null && left <= 1 ? "warn" : "brand",
      title: m.title,
      reason: say[0],
      pill: m.urgent ? "Urgent" : m.ask === "coming" ? "Invitation" : "Reply needed",
      due: m.reply_by ? { label: `Reply by ${shortDate(m.reply_by)}`, overdue: left! < 0 } : m.happens_at ? { label: dayTime(m.happens_at) } : undefined,
      href: `/announcements/${m.id}`,
      action: say[1],
      weight: m.urgent ? 95 : left !== null && left <= 1 ? 79 : m.ask === "coming" ? 59 : 71,
      at: m.reply_by ?? m.happens_at,
    });
  }

  if (f.finance?.withoutReceipt)
    out.push({ id: "receipts", icon: "money", tone: "warn", title: `${plural(f.finance.withoutReceipt, "expense")} without a receipt`, reason: "Add a photo of each receipt so the ledger can be checked.", pill: "Receipt missing", href: "/finance?show=missing", action: "Add", weight: 66 });

  for (const p of f.plans) {
    const left = daysTo(p.due, now);
    if (left > 7) continue;
    out.push({ id: `plan:${p.id}`, icon: "plan", tone: left < 0 ? "neg" : "warn", title: p.title, reason: "You are down as the owner of this.", pill: left < 0 ? "Overdue" : "Due soon", due: { label: shortDate(p.due), overdue: left < 0 }, href: "/planning", action: "Open", weight: left < 0 ? 72 : 52, at: p.due });
  }

  if (f.followUps?.due)
    out.push({ id: "follow-ups", icon: "people", tone: f.followUps.overdue ? "warn" : "brand", title: `${plural(f.followUps.due, "person", "people")} to follow up`, reason: "You met them on a visit and said you would be in touch.", pill: f.followUps.overdue ? "Overdue" : "Today", href: "/visits/people?show=due", action: "Open", weight: 68 });

  if (f.invites.length === 1) {
    const m = f.invites[0]!;
    out.push({ id: `invite:${m.id}`, icon: "meeting", tone: "brand", title: m.title, reason: "Can you come? Let the organisers know.", pill: "To answer", due: { label: dayTime(m.at) }, href: `/meetings/${m.id}`, action: "Answer", weight: 58, at: m.at });
  } else if (f.invites.length) {
    const next = f.invites[0]!;
    out.push({ id: "invites", icon: "meeting", tone: "brand", title: `${f.invites.length} meeting invitations`, reason: `Starting with ${next.title}, ${dayTime(next.at)}.`, pill: "To answer", href: "/meetings", action: "Answer", weight: 58, at: next.at });
  }

  if (f.awareness?.deadline && f.awareness.myEntries === 0) {
    const left = daysTo(f.awareness.deadline, now);
    if (left >= 0) out.push({ id: "awareness-mine", icon: "awareness", tone: left <= 7 ? "warn" : "neutral", title: `Add your part to ${f.awareness.title}`, reason: "A photo and a sentence is enough to be counted.", pill: "Your evidence", due: { label: `By ${shortDate(f.awareness.deadline)}` }, href: "/awareness", action: "Add", weight: left <= 7 ? 64 : 35, at: f.awareness.deadline });
  }
  if (f.myLogsWithoutEvidence)
    out.push({ id: "evidence", icon: "evidence", tone: "warn", title: `${plural(f.myLogsWithoutEvidence, "log")} without evidence`, reason: "IOU asks for a photo or file with every activity.", pill: "Evidence missing", href: "/activities?show=missing", action: "See", weight: 54 });
  if (f.missed)
    out.push({ id: "missed", icon: "people", tone: "brand", title: f.missed.title, reason: f.missed.reason, href: "/taking-part", action: "Open", weight: 61 });
  if (f.orientationPending)
    out.push({ id: "orientation", icon: "learn", tone: "brand", title: "Do your orientation", reason: "Ten minutes on what the committee does and what is expected of you.", pill: "Start here", href: "/orientation", action: "Start", weight: 62 });
  else if (f.roleUnread)
    out.push({ id: "your-role", icon: "learn", tone: "brand", title: `Your role: ${f.roleUnread}`, reason: "See what is yours to do, and what SCOS reminds you about.", pill: "Please read", href: "/your-role", action: "Read", weight: 91 });
  else if (f.quizPending)
    out.push({ id: "quiz", icon: "learn", tone: "neutral", title: "Take the role quiz", reason: "A few questions on who does what in a committee.", href: "/academy", action: "Start", weight: 20 });

  return out.sort((a, b) => b.weight - a.weight || (a.at ?? "9").localeCompare(b.at ?? "9"));
}
