export type CommitteeRole = "chair" | "secretary" | "member";
export type PlatformRole = "member" | "officer";
export type CommitteePosition =
  | "none"
  | "vice_chair"
  | "assistant_secretary"
  | "treasurer"
  | "assistant_treasurer"
  | "outreach"
  | "events"
  | "it";
export type CommitteeStatus = "draft" | "active" | "paused" | "archived";
export type AttendanceStatus = "present" | "absent" | "excused";
export type AttendanceMode = "button" | "code";
export type ParticipationType = "on_ground" | "virtual";
export type ActivityStatus = "pending" | "approved" | "rejected" | "needs_revision";
export type LogLifecycleStatus = "draft" | "logged" | "exported" | "submitted_to_iou" | "iou_reviewed";
export type PlanningStatus = "idea" | "planned" | "scheduled" | "active" | "completed" | "archived";
export type EventType =
  | "webinar"
  | "workshop"
  | "outreach"
  | "meeting"
  | "training"
  | "fundraiser"
  | "social"
  | "other";
export type EventStatus = "draft" | "scheduled" | "live" | "completed" | "cancelled";
export type EventRsvpStatus = "going" | "interested" | "cancelled";
export type RsvpStatus = EventRsvpStatus;
export type AwarenessReportStatus = "draft" | "submitted" | "returned" | "accepted";
export type AnnouncementScope = "global" | "committee";
export type FinanceEntryType = "in" | "out";
export type TourProgress = Record<string, unknown>;

export type Profile = {
  id: string;
  committee_id: string | null;
  full_name: string;
  email: string;
  role: CommitteeRole;
  platform_role?: PlatformRole | null;
  sandbox_view?: "member" | "chair" | "secretary" | "treasurer" | "officer" | null;
  position?: CommitteePosition | null;
  tour_progress?: TourProgress | null;
  joined_date: string | null;
  bio: string | null;
  orientation_completed_at?: string | null;
  details_confirmed_at?: string | null;
  role_read?: string | null;
  membership_status?: "pending_review" | "active" | "suspended" | "former";
  status_reason?: string | null;
  academy_quiz_passed_at?: string | null;
  academy_quiz_score?: number | null;
  target_hours?: number | null;
  program_type?: string | null;
  preferred_positions?: string[] | null;
};

export type Committee = {
  id: string;
  name: string;
  slug: string | null;
  location: string;
  country_code?: string | null;
  city?: string | null;
  lat?: number | null;
  lon?: number | null;
  status?: CommitteeStatus;
  is_public?: boolean;
  is_placeholder?: boolean;
  founded_on?: string | null;
  chair_name: string;
  secretary_name: string;
};

export type PlatformEvent = {
  id: string;
  committee_id: string | null;
  title: string;
  summary: string;
  event_type: EventType;
  status: EventStatus;
  starts_at: string;
  ends_at: string | null;
  timezone: string;
  location: string | null;
  join_url: string | null;
  registration_url?: string | null;
  audience?: string | null;
  contact_email?: string | null;
  hours_suggest: number | null;
  service_kind: string | null;
  register_done_at: string | null;
  published: boolean;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type Event = PlatformEvent;
export type ScEvent = PlatformEvent;

export type EventRsvp = {
  id: string;
  event_id: string;
  profile_id: string;
  status: EventRsvpStatus;
  attended?: boolean;
  created_at: string;
};

export type AwarenessCycle = {
  id: string;
  title: string;
  starts_on: string;
  ends_on: string;
  deadline: string;
  template?: Record<string, unknown>;
  opened_by?: string | null;
  created_at?: string;
};

export type AwarenessReport = {
  id: string;
  cycle_id: string;
  committee_id: string;
  status: AwarenessReportStatus;
  activities?: unknown[];
  reach?: Record<string, unknown>;
  funds?: Record<string, unknown>;
  evidence_paths?: string[];
  lessons?: string | null;
  officer_notes?: string | null;
  submitted_at?: string | null;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
};

export type Announcement = {
  id: string;
  scope: AnnouncementScope;
  committee_id: string | null;
  title: string;
  body: string;
  published_at: string | null;
  created_at: string;
};

export type FinanceEntry = {
  id: string;
  /** What was really paid, when it wasn't in dollars. */
  local_currency?: string | null;
  local_amount?: number | null;
  rate?: number | null;
  funding_id?: string | null;
  funding_line_id?: string | null;
  committee_id: string;
  campaign: string;
  entry_type: FinanceEntryType;
  amount: number;
  currency: string;
  note: string | null;
  receipt_path?: string | null;
  created_at: string;
};

export type MemberSemesterStats = {
  member_id: string;
  full_name: string;
  attendance_rate: number;
  total_hours: number;
  member_status: "active" | "inactive";
};

export type ActivitySummary = {
  id: string;
  title: string;
  date: string;
  location: string;
  category: string;
  participation_type: ParticipationType;
  status?: ActivityStatus;
  lifecycle_status?: LogLifecycleStatus;
  submitted_hours?: number;
  claimed_hours?: number;
  approved_hours: number;
};

export type ActionResult = {
  ok: boolean;
  message: string;
};
