import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Events the database cannot see for itself: a document downloaded, an export
 * generated, a certificate issued, a sign-in. Row changes (approvals, edits,
 * deletions) are recorded by the `audit_row_change` trigger and need no call.
 *
 * Written with the full-access key, because nobody may add a line to the trail themselves. `actorId` must come from
 * the signed-in account, never from the request.
 *
 * Never throws: an audit write failing must not fail the action it describes.
 * It returns false so a caller that must refuse without a record (a download
 * of evidence) can do so.
 */
export type AuditAction =
  | "auth.sign_in"
  | "auth.demo_sign_in"
  | "evidence.request"
  | "export.semester_record"
  | "document.upload"
  | "document.download"
  | "document.delete"
  | "export.logbook"
  | "export.minutes"
  | "export.report_pack"
  | "export.awareness_report"
  | "meeting.rescheduled"
  | "export.meeting_ics"
  | "export.meeting_attendance"
  | "export.audit"
  | "export.outreach"
  | "notification.send"
  | "term.rollover"
  | "term.close"
  | "member.transfer"
  | "member.approved"
  | "member.rejected"
  | "member.suspended"
  | "member.reinstated"
  | "member.offboarded"
  | "member.role_changed";

export async function recordAudit(entry: {
  actorId: string;
  action: AuditAction;
  entityType: string;
  entityId?: string | null;
  committeeId?: string | null;
  subjectId?: string | null;
  /** The record this belongs to, so it shows in that record's history. */
  parent?: { type: string; id: string } | null;
  meta?: Record<string, unknown>;
}): Promise<boolean> {
  try {
    const { error } = await createAdminClient().from("audit_log").insert({
      actor_id: entry.actorId,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId ?? null,
      committee_id: entry.committeeId ?? null,
      subject_id: entry.subjectId ?? null,
      ...(entry.parent ? { parent_type: entry.parent.type, parent_id: entry.parent.id } : {}),
      source: "app",
      meta: entry.meta ?? {},
    });
    if (error) {
      console.error("[audit] write failed", entry.action, error.message);
      return false;
    }
    return true;
  } catch (error) {
    console.error("[audit] write failed", entry.action, error);
    return false;
  }
}
