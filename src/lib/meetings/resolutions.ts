import type { StructuredMinutes } from "@/lib/meeting-minutes";

export type ResolutionDraft = { agenda_order: number; seq: number; text: string };

/** Each non-empty line under "Decisions" is one resolution, numbered agenda.item (3.1, 3.2). */
export function parseResolutions(structured: StructuredMinutes | null | undefined): ResolutionDraft[] {
  const out: ResolutionDraft[] = [];
  for (const item of structured?.agenda_items ?? []) {
    const lines = (item.decisions ?? "")
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)]|[a-z][.)])\s+/i, "").trim())
      .filter((line) => line.length > 0);
    lines.forEach((text, i) => out.push({ agenda_order: item.order, seq: i + 1, text: text.slice(0, 2000) }));
  }
  return out;
}

export const resolutionLabel = (r: { agenda_order: number; seq: number }) => `${r.agenda_order}.${r.seq}`;

/** Who to ask for sign-off: the meeting's chair, else the committee chair; the vice chair when a chair wrote them. */
export function signOffCandidates(input: {
  preparerId: string;
  meetingChairId: string | null;
  people: { id: string; role: string | null; position: string | null }[];
}): string[] {
  const chairs = new Set(input.people.filter((p) => p.role === "chair").map((p) => p.id));
  if (input.meetingChairId) chairs.add(input.meetingChairId);
  const preparerIsChair = chairs.has(input.preparerId);
  const primary = input.meetingChairId ?? input.people.find((p) => p.role === "chair")?.id ?? null;
  if (!preparerIsChair && primary && primary !== input.preparerId) return [primary];
  return input.people.filter((p) => p.position === "vice_chair" && p.id !== input.preparerId).map((p) => p.id);
}
