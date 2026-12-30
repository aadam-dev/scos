import type { StatusTone } from "@/components/ui/status-chip";

export const PLAN_STATUS = ["idea", "planned", "scheduled", "active", "completed", "archived"] as const;
export const PLAN_LABEL: Record<string, { label: string; tone: StatusTone }> = {
  idea: { label: "Idea", tone: "neutral" },
  planned: { label: "Planned", tone: "neutral" },
  scheduled: { label: "Date set", tone: "brand" },
  active: { label: "Under way", tone: "brand" },
  completed: { label: "Done", tone: "pos" },
  archived: { label: "Put away", tone: "neutral" },
};
/** The board's columns, left to right. Archived items stay off it. */
export const PLAN_COLUMNS = [
  { title: "Ideas", statuses: ["idea"] },
  { title: "Planned", statuses: ["planned", "scheduled"] },
  { title: "Under way", statuses: ["active"] },
  { title: "Done", statuses: ["completed"] },
] as const;
