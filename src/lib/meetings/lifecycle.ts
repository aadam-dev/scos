/** Meeting lifecycle. Mirrors public.meeting_status_allowed in SQL. */
export const MEETING_STATUSES = ["draft", "scheduled", "open", "live", "completed", "cancelled"] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

const NEXT: Record<MeetingStatus, MeetingStatus[]> = {
  draft: ["scheduled", "cancelled"],
  // Straight to held, for a meeting nobody opened check-in for. The database allows it only once its time has come.
  scheduled: ["draft", "open", "completed", "cancelled"],
  open: ["live", "completed", "cancelled"],
  live: ["completed"],
  completed: [],
  cancelled: [],
};

export function canMove(from: MeetingStatus, to: MeetingStatus): boolean {
  return from === to || NEXT[from].includes(to);
}

export function isFinal(status: MeetingStatus): boolean {
  return status === "completed" || status === "cancelled";
}

export type Tone = "pos" | "neg" | "warn" | "brand" | "neutral";
export const STATUS_LABEL: Record<MeetingStatus, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "warn" },
  scheduled: { label: "Scheduled", tone: "brand" },
  open: { label: "Check-in open", tone: "pos" },
  live: { label: "In progress", tone: "pos" },
  completed: { label: "Held", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neg" },
};

/** A meeting that was due and never took place reads differently from one called off beforehand. */
export const statusLabel = (m: { status: MeetingStatus; did_not_happen?: boolean }) => (m.did_not_happen ? ({ label: "Didn't happen", tone: "warn" } as const) : STATUS_LABEL[m.status]);
/** Its time is over and nobody has said how it went. */
export const needsAnswer = (m: { status: MeetingStatus; scheduled_at: string; ends_at: string | null }, now = Date.now()) =>
  (m.status === "scheduled" || m.status === "open") && Date.parse(m.ends_at ?? new Date(Date.parse(m.scheduled_at) + 90 * 60_000).toISOString()) < now;

export const RSVP_LABEL = {
  pending: "Not answered",
  accepted: "Coming",
  tentative: "Maybe",
  declined: "Can't come",
} as const;
export type Rsvp = keyof typeof RSVP_LABEL;

export function asStatus(value: unknown): MeetingStatus {
  return MEETING_STATUSES.includes(value as MeetingStatus) ? (value as MeetingStatus) : "scheduled";
}

export type MinutesStatus = "draft" | "submitted" | "returned" | "published";
export const MINUTES_STATUS: Record<MinutesStatus, { label: string; tone: Tone }> = {
  draft: { label: "Being written", tone: "warn" },
  submitted: { label: "Waiting for sign-off", tone: "brand" },
  returned: { label: "Sent back for changes", tone: "neg" },
  published: { label: "Signed off", tone: "pos" },
};
export const asMinutesStatus = (v: unknown): MinutesStatus =>
  v === "submitted" || v === "returned" || v === "published" ? v : "draft";
