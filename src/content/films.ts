/**
 * Catalog of SCOS films shown on /demo.
 *
 * Source of truth for the *scripts* is film/src (Remotion). This file holds only
 * what the web page needs. `films.test.ts` fails if ids or slugs drift from
 * film/src/workflows.ts.
 *
 * To publish a film: render it (see film/package.json), copy the mp4 to
 * public/films/<slug>.mp4, then set `available: true` below.
 */

export type FilmRole = "everyone" | "member" | "chair" | "treasurer" | "officer" | "public";

export type FilmEntry = {
  /** "PITCH", "WALK" or "F1".."F8" — matches the Remotion composition id where one exists. */
  id: string;
  slug: string;
  title: string;
  role: FilmRole;
  summary: string;
  durationSec: number;
  /** Use cases demonstrated (docs/testing/use-cases.md). */
  useCases: string[];
  /** Manual page under docs/manual. */
  manual: string;
  /** True once public/films/<slug>.mp4 exists. */
  available: boolean;
};

export const ROLE_LABEL: Record<FilmRole, string> = {
  everyone: "Everyone",
  member: "Member",
  chair: "Chair & secretary",
  treasurer: "Treasurer",
  officer: "IOU SC Officer",
  public: "Public",
};

export const PITCH_FILM: FilmEntry = {
  id: "PITCH",
  slug: "scos-pitch",
  title: "The pitch",
  role: "everyone",
  summary:
    "Why SCOS exists, what Accra already runs on it, and the ask: pilot the next Awareness Month.",
  durationSec: 77,
  useCases: [],
  manual: "getting-started.md",
  available: false,
};

export const WALKTHROUGH_FILM: FilmEntry = {
  id: "WALK",
  slug: "scos-walkthrough",
  title: "Product walkthrough",
  role: "everyone",
  summary: "A tour from the public map to the officer console, one scene per area of the product.",
  durationSec: 146,
  useCases: [],
  manual: "README.md",
  available: false,
};

export const WORKFLOW_FILMS: FilmEntry[] = [
  {
    id: "F1",
    slug: "member-hours",
    title: "Log community-service hours",
    role: "member",
    summary: "Evidence in, approved hours out, and a PDF ready for IOU review.",
    durationSec: 42,
    useCases: ["UC-M-01", "UC-M-02", "UC-C-01"],
    manual: "logbook.md",
    available: false,
  },
  {
    id: "F2",
    slug: "chair-meeting",
    title: "Run a meeting",
    role: "chair",
    summary: "Create the meeting, take attendance, record structured minutes and export them.",
    durationSec: 36,
    useCases: ["UC-C-03", "UC-C-04", "UC-SEC-01"],
    manual: "meetings.md",
    available: false,
  },
  {
    id: "F3",
    slug: "publish-event",
    title: "Publish an event",
    role: "chair",
    summary: "Public calendar, RSVPs, calendar invites and a ready-made WhatsApp message.",
    durationSec: 33,
    useCases: ["UC-C-05", "UC-M-03", "UC-M-04", "UC-P-04"],
    manual: "events.md",
    available: false,
  },
  {
    id: "F4",
    slug: "awareness-submit",
    title: "Submit Awareness Month",
    role: "chair",
    summary: "Draft, submit before the deadline, and resubmit if the officer returns it.",
    durationSec: 37,
    useCases: ["UC-C-06", "UC-C-07", "UC-C-09", "UC-SEC-02"],
    manual: "awareness-month.md",
    available: false,
  },
  {
    id: "F5",
    slug: "officer-review",
    title: "Review every SC",
    role: "officer",
    summary: "Open a cycle, then accept or return each committee's report with a note.",
    durationSec: 42,
    useCases: ["UC-O-01", "UC-O-02", "UC-O-03", "UC-O-04"],
    manual: "officer-console.md",
    available: false,
  },
  {
    id: "F6",
    slug: "map-palestine",
    title: "Palestine on the map",
    role: "public",
    summary: "Self-hosted labels and outlines, with a fallback map. Palestine is always there.",
    durationSec: 38,
    useCases: ["UC-P-01", "UC-P-02", "UC-P-03"],
    manual: "map.md",
    available: false,
  },
  {
    id: "F7",
    slug: "treasurer-ledger",
    title: "Campaign funds",
    role: "treasurer",
    summary: "Money in, money out and a balance per campaign, with receipts.",
    durationSec: 34,
    useCases: ["UC-C-11", "UC-T-01", "UC-T-02", "UC-T-03"],
    manual: "finance.md",
    available: false,
  },
  {
    id: "F8",
    slug: "handover",
    title: "Hand over the semester",
    role: "chair",
    summary: "Clear the queue, update the roster, archive assets and pass the committee on.",
    durationSec: 33,
    useCases: ["UC-C-14"],
    manual: "handover.md",
    available: false,
  },
];

export const ALL_FILMS: FilmEntry[] = [PITCH_FILM, WALKTHROUGH_FILM, ...WORKFLOW_FILMS];

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `0:${String(s).padStart(2, "0")}`;
}

export const MANUAL_PAGES: { file: string; title: string; summary: string }[] = [
  { file: "getting-started.md", title: "Getting started", summary: "Sign in, join, orientation, dashboard" },
  { file: "map.md", title: "World map", summary: "The public map and the Palestine guarantee" },
  { file: "events.md", title: "Events", summary: "Publish, RSVP, calendar, WhatsApp" },
  { file: "awareness-month.md", title: "Awareness Month", summary: "Cycles, reports, review loop" },
  { file: "officer-console.md", title: "Officer console", summary: "Cycles, committees, trends" },
  { file: "logbook.md", title: "Logbook", summary: "Log, approve, export hours" },
  { file: "meetings.md", title: "Meetings", summary: "Agenda, attendance, minutes" },
  { file: "finance.md", title: "Finance", summary: "Campaign ledger" },
  { file: "announcements.md", title: "Announcements", summary: "Global and committee notices" },
  { file: "handover.md", title: "Handover", summary: "Pass the semester on" },
];
