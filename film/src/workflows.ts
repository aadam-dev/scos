/**
 * Role workflow films F1..F8. Each is a short, single-task film that mirrors a
 * page of the manual and rows of docs/testing/use-cases.md.
 *
 * Plain data — no Remotion imports. Keep ids and slugs in sync with
 * src/content/films.ts (a unit test enforces it) and film/scripts/render-workflows.mjs.
 */
import type { Scene } from "./script";

export type WorkflowFilm = {
  /** "F1".."F8" — also the Remotion composition id. */
  id: string;
  slug: string;
  title: string;
  /** Role label shown on screen. */
  who: string;
  promise: string;
  /** Use cases demonstrated, from docs/testing/use-cases.md. */
  useCases: string[];
  scenes: Scene[];
};

export const WORKFLOWS: WorkflowFilm[] = [
  {
    id: "F1",
    slug: "member-hours",
    title: "Log community-service hours",
    who: "Member",
    promise: "Evidence in, approved hours out, PDF for IOU.",
    useCases: ["UC-M-01", "UC-M-02", "UC-C-01"],
    scenes: [
      { id: "open", kicker: "Member", headline: "Log your hours", route: "/activities/new", narration: "You helped at an outreach booth. Open the logbook and add the activity.", seconds: 8 },
      { id: "fill", kicker: "Step 1", headline: "Describe the activity", body: "Title · date · duration · on-ground or virtual", route: "/activities/new", narration: "Enter what you did, when, and for how long. Attach a photo or link as evidence.", seconds: 10 },
      { id: "pending", kicker: "Step 2", headline: "Pending review", route: "/activities", narration: "Submit. The activity shows as pending until your chair reviews it.", seconds: 8 },
      { id: "approve", kicker: "Chair", headline: "Approved", body: "Hours now count.", route: "/admin/activities", narration: "Your chair approves it. Only approved hours count toward your total.", seconds: 8 },
      { id: "pdf", kicker: "Step 3", headline: "Export your PDF", route: "/reports", narration: "Export your community-service PDF, ready for IOU review.", seconds: 8 },
    ],
  },
  {
    id: "F2",
    slug: "chair-meeting",
    title: "Run a meeting",
    who: "Chair",
    promise: "Attendance and structured minutes, exported as a PDF.",
    useCases: ["UC-C-03", "UC-C-04", "UC-SEC-01"],
    scenes: [
      { id: "create", kicker: "Chair", headline: "Create the meeting", route: "/admin/meetings", narration: "Create the meeting with a date, time and agenda.", seconds: 8 },
      { id: "attendance", kicker: "Step 1", headline: "Take attendance", body: "Present · absent · excused", route: "/meetings/live", narration: "Mark each member present, absent or excused, by button or by code.", seconds: 9 },
      { id: "minutes", kicker: "Step 2", headline: "Record structured minutes", body: "Discussion · decisions · action items with owners", route: "/admin/meetings", narration: "Fill in discussion, decisions and action items, each with an owner and a due date.", seconds: 11 },
      { id: "export", kicker: "Step 3", headline: "Export the minutes", route: "/admin/meetings", narration: "Export a PDF for the archive. Action items sync back to planning.", seconds: 8 },
    ],
  },
  {
    id: "F3",
    slug: "publish-event",
    title: "Publish an event",
    who: "Chair",
    promise: "Public calendar, RSVPs, calendar invites and a WhatsApp message.",
    useCases: ["UC-C-05", "UC-M-03", "UC-M-04", "UC-P-04"],
    scenes: [
      { id: "new", kicker: "Chair", headline: "Create the event", route: "/admin/events", narration: "Add the title, date, time zone and where to join.", seconds: 8 },
      { id: "publish", kicker: "Step 1", headline: "Publish", body: "Drafts stay private.", route: "/admin/events", narration: "Publish when ready. Only published events reach the public calendar.", seconds: 8 },
      { id: "rsvp", kicker: "Member", headline: "RSVP", route: "/events", narration: "Members RSVP going, maybe or can't go, and download a calendar invite.", seconds: 9 },
      { id: "share", kicker: "Step 2", headline: "Share on WhatsApp", route: "/events", narration: "Copy the ready-made message, or open WhatsApp directly.", seconds: 8 },
    ],
  },
  {
    id: "F4",
    slug: "awareness-submit",
    title: "Submit Awareness Month",
    who: "Chair",
    promise: "One structured report per cycle — draft, submit, resubmit.",
    useCases: ["UC-C-06", "UC-C-07", "UC-C-09", "UC-SEC-02"],
    scenes: [
      { id: "cycle", kicker: "Chair", headline: "The cycle is open", body: "Deadline shown at the top.", route: "/admin/awareness", narration: "An officer has opened the cycle. Your deadline is on the page.", seconds: 8 },
      { id: "draft", kicker: "Step 1", headline: "Save a draft", body: "Activities · reach · funds · lessons", route: "/admin/awareness", narration: "Fill in activities, reach, funds and lessons. Save a draft as often as you like.", seconds: 11 },
      { id: "submit", kicker: "Step 2", headline: "Submit before the deadline", route: "/admin/awareness", narration: "Submit. The report locks while the officer reviews it.", seconds: 8 },
      { id: "returned", kicker: "If returned", headline: "Read the note, fix, resubmit", body: "returned → submitted", route: "/admin/awareness", narration: "If it comes back, read the officer's note, edit, and submit again.", seconds: 10 },
    ],
  },
  {
    id: "F5",
    slug: "officer-review",
    title: "Review every SC",
    who: "IOU SC Officer",
    promise: "Open a cycle, then accept or return each report with a note.",
    useCases: ["UC-O-01", "UC-O-02", "UC-O-03", "UC-O-04"],
    scenes: [
      { id: "open", kicker: "Officer", headline: "Open the cycle", body: "Title · dates · deadline", route: "/officer/awareness", narration: "Open the Awareness cycle with its dates and deadline. Every chair sees it at once.", seconds: 9 },
      { id: "board", kicker: "Step 1", headline: "One review board", body: "Filter by status or committee.", route: "/officer/awareness", narration: "As reports arrive, they appear on one board. Filter by status or committee.", seconds: 9 },
      { id: "return", kicker: "Step 2", headline: "Return with a note", route: "/officer/awareness", narration: "If something is missing, return the report with a specific note.", seconds: 9 },
      { id: "accept", kicker: "Step 3", headline: "Accept", body: "Final. Members of that committee can read it.", route: "/officer/awareness", narration: "When it is right, accept it. Accepted reports are final.", seconds: 8 },
      { id: "trends", kicker: "Then", headline: "See the trends", route: "/officer/trends", narration: "Trends show submissions, on-time rates and outcomes across cycles.", seconds: 7 },
    ],
  },
  {
    id: "F6",
    slug: "map-palestine",
    title: "Palestine on the map",
    who: "Public",
    promise: "Self-hosted labels and outlines — Palestine is always there.",
    useCases: ["UC-P-01", "UC-P-02", "UC-P-03"],
    scenes: [
      { id: "open", kicker: "Public", headline: "Open the committees map", route: "/committees", narration: "No sign-in. Open the committees page and the map loads.", seconds: 8 },
      { id: "palestine", kicker: "Look closely", headline: "Palestine, labelled", body: "West Bank and Gaza outlines drawn by SCOS.", route: "/committees", narration: "Palestine is labelled, with West Bank and Gaza outlines drawn by SCOS itself, not by a third-party map.", seconds: 11 },
      { id: "detail", kicker: "Step 1", headline: "Palestine Student Committee", route: "/committees/ramallah-sc", narration: "Select the Palestine Student Committee to open its own page.", seconds: 8 },
      { id: "fallback", kicker: "Guarantee", headline: "Works without WebGL", body: "A fallback world map keeps Palestine visible.", route: "/committees", narration: "If the interactive map cannot load, a fallback map still shows Palestine. A test enforces it on every release.", seconds: 11 },
    ],
  },
  {
    id: "F7",
    slug: "treasurer-ledger",
    title: "Campaign funds",
    who: "Treasurer",
    promise: "Money in, money out, balance — with receipts.",
    useCases: ["UC-C-11", "UC-T-01", "UC-T-02", "UC-T-03"],
    scenes: [
      { id: "open", kicker: "Treasurer", headline: "Open the ledger", route: "/finance", narration: "Open the finance page for your committee.", seconds: 7 },
      { id: "in", kicker: "Step 1", headline: "Record money in", body: "Amount · currency · campaign · note", route: "/finance", narration: "Record a donation with the campaign and a clear note.", seconds: 9 },
      { id: "out", kicker: "Step 2", headline: "Record money out", body: "Attach the receipt.", route: "/finance", narration: "Record spending and attach the receipt.", seconds: 9 },
      { id: "balance", kicker: "Result", headline: "Balance per campaign", route: "/finance", narration: "The balance updates. Officers can read the ledger; only your committee can change it.", seconds: 9 },
    ],
  },
  {
    id: "F8",
    slug: "handover",
    title: "Hand over the semester",
    who: "Chair",
    promise: "Roles, assets and open work — passed on cleanly.",
    useCases: ["UC-C-14"],
    scenes: [
      { id: "open", kicker: "Chair", headline: "Open the handover pack", route: "/admin/handover", narration: "At the end of the semester open the handover pack.", seconds: 7 },
      { id: "clear", kicker: "Step 1", headline: "Clear the queue", body: "Approve logs · finalise minutes · submit reports", route: "/admin/handover", narration: "Approve pending logs, finalise minutes and submit the Awareness report.", seconds: 10 },
      { id: "roster", kicker: "Step 2", headline: "Update the roster", route: "/admin/members", narration: "Update roles and positions for the incoming team.", seconds: 8 },
      { id: "archive", kicker: "Step 3", headline: "Archive and export", route: "/admin/archive", narration: "Archive your assets and export the semester report.", seconds: 8 },
    ],
  },
];

export function getWorkflow(id: string): WorkflowFilm | undefined {
  return WORKFLOWS.find((w) => w.id === id);
}
