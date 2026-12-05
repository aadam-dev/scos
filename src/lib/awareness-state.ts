export type AwarenessReportStatus = "draft" | "submitted" | "returned" | "accepted";

const TRANSITIONS: Record<AwarenessReportStatus, AwarenessReportStatus[]> = {
  draft: ["submitted"],
  submitted: ["returned", "accepted"],
  returned: ["submitted"],
  accepted: [],
};

export function canTransition(
  from: AwarenessReportStatus,
  to: AwarenessReportStatus
): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertTransition(
  from: AwarenessReportStatus,
  to: AwarenessReportStatus
): void {
  if (!canTransition(from, to)) {
    throw new Error(`Invalid awareness report transition: ${from} → ${to}`);
  }
}

export function isLate(deadlineIso: string, now = new Date()): boolean {
  return now.getTime() > new Date(deadlineIso).getTime();
}

/** All statuses, in lifecycle order. */
export const AWARENESS_STATUSES: readonly AwarenessReportStatus[] = [
  "draft",
  "submitted",
  "returned",
  "accepted",
];

/** Who may drive a transition. Mirrors guard_awareness_report_review() in SQL. */
export type AwarenessActor = "committee" | "officer";

export function allowedTransitions(from: AwarenessReportStatus): AwarenessReportStatus[] {
  return [...(TRANSITIONS[from] ?? [])];
}

export function isTerminal(status: AwarenessReportStatus): boolean {
  return allowedTransitions(status).length === 0;
}

/** Committees may edit only while a report is draft or returned. */
export function isEditableByCommittee(status: AwarenessReportStatus): boolean {
  return status === "draft" || status === "returned";
}

/** Committees submit; only officers return or accept. */
export function canActorTransition(
  actor: AwarenessActor,
  from: AwarenessReportStatus,
  to: AwarenessReportStatus
): boolean {
  if (!canTransition(from, to)) return false;
  if (to === "returned" || to === "accepted") return actor === "officer";
  return true;
}

/** Returning a report for changes requires a reviewer note. */
export function requiresOfficerNote(to: AwarenessReportStatus): boolean {
  return to === "returned";
}
