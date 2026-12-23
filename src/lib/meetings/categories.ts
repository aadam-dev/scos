export const MEETING_CATEGORIES = {
  executive: { label: "Executive committee", short: "Executive" },
  general: { label: "General committee", short: "General" },
  departmental: { label: "Departmental", short: "Department" },
  finance: { label: "Finance", short: "Finance" },
  emergency: { label: "Emergency", short: "Emergency" },
  working_group: { label: "Working group", short: "Working group" },
  training: { label: "Training", short: "Training" },
  workshop: { label: "Workshop", short: "Workshop" },
  institutional: { label: "Institutional (with IOU or partners)", short: "Institutional" },
  other: { label: "Other", short: "Other" },
} as const;

export type MeetingCategory = keyof typeof MEETING_CATEGORIES;

export function asCategory(value: unknown): MeetingCategory {
  return typeof value === "string" && value in MEETING_CATEGORIES ? (value as MeetingCategory) : "general";
}

/** How people join. Video rooms (LiveKit, Zoom) are reserved for later. */
export const MEETING_PROVIDERS = {
  in_person: { label: "In person" },
  link: { label: "Online, with a link (Zoom, Meet, Teams…)" },
} as const;
export type OfferedProvider = keyof typeof MEETING_PROVIDERS;

/** A starting suggestion only; whoever schedules the meeting can change it. */
export function suggestedProvider(category: MeetingCategory): OfferedProvider {
  return category === "institutional" || category === "training" || category === "workshop" ? "link" : "in_person";
}
