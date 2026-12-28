import { describe, expect, it } from "vitest";
import { canClaim, checklist, REWARDS, type Stage } from "./rewards";

const facts = { joined: "2026-01-01", from: "2026-01-01", to: "2026-07-01", started: true, held: 4, excused: 1, missed: 0, rep: 2, minutes: 600, masjids: 4, on_ground: 1, online: 1, awareness: true, role: true, active: true };
const one: Stage = { stage: 1, facts, items: { meetings: true, rep_meetings: true, hours: false, awareness: true, role: true, active: true } };

describe("member rewards", () => {
  it("asks for the 36 hours only for Office 365", () => {
    expect(REWARDS.filter((r) => r.stage === 1 && canClaim(one, r.key)).map((r) => r.key)).toEqual(["id_card", "skills_workshop", "dawah_training"]);
    expect(canClaim({ ...one, items: { ...one.items, hours: true } }, "office_365")).toBe(true);
  });
  it("waits for everything else, and for the stage to begin", () => {
    expect(canClaim({ ...one, items: { ...one.items, role: false } }, "id_card")).toBe(false);
    expect(canClaim({ ...one, facts: { ...facts, started: false } }, "id_card")).toBe(false);
    expect(canClaim({ ...one, stage: 2 }, "appreciation")).toBe(false);
  });
  it("lists every item the database checks", () => {
    const two: Stage = { stage: 2, facts, items: { ...one.items, masjids: true, on_ground: true, online: true } };
    for (const s of [one, two]) expect(checklist(s).map((c) => c.key).sort()).toEqual(Object.keys(s.items).sort());
  });
});
