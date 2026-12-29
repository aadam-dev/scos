/** Who belongs on a meeting's register: everyone invited, or for an open meeting everyone who had joined by that day. */
export function registerPeople<T extends { id: string; joined_date?: string | null }>(
  committee: T[],
  invited: { profile_id: string | null }[],
  visibility: string | null | undefined,
  heldAt?: string | null,
): T[] {
  if (visibility !== "participants") return heldAt ? committee.filter((p) => !p.joined_date || p.joined_date <= heldAt.slice(0, 10)) : committee;
  const ids = new Set(invited.map((p) => p.profile_id));
  return committee.filter((p) => ids.has(p.id));
}

export type RegisterStatus = "present" | "absent" | "excused";
export const REGISTER_LABEL: Record<RegisterStatus | "none", string> = {
  present: "Present",
  absent: "Absent",
  excused: "Excused",
  none: "Not recorded",
};
export const SOURCE_LABEL: Record<string, string> = {
  button: "Checked in",
  code: "Checked in with the code",
  manual: "Recorded by an organiser",
  livekit: "Joined the video call",
  zoom: "Joined on Zoom",
};

/** CSV with every field quoted, so names with commas or quotes survive spreadsheets. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows
    .map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`).join(","))
    .join("\r\n");
}
