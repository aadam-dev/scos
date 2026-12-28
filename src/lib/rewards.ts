/** Member rewards, from IOU's orientation document. The rules are checked in the database; this is how they read. */
export type RewardKey = "id_card" | "office_365" | "skills_workshop" | "dawah_training" | "semester_25" | "ilm_50" | "appreciation" | "darussalam" | "insights_feature";

export const REWARDS: { key: RewardKey; stage: 1 | 2; title: string; about: string; places?: "semester_or_course" | "darussalam" }[] = [
  { key: "id_card", stage: 1, title: "Student Committee ID card", about: "Your card as a committee member." },
  { key: "office_365", stage: 1, title: "Office 365 for a year", about: "Needs the 36 hours as well." },
  { key: "skills_workshop", stage: 1, title: "Skills workshops", about: "Workshops arranged by IOU." },
  { key: "dawah_training", stage: 1, title: "Dawah training", about: "Training in giving dawah." },
  { key: "semester_25", stage: 2, title: "25% off next semester", about: "This or the $50 course, not both.", places: "semester_or_course" },
  { key: "ilm_50", stage: 2, title: "An Ilm Institute course worth $50", about: "This or 25% off next semester, not both.", places: "semester_or_course" },
  { key: "appreciation", stage: 2, title: "Certificate of Appreciation", about: "Issued by IOU." },
  { key: "darussalam", stage: 2, title: "Darussalam access for a year", about: "Islamic books online.", places: "darussalam" },
  { key: "insights_feature", stage: 2, title: "A chance to feature in IOU Insights", about: "IOU chooses who appears in the magazine." },
];
export const rewardTitle = (key: string) => REWARDS.find((r) => r.key === key)?.title ?? "A reward";

export const CLAIM_STATUS = {
  claimed: { label: "With the SC Officers", tone: "warn" },
  confirmed: { label: "Confirmed", tone: "brand" },
  sent: { label: "Sent to IOU", tone: "brand" },
  given: { label: "Given", tone: "pos" },
  declined: { label: "Declined", tone: "neg" },
} as const;
export type ClaimStatus = keyof typeof CLAIM_STATUS;

export interface Facts {
  joined: string; from: string; to: string; started: boolean;
  held: number; excused: number; missed: number; rep: number; minutes: number;
  masjids: number; on_ground: number; online: number;
  awareness: boolean; role: boolean; active: boolean;
}
export interface Stage { stage: 1 | 2; facts: Facts; items: Record<string, boolean> }

const h = (minutes: number) => (minutes / 60).toLocaleString("en-GB", { maximumFractionDigits: 1 });
export const CHAIR_ITEMS = [
  { key: "awareness", label: "Took part in Awareness Month" },
  { key: "role", label: "Carried out their role" },
  { key: "active", label: "Active, and encouraged others" },
] as const;

/** The checklist in the order people read it. `have` says where they stand. */
export function checklist({ stage, facts: f, items }: Stage): { key: string; label: string; have: string; done: boolean }[] {
  const line = (key: string, label: string, have: string) => ({ key, label, have, done: items[key] === true });
  return [
    line("meetings", "Every committee meeting, or a reason given for up to 3", f.held === 0 ? "No meetings held yet" : f.missed ? `${f.missed} missed with no reason` : f.excused ? `${f.held} held, ${f.excused} with a reason` : `All ${f.held} attended`),
    line("rep_meetings", "Both All Rep meetings", `${Math.min(f.rep, 2)} of 2`),
    line("hours", stage === 1 ? "36 hours reviewed by IOU, for Office 365 only" : "72 hours reviewed by IOU", `${h(f.minutes)} of ${stage === 1 ? 36 : 72}`),
    ...(stage === 2
      ? [line("masjids", "Flyers at 4 masjids", `${Math.min(f.masjids, 4)} of 4`), line("on_ground", "One on-ground event", f.on_ground ? "Done" : "Not yet"), line("online", "One online event with your team", f.online ? "Done" : "Not yet")]
      : []),
    ...CHAIR_ITEMS.map((c) => line(c.key, c.key === "awareness" ? "Took part in Awareness Month" : c.key === "role" ? "Carried out your role" : "Active, and encouraged others", items[c.key] ? "Confirmed by your chair" : "Your chair confirms this")),
  ];
}

/** Can this reward be asked for now? The database checks again. */
export const canClaim = (s: Stage, key: RewardKey) => s.facts.started && Object.entries(s.items).every(([k, done]) => done || (s.stage === 1 && k === "hours" && key !== "office_365"));
