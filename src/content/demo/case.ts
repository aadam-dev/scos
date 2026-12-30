import type { DemoRole } from "./use-cases";

/**
 * The case for SCOS, in the order /demo makes it. Every line must be true of SCOS as it works
 * today: no figures we can't show, no quotes, and nothing that suggests a committee already uses it.
 */
export const SECTIONS = [
  { id: "why", label: "Why" },
  { id: "how", label: "How it works" },
  { id: "for-you", label: "For you" },
  { id: "trust", label: "Trust" },
  { id: "try", label: "Try it" },
  { id: "questions", label: "Questions" },
] as const;

/** The main point: committee work goes in once, with its proof, and comes out as the report. */
export const FLOW: { what: string; today: string; scos: string }[] = [
  { what: "The photos", today: "Sent to a WhatsApp group, among everything else.", scos: "Added to the activity by the member, each with a caption." },
  { what: "Who took part", today: "Asked in the chat, then written down by hand.", scos: "Teammates are tagged, and each confirms they were there." },
  { what: "The report", today: "Someone copies it all into a document at the end.", scos: "The activity takes its place in the report, with its photos and figures." },
  { what: "What is missing", today: "Another round of messages to find out.", scos: "A checklist shows what is left before it can be sent." },
  { what: "The review", today: "The file goes back and forth with changes.", scos: "Officers accept it, or return it with a note, in the same place." },
];

export const PROBLEMS: { what: string; today: string; scos: string }[] = [
  { what: "Oversight", today: "To know how a committee is doing, an officer asks its chair and puts the answers together.", scos: "Every committee is on one dashboard, with its activities, hours, meetings and report. Those that need attention come first." },
  { what: "Service hours", today: "Members fill in a spreadsheet later, from memory. Some of the work is never written down.", scos: "Being marked present adds the hours to the member's logbook, with the register or a photo as proof." },
  { what: "Supervisor forms", today: "Copy the form in Canva, fill it in, send it for checking, sign it, send it back.", scos: "SCOS fills the form from the logbook. The SC Officer checks it, grades it and signs it in one place." },
  { what: "Meetings", today: "Minutes and attendance are kept wherever the secretary keeps them.", scos: "Set the day once. Invitations, check-in, minutes and actions follow, with reminders until they are done." },
  { what: "Updates and requests", today: "News goes to each WhatsApp group in turn, and the answers come back in as many places.", scos: "Write it once. Replies are counted by committee, and each request has one officer, one status and one answer." },
  { what: "Member engagement", today: "In a busy committee, it is easy to miss that someone has stopped coming.", scos: "The chair sees it after two missed meetings, with the reason, and can get in touch." },
  { what: "Handover", today: "When a chair leaves, the records leave with them.", scos: "The record belongs to the committee. The next chair starts with all of it." },
];

/** One activity in Awareness Month, from a member's phone to the published result. */
export const JOURNEY: { name: string; who: string; text: string; shows: [string, string][] }[] = [
  { name: "Amina adds her work", who: "Amina, a member", text: "After a school visit she adds the photos on her phone, says what happened, and tags the two people who went with her.", shows: [["Activity", "School visit"], ["Proof", "3 photos, each with a caption"], ["Tagged", "Yusuf and Khadija"]] },
  { name: "Her teammates confirm", who: "Yusuf and Khadija", text: "Each is told they were tagged, and says whether they took part. The report credits the ones who confirm.", shows: [["Yusuf", "Took part"], ["Khadija", "Took part"], ["Status", "Ready for the report"]] },
  { name: "The report takes shape", who: "Kwame, the chair", text: "The visit is already in its section, with its photos. Figures are counted from the evidence. The team writes the summary and the lessons together.", shows: [["Team activities", "In the report"], ["Figures", "Counted, not typed"], ["Still to do", "Shown in a checklist"]] },
  { name: "The SC Officer reviews it", who: "Sister Noor", text: "She sees where every committee's report has got to, opens this one, and accepts it or returns it with a note.", shows: [["Reports", "Every committee, one page"], ["This one", "Accepted"], ["If not", "Returned, with a note"]] },
  { name: "Judges score it", who: "The judges", text: "Each reads the report beside the same questions and scores it. Nobody scores their own committee.", shows: [["Questions", "The same for everyone"], ["Result", "The judges' average"], ["Close calls", "Shown for discussion"]] },
  { name: "The work stays on record", who: "The whole committee", text: "Results are published in SCOS, and the report stays with the committee, whoever is chair next.", shows: [["Results", "Published to committees"], ["Report", "Can be downloaded as a PDF"], ["Next chair", "Starts with all of it"]] },
];

