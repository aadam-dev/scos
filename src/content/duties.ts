/**
 * Who does what on SCOS. **The only place a duty is written down.** The orientation,
 * Your role, the public Roles page and docs/manual/roles.md (scripts/roles-doc.mjs)
 * all read from here, so a change reaches every one of them.
 *
 * `prompted` means SCOS itself puts it on Home or sends a reminder. The rest depend
 * on the person, and the page says so. No imports, so plain Node can read it.
 */
export type JobKey =
  | "member" | "chair" | "vice_chair" | "secretary" | "assistant_secretary"
  | "treasurer" | "assistant_treasurer" | "outreach" | "events" | "it" | "officer";

export const WHENS = ["As it happens", "Every week", "Every month", "Awareness Month", "Every semester"] as const;
export type When = (typeof WHENS)[number];

export interface Duty {
  when: When;
  title: string;
  text: string;
  /** The page it is done on. Always one this job can open. */
  href?: string;
  prompted?: boolean;
}

export interface Job {
  key: JobKey;
  title: string;
  /** One sentence: what goes wrong if nobody does this. */
  purpose: string;
  duties: Duty[];
  /** Limits worth knowing before someone relies on this person. */
  limits: string[];
}

export const JOBS: Job[] = [
  {
    key: "member",
    title: "Member",
    purpose: "You do the service, and make sure there is a record of it.",
    duties: [
      { when: "As it happens", title: "Check in at every meeting", text: "It counts as attendance, and the time goes in your logbook.", href: "/meetings/live", prompted: true },
      { when: "As it happens", title: "Log what nobody else recorded", text: "Say who was there, and their hours are added too.", href: "/activities/new" },
      { when: "As it happens", title: "Add a photo or file", text: "IOU asks for proof. One photo covers everyone on the log.", href: "/activities", prompted: true },
      { when: "As it happens", title: "Answer invitations and messages", text: "Say yes, maybe or no, so nobody has to chase you.", href: "/announcements", prompted: true },
      { when: "As it happens", title: "Say when you'll be away", text: "Exams, illness, travel. Meetings you miss until then don't count against you.", href: "/taking-part" },
      { when: "Every week", title: "Do the tasks given to you", text: "They come from the minutes and the planning board, with a date.", href: "/planning", prompted: true },
      { when: "Awareness Month", title: "Add your part", text: "A photo and a sentence on what you did is enough.", href: "/awareness", prompted: true },
      { when: "Every semester", title: "Send your supervisor form", text: "Choose your logs and send them to be signed. SCOS doesn't send it for you.", href: "/service-forms" },
      { when: "Every semester", title: "Upload the signed form to IOU", text: "Only you can: it goes in from your own IOU account. Then record IOU's answer in SCOS.", href: "/service-forms", prompted: true },
    ],
    limits: ["IOU decides on your hours. Until it approves them, they are only claimed.", "Your chair, your secretary and the SC Officers can see your logs and attendance."],
  },
  {
    key: "chair",
    title: "Chair",
    purpose: "You answer to IOU for the committee, and make sure every other job has someone doing it.",
    duties: [
      { when: "As it happens", title: "Answer people who want to join", text: "Read their note, then accept or decline.", href: "/admin/intake", prompted: true },
      { when: "As it happens", title: "Give every job to someone", text: "Name a secretary and a treasurer first. Your own logs wait until there is a secretary.", href: "/admin/members", prompted: true },
      { when: "As it happens", title: "Tick who came to each event", text: "Their hours are added from this list, so nobody is counted without it.", href: "/admin/events", prompted: true },
      { when: "As it happens", title: "Take problems to the SC Officers", text: "Students' issues, and any speaker, before you invite them.", href: "/requests" },
      { when: "Every week", title: "Check logs and mark them sent to IOU", text: "Look at the proof. The secretary marks your own.", href: "/admin/activities", prompted: true },
      { when: "Every week", title: "Confirm what IOU approved", text: "When a member says IOU approved their form, check it. Only then do the hours count.", href: "/admin/service-forms", prompted: true },
      { when: "Every week", title: "Follow up on member engagement", text: "SCOS shows who has started missing meetings, and why. Call them, and note it.", href: "/admin/taking-part", prompted: true },
      { when: "Every month", title: "Hold the meeting", text: "Set the day once. Open check-in at the start and end the meeting when it's over.", href: "/meetings/regular", prompted: true },
      { when: "Every month", title: "Sign off the minutes", text: "Read what the secretary wrote, then publish it or send it back.", href: "/admin/meetings", prompted: true },
      { when: "Every month", title: "Send budgets to the SC Officers", text: "The treasurer can prepare one, but you or the secretary send it.", href: "/funding", prompted: true },
      { when: "Awareness Month", title: "Sign off and submit the report", text: "One report for the committee, before the deadline.", href: "/awareness/report", prompted: true },
      { when: "Awareness Month", title: "Name who gets each prize", text: "If your committee places, choose the members who earned one.", href: "/awareness/results", prompted: true },
      { when: "Every semester", title: "Confirm members for rewards", text: "SCOS counts meetings and hours. You confirm the parts it can't count.", href: "/admin/rewards" },
      { when: "Every semester", title: "Close the semester and hand over", text: "Closing makes the records final. Handover passes them to the next team.", href: "/admin/semester", prompted: true },
    ],
    limits: ["You can't mark or confirm your own hours.", "You can't sign off minutes you wrote. The vice chair does, or an SC Officer."],
  },
  {
    key: "vice_chair",
    title: "Vice chair",
    purpose: "You are the second pair of eyes when the chair has done the writing.",
    duties: [
      { when: "Every week", title: "Follow up late tasks", text: "The planning board shows what is overdue and who has it.", href: "/planning" },
      { when: "Every month", title: "Sign off minutes the chair wrote", text: "Read them, then publish them or send them back.", href: "/meetings", prompted: true },
      { when: "Awareness Month", title: "Sign off a report the chair prepared", text: "Nobody signs off a report they sent for sign-off themselves.", href: "/awareness/report", prompted: true },
    ],
    limits: ["SCOS doesn't pass the chair's work to you when they are away. If you need to run things, ask to be made Secretary or Chair for that time."],
  },
  {
    key: "secretary",
    title: "Secretary",
    purpose: "You keep the record. If it isn't written down, IOU can't see that it happened.",
    duties: [
      { when: "As it happens", title: "Take the register", text: "Open check-in, then mark anyone who couldn't check in. Hours come from it.", href: "/admin/attendance", prompted: true },
      { when: "As it happens", title: "Tick who came to each event", text: "You or the chair. Their hours are added from this list.", href: "/admin/events", prompted: true },
      { when: "As it happens", title: "Answer people who want to join", text: "You or the chair. They are told either way.", href: "/admin/intake", prompted: true },
      { when: "Every week", title: "Check logs and mark them sent to IOU", text: "You also mark the chair's logs. The chair marks yours.", href: "/admin/activities", prompted: true },
      { when: "Every week", title: "Confirm what IOU approved", text: "You or the chair, and always the chair's own form.", href: "/admin/service-forms", prompted: true },
      { when: "Every week", title: "Follow up on member engagement", text: "Call anyone at risk, you or the chair. Note it, so nobody is asked twice.", href: "/admin/taking-part", prompted: true },
      { when: "Every month", title: "Say whether the meeting took place", text: "If it didn't, give the reason. The SC Officers can read it.", href: "/meetings", prompted: true },
      { when: "Every month", title: "Write the minutes and send them for sign-off", text: "Mark everyone first. Give each action a person and a date.", href: "/admin/meetings", prompted: true },
      { when: "Awareness Month", title: "Put the report together", text: "Fill the gaps, then send it to the chair to sign off.", href: "/awareness/report", prompted: true },
      { when: "Every semester", title: "Keep files worth passing on", text: "Give each one a clear name, so the next team can find it.", href: "/admin/archive" },
    ],
    limits: ["You can't mark or confirm your own hours.", "You write the minutes. Someone else signs them off."],
  },
  {
    key: "assistant_secretary",
    title: "Assistant secretary",
    purpose: "You lighten the secretary's load.",
    duties: [
      { when: "As it happens", title: "Remind people to add their proof", text: "Ask on the day, while the photos are still on their phones." },
      { when: "Every month", title: "Write the minutes when asked", text: "Whoever schedules the meeting can choose you to write them. It then shows on your Home.", href: "/meetings", prompted: true },
    ],
    limits: ["This position doesn't open the committee's tools. You get the minutes of a meeting only when you are chosen to write them."],
  },
  {
    key: "treasurer",
    title: "Treasurer",
    purpose: "You make sure anyone can see where the money came from and where it went.",
    duties: [
      { when: "As it happens", title: "Record money in and out", text: "On the day. In another currency, check the exchange rate first: SCOS doesn't look it up.", href: "/finance" },
      { when: "As it happens", title: "Add a receipt to every expense", text: "A clear photo is enough.", href: "/finance?show=missing", prompted: true },
      { when: "As it happens", title: "Prepare budgets for IOU", text: "Price each line. The chair or secretary sends it.", href: "/funding" },
      { when: "As it happens", title: "Confirm when funding arrives", text: "It then goes into the ledger.", href: "/funding", prompted: true },
      { when: "Every month", title: "Give the balance at the meeting", text: "Read it from the ledger.", href: "/finance" },
      { when: "Awareness Month", title: "Fill in the report's funds section", text: "What was raised, spent and left.", href: "/awareness/report" },
      { when: "Every semester", title: "Report on funded programmes", text: "Within two weeks of each one. Late reports are shown when you next ask.", href: "/funding", prompted: true },
    ],
    limits: ["You can prepare a budget, but not send it.", "SCOS records money. It never moves any."],
  },
  {
    key: "assistant_treasurer",
    title: "Assistant treasurer",
    purpose: "You help the treasurer keep up.",
    duties: [
      { when: "As it happens", title: "Collect receipts", text: "Send them to the treasurer the same day." },
      { when: "Every month", title: "Count the money with the treasurer", text: "Two people should agree on the balance." },
    ],
    limits: ["This position doesn't open the ledger. If you need to record money, ask to be made Treasurer."],
  },
  {
    key: "outreach",
    title: "Student outreach",
    purpose: "You make sure nobody you met is forgotten.",
    duties: [
      { when: "As it happens", title: "Record each visit and who went", text: "Their hours are added from the names.", href: "/visits" },
      { when: "As it happens", title: "Add the people you met", text: "Only those who agreed to hear from you.", href: "/visits" },
      { when: "Every week", title: "Give each person someone to follow up", text: "Choose a name and a date. SCOS reminds that person on the day.", href: "/visits/people" },
      { when: "Every week", title: "Call the people given to you", text: "Write down how it went.", href: "/visits/people?show=due", prompted: true },
    ],
    limits: ["You can see every contact's details. Use them only for follow-up.", "Don't promise admission or scholarships. IOU decides."],
  },
  {
    key: "events",
    title: "Events",
    purpose: "You plan the event, and make sure it leaves a record.",
    duties: [
      { when: "As it happens", title: "Plan it on the board", text: "Give each task a person and a date.", href: "/planning" },
      { when: "As it happens", title: "Have the speaker approved first", text: "Ask the SC Officers before you invite anyone.", href: "/requests" },
      { when: "As it happens", title: "Give the chair the names and photos", text: "The same day, so they can tick who came." },
    ],
    limits: ["This position doesn't publish events. The chair or secretary does, from what you give them."],
  },
  {
    key: "it",
    title: "IT support",
    purpose: "You get people signed in and unstuck.",
    duties: [
      { when: "As it happens", title: "Help people sign in", text: "They must use the Google account the chair has for them." },
      { when: "As it happens", title: "Help people install SCOS", text: "On an iPhone, it goes on the home screen before alerts will work.", href: "/profile" },
      { when: "As it happens", title: "Report what is broken", text: "Say what you pressed, what happened and which phone.", href: "/contact" },
    ],
    limits: ["Never ask for a password or sign in as someone else.", "This position doesn't open the committee's tools."],
  },
  {
    key: "officer",
    title: "SC Officer",
    purpose: "You look after every committee, and decide what they can't decide alone.",
    duties: [
      { when: "As it happens", title: "Sign students' supervisor forms", text: "Check the work, grade it and sign, or send it back with a reason. Students can't upload their hours until you do.", href: "/officer/forms", prompted: true },
      { when: "As it happens", title: "Answer students' issues and requests", text: "Take one, reply and mark it solved. Speakers wait for your yes.", href: "/officer/requests", prompted: true },
      { when: "As it happens", title: "Decide on budgets", text: "Approve, lower a line or decline. Your reason is shown to the committee.", href: "/officer/funding", prompted: true },
      { when: "As it happens", title: "Write to committees once", text: "Then see who opened it, and remind only those who haven't replied.", href: "/officer/messages" },
      { when: "Every week", title: "See which committees need you", text: "The desk gives the reason beside each one, and how engaged its members are.", href: "/officer", prompted: true },
      { when: "Every month", title: "Check who isn't meeting", text: "Read why a meeting didn't happen, then get in touch.", href: "/officer/meetings", prompted: true },
      { when: "Awareness Month", title: "Accept or return every report", text: "Always with a note when you return one.", href: "/officer/awareness", prompted: true },
      { when: "Awareness Month", title: "Run the judging", text: "Choose the judges, settle the ranking, then publish it.", href: "/officer/awareness/judging" },
      { when: "Awareness Month", title: "Confirm prizes", text: "Once the person is named and has picked.", href: "/officer/awareness/judging", prompted: true },
      { when: "Every semester", title: "Hold the All Rep meetings", text: "Show the check-in code. Attendance counts towards rewards.", href: "/officer/all-rep" },
      { when: "Every semester", title: "Confirm members' rewards", text: "Then record when IOU gave them.", href: "/officer/rewards", prompted: true },
      { when: "Every semester", title: "Set the funds there are to give", text: "Budgets are decided against this amount.", href: "/officer/funding" },
      { when: "Every semester", title: "Share the semester report", text: "One document covering every committee.", href: "/officer/report" },
    ],
    limits: ["You sign as supervisor. IOU still decides on hours and prizes.", "You can't sign your own form.", "What you change or export is kept in the audit trail with your name."],
  },
];

