import type { StatusTone } from "@/components/ui/status-chip";

export const ENTRY_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  draft: { label: "Draft", tone: "neutral" },
  ready: { label: "Ready", tone: "brand" },
  included: { label: "In the report", tone: "pos" },
  excluded: { label: "Left out", tone: "warn" },
};

/** One label for where a committee's report stands, combining both state machines. */
export function reportStage(status: string | null | undefined, internal: string | null | undefined, entries = 0): { key: string; label: string; tone: StatusTone } {
  if (!status || status === "missing") return entries ? { key: "working", label: "In progress", tone: "brand" } : { key: "not_started", label: "Not started", tone: "neutral" };
  if (status === "accepted") return { key: "accepted", label: "Accepted", tone: "pos" };
  if (status === "submitted") return { key: "submitted", label: "Submitted", tone: "brand" };
  if (internal === "chair_review") return { key: "chair_review", label: "With the chair", tone: "brass" };
  if (status === "returned") return { key: "returned", label: "Returned for changes", tone: "warn" };
  return entries ? { key: "working", label: "In progress", tone: "brand" } : { key: "not_started", label: "Not started", tone: "neutral" };
}

export function formatDeadline(iso: string | null | undefined): string {
  if (!iso) return "No deadline set";
  return new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}

export function relativeDays(iso: string | null | undefined, now = Date.now()): string | null {
  if (!iso) return null;
  const days = Math.ceil((new Date(iso).getTime() - now) / 86_400_000);
  if (days < 0) return `${-days} day${days === -1 ? "" : "s"} late`;
  if (days === 0) return "due today";
  return `${days} day${days === 1 ? "" : "s"} left`;
}

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "no activity yet";
  const mins = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

/** Late: submitted after its deadline, or still not in once the deadline has passed. */
export function isLateReport(r: { status: string; submitted_at: string | null; deadline: string | null }, now = Date.now()): boolean {
  const due = r.deadline ? new Date(r.deadline).getTime() : null;
  if (!due) return false;
  if (r.submitted_at) return new Date(r.submitted_at).getTime() > due;
  return !["submitted", "accepted"].includes(r.status) && now > due;
}
