import type { CommitteePosition } from "@/lib/types";

/** Every position, in one place. Treasurer opens the ledger; Assistant treasurer is a title only. */
export const POSITION_LABEL: Record<CommitteePosition, string> = {
  none: "No position",
  vice_chair: "Vice chair",
  assistant_secretary: "Assistant secretary",
  treasurer: "Treasurer",
  assistant_treasurer: "Assistant treasurer",
  outreach: "Student outreach",
  events: "Events",
  it: "IT support",
};
export const POSITION_KEYS = Object.keys(POSITION_LABEL) as [CommitteePosition, ...CommitteePosition[]];
