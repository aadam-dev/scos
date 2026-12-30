/**
 * What the demo page teaches, in the order people read it, SC Officers first. Plain words and no
 * code, so the page, the share links and the tests all read the same list. The
 * exercises themselves are in components/demo.
 *
 * Every record and figure here is an example.
 */
export type DemoRole = "member" | "chair" | "treasurer" | "officer" | "judge" | "anyone";

export interface DemoRoleInfo {
  key: DemoRole;
  label: string;
  /** Who the visitor plays. */
  who: string;
  blurb: string;
}

export const DEMO_ROLES: DemoRoleInfo[] = [
  { key: "officer", label: "SC Officer", who: "Sister Noor, SC Officer", blurb: "See every committee, know what needs your attention, and decide with the facts in front of you." },
  { key: "chair", label: "Chair or secretary", who: "Kwame Boateng, chair", blurb: "Turn your members' work into one report, run meetings and events, and see what is waiting for you." },
  { key: "treasurer", label: "Treasurer", who: "Fatima Diallo, treasurer", blurb: "Keep one ledger with a receipt for every expense." },
  { key: "member", label: "Member", who: "Amina Mensah, member", blurb: "Add your work and proof, log service, and get a certificate anyone can check." },
  { key: "judge", label: "Judge", who: "You, a judge", blurb: "Score Awareness Month reports from a private link. No account needed." },
  { key: "anyone", label: "Anyone", who: "A visitor", blurb: "Check a certificate or find a committee. No account needed." },
];

export interface UseCase {
  slug: string;
  role: DemoRole;
  title: string;
  /** What it replaces or solves, in a sentence. */
  why: string;
  minutes: number;
  /** A film in content/films.ts that shows it. */
  film?: string;
  finish: { title: string; text: string; told?: string };
  /** Where to find it once signed in. */
  where: string;
}