export const FOR_YOU: { role: DemoRole; title: string; points: string[]; picture: string; alt: string; first: string; go: string }[] = [
  { role: "officer", title: "SC Officers", points: ["See every committee and its activities on one dashboard, with what needs your attention first.", "Follow each Awareness Month report from first draft to accepted.", "Check supervisor forms, decide budgets and answer requests in the same place."], picture: "officer", alt: "The officer desk: every committee compared, with its status and the reasons", first: "compare-committees", go: "See every committee" },
  { role: "chair", title: "Chairs and secretaries", points: ["Your Awareness Month report builds itself from the work your members add.", "Set the meeting day once. Invitations, check-in, minutes and reminders follow.", "See what is waiting for you, and who might need a call.", "Hand over a complete record when your term ends."], picture: "chair", alt: "Who's taking part: two members worth a call, each with the reason", first: "awareness-report", go: "Submit a report" },
  { role: "treasurer", title: "Treasurers", points: ["One balance, with a receipt beside each amount.", "Ask IOU for funding with a clear budget. Type prices in your own currency.", "Every change is kept, so the ledger can always be explained."], picture: "treasurer", alt: "The ledger: the balance, then each entry with its receipt", first: "record-an-expense", go: "Record an expense" },
  { role: "member", title: "Members", points: ["Add your work and proof from your phone, once, and be credited for it.", "Your hours are written down when you turn up.", "A certificate that anyone can check."], picture: "member", alt: "A member's logbook, with the hours and proof of each activity", first: "add-your-evidence", go: "Add your work" },
  { role: "judge", title: "Awareness Month judges", points: ["Open a private link. You don't need an account.", "Read each report beside the questions you score it on.", "You never score your own committee."], picture: "judge", alt: "The ranking after judging, with each committee's average", first: "score-a-report", go: "Score a report" },
];

export const TRUST: { title: string; text: string }[] = [
  { title: "IOU still decides", text: "SCOS never approves service hours, and never gives a prize. It keeps the record and shows what IOU decided." },
  { title: "The same rules for everyone", text: "Each committee and member is measured the same way. Every status gives its reasons, and there is no hidden score." },
  { title: "People see only what their role allows", text: "Proof is seen only by those who need to check it. If someone says why they are away, only their chair and secretary can read it." },
  { title: "Every change is kept", text: "Who changed what, and when. Nobody can edit or delete that history, not even an SC Officer." },
  { title: "Palestine is on the map", text: "SCOS draws its own map of the committees, and Palestine is named on it." },
];

export const QUESTIONS: [string, string][] = [
  ["Is anyone using it yet?", "No. SCOS is built and tested, but no committee has started. We want the SC team's view first."],
  ["Is this an IOU product?", "No. It is an independent project by an IOU student, and its documents say so. IOU has not been asked to approve anything yet."],
  ["What would it cost?", "Trying it costs nothing. If IOU wanted it for every committee, the running costs would need to be agreed with IOU first."],
  ["Who would run it?", "Aadam, the student who built it, looks after it today. Who runs it in the long term is a decision to make with IOU before committees rely on it."],
  ["What if it stopped one day?", "Semester records, reports and signed forms can be downloaded as PDF or Excel files, so a committee can keep its own copies."],
  ["Does it replace our WhatsApp groups?", "Not for chatting. It takes over the work that gets lost there: proof, reports, forms, requests and news that needs an answer. You can still share a link to any message on WhatsApp."],
  ["Is it fair to track who is taking part?", "Members see their own status first, in kind words, with the reasons. Excused absences never count, and anyone can say they'll be away. It is there so somebody calls, not so somebody is punished."],
  ["Who can see a member's records?", "Their own committee can see their logs. Only the member, the chair and the secretary see the proof, and SC Officers do once a log or form has been sent on. Public pages never list members."],
  ["Is it hard to learn?", "Each role has a short orientation, a list of what is theirs to do, and guides that point at the right button. The exercises on this page use the same screens."],
  ["Does it work on a phone?", "Yes, everything does. If you lose your connection while writing a log, it is kept on the phone and sent later."],
  ["Which languages?", "English for now. Others can follow once they are properly translated."],
];

export const ASK: [string, string][] = [
  ["Try it", "Pick your role and do two or three exercises."],
  ["Tell us what you think", "What works, what doesn't, and what is missing."],
  ["Say if you'd want it", "Would a system like this help the Student Committees?"],
];
