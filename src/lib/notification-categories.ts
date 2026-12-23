/** Notification categories, shared by the server (notify.ts) and the preferences form. */

export const NOTIFICATION_CATEGORIES = [
  "record",
  "logbook",
  "meetings",
  "tasks",
  "events",
  "membership",
  "awareness",
  "finance",
  "documents",
  "announcements",
  "account",
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

/** These cannot be turned off: they are the record of a decision about you. */
export const MANDATORY_CATEGORIES: readonly NotificationCategory[] = ["record", "awareness", "account"];

export const CATEGORY_LABELS: Record<NotificationCategory, { label: string; hint: string }> = {
  record: { label: "About your record", hint: "Evidence requests, IOU submission and membership decisions." },
  logbook: { label: "Committee logbook", hint: "New logs and exports in your committee." },
  meetings: { label: "Meetings", hint: "Scheduled meetings, check-in, minutes." },
  tasks: { label: "Tasks", hint: "Planning tasks given to you that are due soon or overdue." },
  events: { label: "Events", hint: "Published, changed or cancelled events." },
  membership: { label: "Membership", hint: "Join requests and invites." },
  awareness: { label: "Awareness Month", hint: "Cycles, deadlines and review outcomes." },
  finance: { label: "Finance", hint: "Entries posted and missing receipts." },
  documents: { label: "Documents", hint: "Files shared with you and evidence requests." },
  announcements: { label: "Announcements", hint: "Committee and programme announcements." },
  account: { label: "Account and security", hint: "Role changes and new sign-ins." },
};
