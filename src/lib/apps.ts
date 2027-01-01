import {
  BookOpenCheck,
  CalendarDays,
  CalendarRange,
  ClipboardList,
  FolderOpen,
  HeartHandshake,
  MapPinned,
  Home,
  Megaphone,
  ShieldCheck,
  Target,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { CommitteePosition, CommitteeRole, PlatformRole } from "@/lib/types";

/**
 * Every destination in the workspace, grouped into the apps a person sees.
 *
 * **The only place this is declared.** The rail, each app's page panel, the
 * mobile tab bar and drawer, breadcrumbs, ⌘K and the launcher on Home all read
 * from here, so they cannot drift apart (Mirepa's `lib/apps.ts` rule).
 *
 * Organising rule (Odoo's): an app's settings and management pages live inside
 * that app, so "Administration" is not a junk drawer. A chair finds approvals
 * in Logbook and meeting management in Meetings.
 *
 * Changing an href here does not move a page. URLs are durable (they are in
 * emails and notifications), and `apps.test.ts` asserts every href resolves to
 * a real `page.tsx`.
 *
 * Client-safe: imports icons and types only.
 */

export type AppKey =
  | "home"
  | "logbook"
  | "meetings"
  | "planning"
  | "events"
  | "outreach"
  | "announcements"
  | "awareness"
  | "finance"
  | "documents"
  | "committee"
  | "academy"
  | "officer";

/** Counts the shell shows as badges. Filled by the layout. */
export type BadgeKey = "messages" | "toReview" | "unread" | "awareness" | "requests" | "followUps" | "funding" | "officerRequests" | "officerFunding" | "rewards" | "formsToSign" | "formsToConfirm";

/** What the registry needs to know about the person, derived once from the profile. */
export interface Viewer {
  /** Accepted, active committee member. */
  active: boolean;
  /** Chair or secretary: runs the committee. */
  admin: boolean;
  chair: boolean;
  treasurer: boolean;
  /** IOU SC Officer (platform role). */
  officer: boolean;
  /** A visitor in their own practice committee. */
  practice: boolean;
}

export function viewerFrom(
  profile:
    | {
        role?: CommitteeRole | string | null;
        position?: CommitteePosition | string | null;
        platform_role?: PlatformRole | string | null;
        sandbox_view?: string | null;
        membership_status?: string | null;
      }
    | null
    | undefined,
  active: boolean,
): Viewer {
  const role = profile?.role ?? null;
  return {
    active,
    admin: active && (role === "chair" || role === "secretary"),
    chair: active && role === "chair",
    treasurer: active && profile?.position === "treasurer",
    officer: profile?.platform_role === "officer" || profile?.sandbox_view === "officer",
    practice: Boolean(profile?.sandbox_view),
  };
}

export interface Destination {
  href: string;
  label: string;
  /** "manage" rows sit under a "Manage" heading in the app's panel. */
  group?: "use" | "manage";
  /** Highlight only on this exact path, not its children. */
  exact?: boolean;
  badge?: BadgeKey;
  /** Words ⌘K also matches. */
  keywords?: string[];
  visible?: (v: Viewer) => boolean;
}

export interface AppDef {
  key: AppKey;
  label: string;
  /** One line, for the launcher and the guide. */
  description: string;
  icon: LucideIcon;
  /** OKLCH hue angle: the app's own colour, on the theme's lightness (`.app-tone`). */
  hue: number;
  visible: (v: Viewer) => boolean;
  destinations: Destination[];
  /** Paths that belong to this app without being listed (record pages). */
  owns?: string[];
}

const member = (v: Viewer) => v.active;
const admin = (v: Viewer) => v.admin;

export const APPS: AppDef[] = [
  {
    key: "home",
    label: "Home",
    description: "What needs you today, your semester and your committee at a glance.",
    icon: Home,
    hue: 257,
    visible: (v) => v.active || v.officer,
    destinations: [
      { href: "/dashboard", label: "Home", exact: true, keywords: ["dashboard", "overview"] },
      { href: "/notifications", label: "Notifications", badge: "unread", keywords: ["inbox", "alerts"] },
      { href: "/profile", label: "Profile", keywords: ["account", "settings", "preferences", "email", "my data"] },
    ],
  },
  {
    key: "logbook",
    label: "Logbook",
    description: "Log community-service hours with evidence, and export your record.",
    icon: ClipboardList,
    hue: 160,
    visible: member,
    destinations: [
      { href: "/activities", label: "My logs", exact: true, keywords: ["hours", "activities"] },
      { href: "/activities/new", label: "Log an activity", keywords: ["add hours", "new log"] },
      { href: "/service-forms", label: "Supervisor forms", keywords: ["sign", "signature", "canva", "cs form", "evaluation", "iou portal", "submit hours"] },
      { href: "/reports", label: "My reports", keywords: ["certificate", "export", "pdf"] },
      { href: "/rewards", label: "My rewards", keywords: ["incentive", "discount", "office 365", "id card", "darussalam", "claim"] },
      { href: "/admin/activities", label: "Review logs", group: "manage", badge: "toReview", visible: admin, keywords: ["approve", "approvals"] },
      { href: "/admin/service-forms", label: "Committee forms", group: "manage", badge: "formsToConfirm", visible: admin, keywords: ["supervisor form", "uploaded", "confirm", "iou approved"] },
      { href: "/admin/reports", label: "Committee reports", group: "manage", visible: admin, keywords: ["logbook export", "excel"] },
      { href: "/admin/certificates", label: "Certificates", group: "manage", visible: admin, keywords: ["withdraw", "verify", "check code"] },
      { href: "/admin/rewards", label: "Member rewards", group: "manage", visible: admin, keywords: ["incentive", "confirm", "claim"] },
    ],
  },
  {
    key: "meetings",
    label: "Meetings",
    description: "Meetings, check-in, attendance and minutes of record.",
    icon: CalendarDays,
    hue: 232,
    visible: member,
    owns: ["/meetings/"],
    destinations: [
      { href: "/meetings", label: "Meetings", exact: true, keywords: ["agenda"] },
      { href: "/meetings/calendar", label: "Calendar", keywords: ["month", "week", "schedule"] },
      { href: "/meetings/resolutions", label: "Decisions", keywords: ["resolutions", "decision register"] },
      { href: "/meetings/archive", label: "Archive", keywords: ["past meetings", "minutes archive"] },
      { href: "/meetings/live", label: "Check in", keywords: ["attendance code", "live"] },
      { href: "/meetings/all-rep", label: "All Rep meetings", keywords: ["officers", "every committee", "check in"] },
      { href: "/meetings/regular", label: "Regular meeting", keywords: ["monthly", "recurring", "schedule", "every month", "day"] },
      { href: "/meetings/new", label: "Schedule a meeting", group: "manage", visible: admin, keywords: ["invite", "rsvp", "repeat"] },
      { href: "/admin/meetings", label: "Manage meetings", group: "manage", visible: admin, keywords: ["schedule", "minutes"] },
      { href: "/admin/attendance", label: "Attendance", group: "manage", visible: admin, keywords: ["register"] },
    ],
  },
  {
    key: "planning",
    label: "Planning",
    description: "The committee's board: what is planned, who owns it, what is next.",
    icon: Target,
    hue: 300,
    visible: member,
    destinations: [
      { href: "/planning", label: "Plans", exact: true, keywords: ["tasks", "kanban"] },
      { href: "/admin/planning", label: "Manage planning", group: "manage", visible: admin },
    ],
  },
  {
    key: "events",
    label: "Events",
    description: "Events and webinars: RSVP, publish and see who is coming.",
    icon: CalendarRange,
    hue: 62,
    visible: (v) => v.active || v.officer,
    destinations: [
      { href: "/my-events", label: "My events", visible: member, keywords: ["rsvp", "calendar"] },
      { href: "/admin/events", label: "Manage events", group: "manage", visible: admin, keywords: ["publish event"] },
      { href: "/admin/webinars", label: "Webinars", group: "manage", visible: admin },
    ],
  },
  {
    key: "outreach",
    label: "Outreach",
    description: "Visits to schools and communities, the people you met, and following up with them.",
    icon: MapPinned,
    hue: 185,
    visible: member,
    owns: ["/visits/"],
    destinations: [
      { href: "/visits", label: "Visits", exact: true, keywords: ["school", "mosque", "masjid", "visit", "field", "people met"] },
      { href: "/visits/people", label: "Follow-ups", badge: "followUps", keywords: ["contacts", "students", "leads", "sheet", "call back", "outreach"] },
      { href: "/qr", label: "QR codes", keywords: ["flyer", "poster", "referral link", "scan", "print", "barcode"] },
      { href: "/admin/outreach", label: "Volunteer shifts", group: "manage", visible: admin, keywords: ["volunteers", "sign up", "opportunities"] },
    ],
  },
  {
    key: "announcements",
    label: "Announcements",
    description: "News, invitations and questions, and who has seen them.",
    icon: Megaphone,
    hue: 28,
    visible: (v) => v.active || v.officer,
    destinations: [
      { href: "/announcements", label: "Announcements", exact: true, badge: "messages", keywords: ["news", "notice", "invitation", "webinar", "reply"] },
      { href: "/announcements/new", label: "Write to the committee", group: "manage", visible: (v) => v.admin, keywords: ["announce", "tell everyone", "invite", "message"] },
    ],
  },
  {
    key: "awareness",
    label: "Awareness",
    description: "Awareness Month: everyone's evidence, the committee's report, sign-off and review.",
    icon: HeartHandshake,
    hue: 350,
    visible: (v) => v.active || v.officer,
    destinations: [
      { href: "/awareness", label: "My evidence", visible: member, exact: true, keywords: ["awareness month", "outreach", "photos", "screenshots", "promo"] },
      { href: "/awareness/report", label: "Our report", visible: member, badge: "awareness", keywords: ["awareness month", "table of contents", "sign off"] },
      { href: "/awareness/results", label: "Results", visible: member, keywords: ["awareness month", "winners", "top 10", "honourable mentions", "ranking", "scores"] },
      { href: "/officer/awareness", label: "All committees", group: "manage", visible: (v) => v.officer, keywords: ["accept", "return", "nudge", "tracker"] },
      { href: "/officer/awareness/judging", label: "Judging", group: "manage", visible: (v) => v.officer && !v.practice, keywords: ["judges", "criteria", "score", "rank", "top 10", "honourable mentions", "all rep meeting"] },
    ],
  },
  {
    key: "finance",
    label: "Finance",
    description: "The committee's money: the ledger with its receipts, and budgets for IOU to approve.",
    icon: Wallet,
    hue: 128,
    // A committee keeps its own money: the page turns officers away, so they are not offered it.
    visible: (v) => v.admin || v.treasurer,
    destinations: [{ href: "/finance", label: "Ledger", keywords: ["money", "treasurer", "balance", "receipts", "exchange rate"] }, { href: "/funding", label: "Funding", badge: "funding", keywords: ["budget", "apply", "grant", "outreach funds", "money", "approve"] }],
  },
  {
    key: "documents",
    label: "Documents",
    description: "Every file in one place: evidence, receipts, minutes, reports and the archive.",
    icon: FolderOpen,
    hue: 100,
    visible: (v) => v.active || v.officer,
    destinations: [{ href: "/documents", label: "All files", keywords: ["library", "download", "pdf", "receipts", "evidence", "files"] }],
  },
  {
    key: "committee",
    label: "Committee",
    description: "Members, join requests, roles, handover and the archive.",
    icon: Users,
    hue: 200,
    visible: member,
    destinations: [
      { href: "/taking-part", label: "My engagement", visible: (v) => v.active && !v.officer, keywords: ["taking part", "away", "absent", "holiday", "exams", "attendance", "missed"] },
      { href: "/requests", label: "Ask the officers", keywords: ["speaker", "issue", "idea", "request", "approval", "escalate"] },
      { href: "/archive", label: "Archive", visible: (v) => v.active && !v.admin, keywords: ["photos", "files"] },
      { href: "/admin", label: "Overview", exact: true, group: "manage", visible: admin },
      { href: "/admin/taking-part", label: "Member engagement", group: "manage", visible: admin, keywords: ["taking part", "inactive", "at risk", "falling away", "missing", "call", "absent"] },
      { href: "/admin/members", label: "Members", group: "manage", visible: admin, keywords: ["roster", "invite", "invitation", "email"] },
      { href: "/admin/intake", label: "Join requests", group: "manage", badge: "requests", visible: admin, keywords: ["membership", "applications"] },
      { href: "/admin/committee", label: "Committee profile", group: "manage", visible: admin, keywords: ["settings"] },
      { href: "/admin/archive", label: "Archive", group: "manage", visible: admin, keywords: ["photos", "files"] },
      { href: "/admin/semester", label: "Semester", group: "manage", visible: admin, keywords: ["close", "start", "dates", "term"] },
      { href: "/admin/handover", label: "Handover", group: "manage", visible: admin, keywords: ["end of term", "new chair"] },
    ],
  },
  {
    key: "academy",
    label: "Academy",
    description: "What is yours to do, how a committee works, and a short quiz.",
    icon: BookOpenCheck,
    hue: 276,
    visible: (v) => v.active,
    destinations: [
      { href: "/your-role", label: "Your role", keywords: ["duties", "responsibilities", "what do i do", "who does what", "job"] },
      { href: "/orientation", label: "Orientation", keywords: ["start"] },
      { href: "/academy", label: "Role academy", keywords: ["quiz", "training"] },
    ],
  },
  {
    key: "officer",
    label: "Officer",
    description: "Across every committee: health, Awareness Month and trends.",
    icon: ShieldCheck,
    hue: 82,
    visible: (v) => v.officer,
    destinations: [
      { href: "/officer", label: "Officer desk", exact: true, keywords: ["programme"] },
      { href: "/officer/committees", label: "Committees", keywords: ["compare", "contacts", "chair email"] },
      { href: "/officer/meetings", label: "Meetings", keywords: ["monthly", "minutes", "behind", "didn't happen", "held"] },
      { href: "/officer/messages", label: "Messages", keywords: ["announce", "send", "webinar", "reach", "seen", "remind", "whatsapp", "everyone"] },
      { href: "/officer/forms", label: "Supervisor forms", badge: "formsToSign", keywords: ["sign", "signature", "canva", "hours", "evaluation", "cs form"] },
      { href: "/officer/requests", label: "Requests", badge: "officerRequests", keywords: ["speaker", "issue", "idea", "approve", "student"] },
      { href: "/officer/funding", label: "Funding", badge: "officerFunding", keywords: ["budget", "money", "approve", "funds", "reports"] },
      { href: "/officer/all-rep", label: "All Rep meetings", keywords: ["plan", "code", "attendance"] },
      { href: "/officer/rewards", label: "Rewards", badge: "rewards", keywords: ["incentive", "claims", "places left", "discount"] },
      { href: "/officer/trends", label: "Trends", keywords: ["charts", "semester"] },
      { href: "/officer/report", label: "Report pack", keywords: ["semester report", "export", "pdf", "excel", "download"] },
      { href: "/officer/certificates", label: "Certificates", keywords: ["withdraw", "verify", "check code"] },
      { href: "/officer/audit", label: "Audit trail", keywords: ["history", "changes", "who", "export"] },
    ],
  },
];

export interface ShellDestination extends Omit<Destination, "visible"> {
  count?: number;
}

export interface ShellApp {
  key: AppKey;
  label: string;
  description: string;
  hue: number;
  href: string;
  destinations: ShellDestination[];
  owns: string[];
  count?: number;
}

/** The apps this person can open, with only the destinations they can open. */
export function appsFor(viewer: Viewer, badges: Partial<Record<BadgeKey, number>> = {}): ShellApp[] {
  return APPS.filter((a) => a.visible(viewer))
    .map((a) => {
      const destinations = a.destinations
        .filter((d) => (d.visible ? d.visible(viewer) : true))
        .map((d): ShellDestination => ({
          href: d.href,
          label: d.label,
          group: d.group,
          exact: d.exact,
          badge: d.badge,
          keywords: d.keywords,
          count: d.badge ? badges[d.badge] || undefined : undefined,
        }));
      const count = destinations.reduce((n, d) => n + (d.count ?? 0), 0) || undefined;
      return {
        key: a.key,
        label: a.label,
        description: a.description,
        hue: a.hue,
        href: destinations[0]?.href ?? "/dashboard",
        destinations,
        owns: a.owns ?? [],
        count,
      };
    })
    .filter((a) => a.destinations.length > 0);
}

/** Icon lookup by key, for client components that receive serialised apps. */
export const APP_ICONS: Record<AppKey, LucideIcon> = Object.fromEntries(APPS.map((a) => [a.key, a.icon])) as Record<AppKey, LucideIcon>;

const matches = (pathname: string, href: string, exact?: boolean) =>
  exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

/**
 * Which app and destination a path belongs to. Longest matching href wins, so
 * /admin/planning belongs to Planning and not to Committee's /admin.
 */
export function locate(apps: ShellApp[], pathname: string): { app: ShellApp | null; destination: ShellDestination | null } {
  let best: { app: ShellApp; destination: ShellDestination } | null = null;
  for (const app of apps) {
    for (const d of app.destinations) {
      if (matches(pathname, d.href, d.exact) && (!best || d.href.length > best.destination.href.length)) {
        best = { app, destination: d };
      }
    }
  }
  if (best) return best;
  const owner = apps.find((a) => a.owns.some((prefix) => pathname.startsWith(prefix)));
  return { app: owner ?? null, destination: null };
}

/** Every href in the registry, for the route test. */
export function allRegistryHrefs(): string[] {
  return APPS.flatMap((a) => a.destinations.map((d) => d.href));
}