export const jobOf = (key: string) => JOBS.find((j) => j.key === key);

export interface Holder {
  role?: string | null;
  position?: string | null;
  platform_role?: string | null;
  sandbox_view?: string | null;
}

/** Every job this person holds, the most particular first. Everyone on a committee is also a member. */
export function jobsFor(p: Holder): Job[] {
  if (p.platform_role === "officer" || p.sandbox_view === "officer") return [jobOf("officer")!];
  const keys = [p.role === "chair" || p.role === "secretary" ? p.role : null, p.position && p.position !== "none" ? p.position : null, "member"];
  return keys.flatMap((k) => (k ? (jobOf(k) ?? []) : []));
}

/** What someone has read is kept as this. A different value means their job has changed since. */
export const roleKey = (p: Holder) => jobsFor(p).map((j) => j.key).join("+");

/** "Chair and Treasurer", "Member". */
export const jobTitle = (p: Holder) => {
  const jobs = jobsFor(p).filter((j) => j.key !== "member");
  return jobs.length ? jobs.map((j) => j.title).join(" and ") : "Member";
};

/** Jobs a committee can't do without, because someone else's work stops there. */
export const NEEDED = [
  { key: "secretary", why: "The chair's own logs can't be marked without one." },
  { key: "treasurer", why: "Nobody is keeping the ledger and its receipts." },
] as const;

export const missingJobs = (people: Holder[]) => NEEDED.filter((n) => !people.some((p) => jobsFor(p).some((j) => j.key === n.key)));
