import type { StatusTone } from "@/components/workspace";
import type { Profile } from "@/lib/types";

/** Visits and the people met on them. Client-safe: words and rules only. */
export const VISIT_KINDS = { school: "School", university: "University", mosque: "Masjid", hospital: "Hospital", community: "Community", street: "Street", other: "Other" } as const;
export type VisitKind = keyof typeof VISIT_KINDS;

export const PERSON_KINDS = { student: "Student", parent: "Parent", teacher: "Teacher", community: "Community member", other: "Other" } as const;
export type PersonKind = keyof typeof PERSON_KINDS;

export const PERSON_STATUS: Record<"new" | "contacted" | "interested" | "joined" | "closed", { label: string; tone: StatusTone }> = {
  new: { label: "Not contacted", tone: "warn" },
  contacted: { label: "Contacted", tone: "brand" },
  interested: { label: "Interested", tone: "brand" },
  joined: { label: "Joined", tone: "pos" },
  closed: { label: "No further contact", tone: "neutral" },
};
export type PersonStatus = keyof typeof PERSON_STATUS;
export const OPEN_STATUSES: PersonStatus[] = ["new", "contacted", "interested"];

export interface Visit {
  id: string;
  title: string;
  kind: VisitKind;
  place: string | null;
  visited_on: string;
  notes: string | null;
  created_by: string | null;
  service_kind: string | null;
  minutes: number | null;
}
export interface PersonMet {
  id: string;
  visit_id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  kind: PersonKind;
  interest: string | null;
  notes: string | null;
  status: PersonStatus;
  assigned_to: string | null;
  next_on: string | null;
  last_contacted_at: string | null;
  under_18: boolean;
  collected_by: string | null;
  created_at: string;
}
export interface Tally {
  visit_id: string;
  people: number;
  waiting: number;
  joined: number;
}

/** The same rule as `is_outreach_lead` in the database, which is what holds it. */
export const isOutreachLead = (p: Pick<Profile, "role" | "position">) => p.role === "chair" || p.role === "secretary" || p.position === "outreach";

/** A row of the sheet, as typed. */
export interface SheetRow {
  name: string;
  phone: string;
  email: string;
  interest: string;
}
export const EMPTY_ROW: SheetRow = { name: "", phone: "", email: "", interest: "" };
export const SHEET_COLUMNS = ["name", "phone", "email", "interest"] as const;
export const isBlank = (r: SheetRow) => SHEET_COLUMNS.every((k) => !r[k].trim());

/** Cells copied from Excel or Google Sheets, laid over the rows from the cell they were pasted into. */
export function pasteInto(rows: SheetRow[], text: string, row: number, column: number, max = 50): SheetRow[] {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n").map((l) => l.split("\t"));
  // The heading row of a spreadsheet is not a person.
  if (lines.length > 1 && lines[0]!.length > 1 && lines[0]!.every((c) => /^\s*(full )?(names?|phone|phone number|number|mobile|whatsapp|e-?mail|email address|interest|interested in|notes?)?\s*$/i.test(c))) lines.shift();
  const out = rows.map((r) => ({ ...r }));
  lines.forEach((cells, i) => {
    const at = row + i;
    if (at >= max) return;
    while (out.length <= at) out.push({ ...EMPTY_ROW });
    cells.forEach((cell, j) => {
      const key = SHEET_COLUMNS[column + j];
      if (key) out[at]![key] = cell.trim().replace(/^"([\s\S]*)"$/, "$1");
    });
  });
  return out;
}

/** Digits for a WhatsApp link, or null when the number has no country code to go by. */
export function whatsappNumber(phone: string | null): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+") && digits.length >= 8 && digits.length <= 15) return digits;
  if (digits.startsWith("00") && digits.length >= 10 && digits.length <= 17) return digits.slice(2);
  return null;
}
