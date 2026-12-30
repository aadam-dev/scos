import type { StatusTone } from "@/components/workspace";

/** IOU's community service supervisor form. Client-safe: words, shapes and rules only. */
export const GRADES = { excellent: "Excellent", very_good: "Very good", good: "Good", fair: "Fair", poor: "Poor" } as const;
export type Grade = keyof typeof GRADES;
/** The three things IOU asks a supervisor to grade, in IOU's words. */
export const GRADED = { relation: "Relation with others", learning: "Ability to learn", quality: "Quality of work" } as const;
export type Graded = keyof typeof GRADED;
export const AFFIRMATION = "I, hereby, affirm that the work reported by the student in this form is a volunteer work.";
export const WORK_TYPES = { online: "Online work", ground: "Ground work", both: "Online and ground work" } as const;

export type FormStatus = "sent" | "returned" | "signed" | "uploaded" | "accepted" | "declined" | "withdrawn";
export interface FormLog { id: string; title: string; date: string; minutes: number; kind: string; register: boolean }
export interface ServiceForm {
  id: string; kind: "committee" | "outside"; status: FormStatus; member_id: string; committee_id: string | null;
  student_name: string; student_number: string; work_type: keyof typeof WORK_TYPES; organisation: string; country: string; city: string;
  starts_on: string; ends_on: string; minutes: number; job_description: string; activities: FormLog[];
  supervisor_name: string | null; supervisor_email: string | null; grade_relation: Grade | null; grade_learning: Grade | null; grade_quality: Grade | null;
  remarks: string | null; return_note: string | null; signed_at: string | null; signed_by: string | null; code: string | null; link_until: string | null;
  sent_at: string; uploaded_at: string | null; answered_at: string | null; iou_note: string | null; confirmed_at: string | null; confirmed_by: string | null; created_at: string;
}
export const FORM_COLUMNS =
  "id, kind, status, member_id, committee_id, student_name, student_number, work_type, organisation, country, city, starts_on, ends_on, minutes, job_description, activities, supervisor_name, supervisor_email, grade_relation, grade_learning, grade_quality, remarks, return_note, signed_at, signed_by, code, link_until, sent_at, uploaded_at, answered_at, iou_note, confirmed_at, confirmed_by, created_at";

/** Where a form has got to, in a few words. */
export function formStage(f: Pick<ServiceForm, "status" | "confirmed_at">): { label: string; tone: StatusTone } {
  if (f.status === "accepted") return f.confirmed_at ? { label: "Approved by IOU", tone: "pos" } : { label: "Approval to confirm", tone: "brand" };
  return ({
    sent: { label: "Waiting for signature", tone: "brand" },
    returned: { label: "Needs changes", tone: "warn" },
    signed: { label: "Signed, to upload", tone: "warn" },
    uploaded: { label: "With IOU", tone: "brand" },
    declined: { label: "Not approved", tone: "neg" },
    withdrawn: { label: "Taken back", tone: "neutral" },
  } as const)[f.status];
}

/** A first draft of the job description from the logs, biggest kinds first. */
export function draftDescription(logs: { kind: string; minutes: number }[], committee: string): string {
  const by = new Map<string, number>();
  for (const l of logs) by.set(l.kind, (by.get(l.kind) ?? 0) + l.minutes);
  const parts = [...by].sort((a, b) => b[1] - a[1]).map(([kind, m]) => `${kind} (${(m / 60).toLocaleString("en-GB", { maximumFractionDigits: 2 })} h)`);
  const shown = parts.length > 7 ? [...parts.slice(0, 7), "other committee activities"] : parts;
  const list = shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : (shown[0] ?? "");
  return list ? `Volunteer with ${committee}. Work done: ${list}.`.slice(0, 1200) : "";
}

/** To the quarter hour: a form states the exact figure, never a rounded one. */
export const exactHours = (minutes: number) => (minutes / 60).toLocaleString("en-GB", { maximumFractionDigits: 2 });