const ALL: UseCase[] = [
  {
    slug: "add-your-evidence",
    role: "member",
    title: "Add your Awareness Month work",
    why: "Add it once, with its proof, on your phone. It goes straight into your committee's report.",
    minutes: 1,
    finish: { title: "Your work is in the report", text: "It sits in its section with your photo and caption. Nobody has to ask you for it again.", told: "Yusuf is asked to confirm that he took part, so the report can credit him." },
    where: "Awareness, then My evidence",
  },
  {
    slug: "log-your-hours",
    role: "member",
    title: "Log your service hours",
    why: "Instead of a spreadsheet you update later, write it down once, with proof, on your phone.",
    minutes: 1,
    film: "log-hours",
    finish: { title: "Your log is saved", text: "It keeps its photo with it, and SCOS adds up your hours. Your committee checks it, then sends it to IOU, who decide on the hours.", told: "Kwame, your chair, is told a new log is waiting." },
    where: "Logbook, then Log an activity",
  },
  {
    slug: "check-in",
    role: "member",
    title: "Check in to a meeting",
    why: "Attendance is taken by the people in the room, not from memory a week later.",
    minutes: 1,
    film: "run-a-meeting",
    finish: { title: "You're marked present", text: "Your attendance for the semester updates at once. If you can't come, you can say why beforehand.", told: "The chair sees your name appear on the attendance list." },
    where: "Meetings, then the meeting that is open",
  },
  {
    slug: "reply-to-an-event",
    role: "member",
    title: "Reply to an event",
    why: "Organisers know who is coming, and you get a reminder without another group message.",
    minutes: 1,
    film: "publish-an-event",
    finish: { title: "You're going", text: "It is in your events, and in your phone's calendar if you added it. If it's cancelled, SCOS tells you." },
    where: "Events, then My events",
  },
  {
    slug: "answer-a-message",
    role: "member",
    title: "Answer the officers",
    why: "What needs your answer is on your Home, not lost in a busy chat.",
    minutes: 1,
    finish: { title: "The officers have your answers", text: "You won't be reminded about these again. You can still change your reply until the webinar starts, and it is in your calendar link.", told: "The officers see that you confirmed and that you're coming." },
    where: "Announcements",
  },
  {
    slug: "get-a-certificate",
    role: "member",
    title: "Get your certificate",
    why: "A certificate with a code, so nobody has to email the committee to ask whether it is real.",
    minutes: 1,
    finish: { title: "A certificate anyone can check", text: "It counts only hours IOU has reviewed, and says so. The code opens a public page that confirms it." },
    where: "Logbook, then My reports",
  },
  {
    slug: "make-a-qr-code",
    role: "member",
    title: "Make a QR code for a flyer",
    why: "Put your committee's referral link on paper without hunting for a website to make the code.",
    minutes: 1,
    finish: { title: "Ready to print", text: "The code holds the link itself, so it keeps working for as long as the link does. SCOS tells you the smallest size to print it." },
    where: "Outreach, then QR codes",
  },
  {
    slug: "earn-your-rewards",
    role: "member",
    title: "See the rewards you've earned",
    why: "IOU's rewards for active members, with what is done and what is left, so nobody has to ask.",
    minutes: 1,
    finish: { title: "You've asked for it", text: "SCOS checked your meetings and hours, and your chair confirmed the rest. An SC Officer confirms it, and IOU gives the reward.", told: "The SC Officers see your request." },
    where: "Logbook, then My rewards",
  },
  {
    slug: "awareness-report",
    role: "chair",
    title: "Submit your Awareness Month report",
    why: "The report is built from evidence you collect during the month, not put together from chats at the end.",
    minutes: 2,
    film: "awareness-report",
    finish: { title: "Report submitted", text: "It can't be changed now, unless an SC Officer returns it with a note.", told: "The SC Officers are told it is ready to review." },
    where: "Awareness, then Our report",
  },
  {
    slug: "call-in-time",
    role: "chair",
    title: "Notice who has stopped coming",
    why: "People rarely say they are leaving. SCOS shows you after two missed meetings, while a call still helps.",
    minutes: 1,
    finish: { title: "Nobody drifted away unseen", text: "Your note stays with their name, so nobody asks them twice. Meetings missed while someone is away never count against them.", told: "The member sees the same thing on their own Home, in kinder words, and can say they are away." },
    where: "Committee, then Who's taking part",
  },
  {
    slug: "send-logs-to-iou",
    role: "chair",
    title: "Check logs and send them to IOU",
    why: "See every log with its proof in one list, rather than chasing files in chats.",
    minutes: 2,
    film: "log-hours",
    finish: { title: "Sent, not approved", text: "SCOS records that the logs went to IOU. IOU makes the decision, and you note it here when it comes.", told: "Both members are told where their logs have got to." },
    where: "Logbook, then Review logs",
  },
  {
    slug: "schedule-a-meeting",
    role: "chair",
    title: "Schedule a meeting",
    why: "The date, agenda, invitations and reminders are set up in one go.",
    minutes: 1,
    film: "run-a-meeting",
    finish: { title: "The meeting is set", text: "On the day, open check-in and show the code on a screen.", told: "All 14 members are invited, and reminded the day before." },
    where: "Meetings, then Schedule a meeting",
  },
  {
    slug: "write-the-minutes",
    role: "chair",
    title: "Write the minutes",
    why: "Decisions and actions don't get lost, because each action has a person and a date.",
    minutes: 2,
    film: "run-a-meeting",
    finish: { title: "Minutes published", text: "They can be downloaded as a PDF. The action moves to your planning board, so it is followed up.", told: "Members are told the minutes are ready." },
    where: "Meetings, then the meeting, then Minutes",
  },
  {
    slug: "publish-an-event",
    role: "chair",
    title: "Publish an event",
    why: "One page to share, with replies counted for you.",
    minutes: 1,
    film: "publish-an-event",
    finish: { title: "Your event is live", text: "Anyone with the link can see it, and members can reply. You see who is coming as they answer.", told: "Members of your committee are told about it." },
    where: "Events, then Manage events",
  },
  {
    slug: "record-a-visit",
    role: "chair",
    title: "Record a visit and follow up",
    why: "The sign-up sheet from a booth or school visit becomes a list you follow up.",
    minutes: 2,
    film: "visits",
    finish: { title: "Nobody is forgotten", text: "SCOS reminds you on the follow-up date. Only the people doing the follow-up, the chair, the secretary and the outreach lead can see contact details." },
    where: "Outreach, then Visits",
  },
  {
    slug: "ask-the-officers",
    role: "chair",
    title: "Ask the SC Officers",
    why: "Speakers, students' issues and ideas go to one place and get one answer, on the record.",
    minutes: 1,
    finish: { title: "Your request is with the officers", text: "Wait for the answer before you invite the speaker. It will be here, with the date and who decided.", told: "Every SC Officer is told. You're told when they answer." },
    where: "Committee, then Ask the officers",
  },
  {
    slug: "name-prize-winners",
    role: "chair",
    title: "Name who gets a prize",
    why: "Your committee came 1st. SCOS knows the prizes, so you only choose the members who earned them.",
    minutes: 1,
    finish: { title: "Your winners are named", text: "Each member picks between the two prizes. An SC Officer confirms it and sends it to IOU, who give the prize.", told: "The four members are told they have a prize to choose." },
    where: "Awareness, then Results",
  },
  {
    slug: "close-the-semester",
    role: "chair",
    title: "Close the semester",
    why: "The next chair starts with a complete record, not a folder of loose files.",
    minutes: 1,
    finish: { title: "The semester is closed", text: "Its logs, hours and attendance are locked, and a full record is filed. Only an SC Officer can reopen it, with a reason.", told: "The committee is told." },
    where: "Committee, then Semester",
  },
  {
    slug: "record-an-expense",
    role: "treasurer",
    title: "Record an expense",
    why: "One balance everyone can trust, with the receipt beside each amount.",
    minutes: 1,
    film: "treasurer",
    finish: { title: "The balance is up to date", text: "The receipt stays with the entry. Changes are kept in its history, so the ledger can always be explained.", told: "The chair is told about the entry." },
    where: "Finance, then Ledger",
  },
  {
    slug: "ask-for-funding",
    role: "treasurer",
    title: "Ask IOU to fund a programme",
    why: "Type prices in your own currency, and the officers get a clear budget in dollars before anything is spent.",
    minutes: 2,
    finish: { title: "The budget is with the officers", text: "They can approve it, lower a line or ask you a question. When the money arrives, it goes into your ledger.", told: "Every SC Officer is told, with the amount. You're told what they decide." },
    where: "Finance, then Funding",
  },
  {
    slug: "compare-committees",
    role: "officer",
    title: "See which committees need you",
    why: "One page instead of asking every chair how things are going.",
    minutes: 1,
    film: "officer-desk",
    finish: { title: "You know who to call, and why", text: "The rules are the same for everyone and written on the page. There is no hidden score." },
    where: "Officer, then Officer desk",
  },
  {
    slug: "return-a-report",
    role: "officer",
    title: "Return a report with a note",
    why: "Clear feedback in the right place, with nothing lost in email.",
    minutes: 1,
    film: "awareness-report",
    finish: { title: "Returned with your note", text: "The committee can edit the report and send it again. Your note stays with it.", told: "The chair and secretary are told at once." },
    where: "Awareness, then All committees",
  },
  {
    slug: "see-who-is-falling-away",
    role: "officer",
    title: "See who is falling away, and why",
    why: "Members go quiet long before a committee does. See it in every committee, judged by the same rules.",
    minutes: 1,
    finish: { title: "You know who, and why", text: "Each reason comes from the register and the logbook, so anyone can check it. SCOS never removes or penalises anyone. People decide." },
    where: "Officer, then Committees",
  },
  {
    slug: "send-a-message",
    role: "officer",
    title: "Tell every committee, and see who saw it",
    why: "Write once instead of posting in every WhatsApp group, then remind only the people who haven't replied.",
    minutes: 1,
    finish: { title: "Everyone has it, and you can prove it", text: "You see who opened it and who is coming, committee by committee. SCOS also reminds people the day before a reply is due.", told: "Each person is told in SCOS, and on their phone if they switched alerts on." },
    where: "Officer, then Messages",
  },
  {
    slug: "decide-a-budget",
    role: "officer",
    title: "Decide on a budget",
    why: "See what is left to give and what each part costs, then approve all of it, some of it or none.",
    minutes: 1,
    finish: { title: "Your decision is made", text: "The committee sees each line as you approved it, with your reason. They report back on what they spent.", told: "The committee's chair and treasurer are told, with your note." },
    where: "Officer, then Funding",
  },
  {
    slug: "answer-an-issue",
    role: "officer",
    title: "Follow a student's issue to the end",
    why: "One officer takes it, so it isn't answered twice or forgotten in a chat.",
    minutes: 1,
    finish: { title: "The issue is solved", text: "The whole conversation stays with it. If it wasn't solved after all, a reply opens it again.", told: "The person who sent it is told each time you reply." },
    where: "Officer, then Requests",
  },
  {
    slug: "agree-the-ranking",
    role: "officer",
    title: "Agree the ranking and publish",
    why: "The all-rep meeting discusses the few close calls, because the sums are already done.",
    minutes: 2,
    film: "judging",
    finish: { title: "Results published", text: "Everyone sees the top 10 and the honourable mentions. Each committee sees its own marks, and only the top places are shown.", told: "Every committee is told the results are out." },
    where: "Awareness, then Judging",
  },
  {
    slug: "all-rep-meeting",
    role: "officer",
    title: "Hold an All Rep meeting",
    why: "Every committee in one call, with attendance that counts towards each member's rewards.",
    minutes: 1,
    finish: { title: "Check-in is open", text: "People type the code you read out. Coming to both All Rep meetings counts towards their rewards.", told: "Every member was told the date when you planned it." },
    where: "Officer, then All Rep meetings",
  },
  {
    slug: "read-the-audit-trail",
    role: "officer",
    title: "See who changed what",
    why: "Questions are settled by the record, not by who remembers best.",
    minutes: 1,
    finish: { title: "Every change is kept", text: "Nobody can edit or delete this history, not even an officer. You can export it to Excel." },
    where: "Officer, then Audit trail",
  },
  {
    slug: "download-the-report-pack",
    role: "officer",
    title: "Download the semester report",
    why: "A whole semester for the university, without collecting a single file.",
    minutes: 1,
    film: "officer-desk",
    finish: { title: "Ready to share", text: "The PDF has the semester at a glance, every committee compared, and how it was all counted. The Excel file has the figures." },
    where: "Officer, then Report pack",
  },
  {
    slug: "score-a-report",
    role: "judge",
    title: "Score a report",
    why: "Every judge uses the same questions, and a 3 means the same thing to each of them.",
    minutes: 2,
    film: "judging",
    finish: { title: "Your scores are in", text: "Other judges can't see them until judging closes. You can change them until then. Your own committee's report is never given to you." },
    where: "The private link an SC Officer sends you",
  },
  {
    slug: "check-a-certificate",
    role: "anyone",
    title: "Check a certificate",
    why: "An employer or another university can confirm it in seconds.",
    minutes: 1,
    finish: { title: "Confirmed", text: "The page shows whose it is, what it says, and whether it still stands. If a certificate is withdrawn, the page says so at once." },
    where: "The Check a certificate page, or the code's QR",
  },
  {
    slug: "find-a-committee",
    role: "anyone",
    title: "Find a committee on the map",
    why: "Students can find the committee near them. Palestine is always on the map, and always labelled.",
    minutes: 1,
    film: "map",
    finish: { title: "Found", text: "Each committee has its own page with its upcoming events and how to join. Members' names are never shown." },
    where: "The Map page",
  },
];

/** Grouped by role, in the order the roles are shown, so "next" always follows the page. */
export const USE_CASES: UseCase[] = DEMO_ROLES.flatMap((r) => ALL.filter((u) => u.role === r.key));

export const findUseCase = (slug: string) => USE_CASES.find((u) => u.slug === slug) ?? null;
export const casesFor = (role: DemoRole) => USE_CASES.filter((u) => u.role === role);
