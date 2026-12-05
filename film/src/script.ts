/**
 * Scripts for the pitch film and the full-product walkthrough.
 * Plain data — no Remotion imports — so it can be unit-tested and reused.
 *
 * Narration doubles as on-screen captions. Keep each line under ~140 characters.
 * Scratch voice first; replace with human narration when ready.
 */

export type Scene = {
  id: string;
  /** Small label above the headline. */
  kicker: string;
  headline: string;
  body?: string;
  /** Route or URL shown in the browser frame, e.g. "/committees". */
  route?: string;
  /** Spoken line and caption. */
  narration: string;
  /** Scene length in seconds. */
  seconds: number;
  /**
   * Optional screenshot under film/public, e.g. "captures/F1-01.png".
   * When absent the frame shows a labelled placeholder.
   */
  capture?: string;
};

export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;

export function totalSeconds(scenes: Scene[]): number {
  return scenes.reduce((sum, s) => sum + s.seconds, 0);
}

export function totalFrames(scenes: Scene[], fps = FPS): number {
  return Math.round(totalSeconds(scenes) * fps);
}

/** ~77 seconds. Problem → Accra proof → global map → officer board → ask. */
export const PITCH_SCENES: Scene[] = [
  {
    id: "title",
    kicker: "SCOS",
    headline: "The operating system for Student Committees",
    body: "Meetings, hours, events and Awareness Month — in one place.",
    narration: "Every Student Committee runs on goodwill. SCOS gives that goodwill a system.",
    seconds: 7,
  },
  {
    id: "problem",
    kicker: "The problem",
    headline: "Scattered sheets. Late reports. Lost hours.",
    body: "Attendance in one chat, minutes in a doc, Awareness reports in someone's inbox.",
    narration: "Today, a semester lives in chats, spreadsheets and inboxes. Officers chase. Chairs re-type.",
    seconds: 9,
  },
  {
    id: "accra",
    kicker: "Proof",
    headline: "Accra already runs on SCOS",
    body: "Logbook, approvals, minutes and PDF exports — used every week.",
    route: "/dashboard",
    narration: "Accra Student Committee already runs its semester here: hours logged, approved and exported to PDF.",
    seconds: 9,
  },
  {
    id: "events",
    kicker: "Events",
    headline: "Publish once. RSVP. Share on WhatsApp.",
    route: "/events",
    narration: "Chairs publish an event once. Members RSVP, add it to their calendar and share it on WhatsApp.",
    seconds: 8,
  },
  {
    id: "map",
    kicker: "The network",
    headline: "Every committee on one map",
    body: "Self-hosted. No Google. Palestine always labelled.",
    route: "/committees",
    narration: "Every committee appears on a self-hosted map. Palestine is always on it, labelled, and tested on every release.",
    seconds: 10,
  },
  {
    id: "awareness",
    kicker: "Awareness Month",
    headline: "One structured report per committee",
    body: "Draft → submitted → returned → accepted.",
    route: "/admin/awareness",
    narration: "During Awareness Month each committee submits one structured report before the deadline.",
    seconds: 9,
  },
  {
    id: "officer",
    kicker: "IOU SC Officers",
    headline: "Review every committee in one board",
    body: "Accept, or return with a note. No more chasing email.",
    route: "/officer/awareness",
    narration: "Officers open the cycle, then accept or return each report with a note. Everything is in one board.",
    seconds: 9,
  },
  {
    id: "trust",
    kicker: "Built to be trusted",
    headline: "Roles enforced by the database",
    body: "Row-level security. A gauntlet of adversarial tests before every cycle.",
    narration: "Permissions are enforced by the database, and every release faces an adversarial test gauntlet.",
    seconds: 8,
  },
  {
    id: "ask",
    kicker: "The ask",
    headline: "Pilot the next Awareness Month on SCOS",
    body: "Confirm committee coordinates · invite one IOU SC Officer.",
    route: "/demo",
    narration: "Pilot the next Awareness Month on SCOS. Confirm your coordinates, and invite one officer account.",
    seconds: 8,
  },
];

/** ~2.4 minutes. One scene per area of the product, public to officer. */
export const WALKTHROUGH_SCENES: Scene[] = [
  {
    id: "intro",
    kicker: "Walkthrough",
    headline: "A tour of SCOS",
    narration: "This is a two-and-a-half minute tour of SCOS, from the public map to the officer console.",
    seconds: 6,
  },
  {
    id: "map",
    kicker: "Public · no sign-in",
    headline: "The world map",
    body: "Palestine is labelled, tested on every release.",
    route: "/committees",
    narration: "Anyone can open the map. Palestine is always visible, even if the interactive map cannot load.",
    seconds: 14,
  },
  {
    id: "signin",
    kicker: "Everyone",
    headline: "Sign in and join your committee",
    route: "/login",
    narration: "Sign in with Google. If you are on the roster you go straight in; otherwise request to join.",
    seconds: 10,
  },
  {
    id: "dashboard",
    kicker: "Member",
    headline: "Your dashboard",
    body: "Hours, next meeting, what needs attention.",
    route: "/dashboard",
    narration: "Your dashboard shows your hours, your next meeting and what needs attention this week.",
    seconds: 10,
  },
  {
    id: "logbook",
    kicker: "Member",
    headline: "Log service hours",
    route: "/activities/new",
    narration: "Log an activity with evidence. Your chair approves it, and approved hours become a PDF for IOU.",
    seconds: 14,
  },
  {
    id: "events",
    kicker: "Member · Chair",
    headline: "Events and RSVPs",
    route: "/events",
    narration: "Browse published events, RSVP, download a calendar invite, or share to WhatsApp.",
    seconds: 12,
  },
  {
    id: "meetings",
    kicker: "Chair · Secretary",
    headline: "Meetings and minutes",
    route: "/admin/meetings",
    narration: "Create a meeting, take attendance, record structured minutes and export them as a PDF.",
    seconds: 14,
  },
  {
    id: "awareness",
    kicker: "Chair · Secretary",
    headline: "Awareness Month report",
    route: "/admin/awareness",
    narration: "Save a draft, submit before the deadline, and if it is returned, fix it and submit again.",
    seconds: 14,
  },
  {
    id: "finance",
    kicker: "Chair · Treasurer",
    headline: "Campaign ledger",
    route: "/finance",
    narration: "Record money in and money out for each campaign, with receipts and a running balance.",
    seconds: 10,
  },
  {
    id: "announcements",
    kicker: "Chair · Officer",
    headline: "Announcements",
    route: "/announcements",
    narration: "Chairs notify their committee. Officers notify everyone.",
    seconds: 8,
  },
  {
    id: "officer",
    kicker: "IOU SC Officer",
    headline: "The officer console",
    route: "/officer/awareness",
    narration: "Officers open cycles and review every committee's report in one place.",
    seconds: 16,
  },
  {
    id: "handover",
    kicker: "Chair",
    headline: "Handover",
    route: "/admin/handover",
    narration: "At the end of the semester, hand the committee to the next team with nothing lost.",
    seconds: 10,
  },
  {
    id: "outro",
    kicker: "Next",
    headline: "Try it on staging",
    body: "Read the manual · run the gauntlet · pilot a cycle.",
    narration: "Read the manual, run the gauntlet on staging, and pilot your next Awareness Month.",
    seconds: 8,
  },
];
