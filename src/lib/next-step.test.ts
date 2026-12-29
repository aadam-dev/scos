import { describe, expect, it } from "vitest";
import { nextStep } from "@/lib/next-step";

const done = { membership_status: "active", committee_id: "c", orientation_completed_at: "2026-01-01", details_confirmed_at: "2026-01-01" };

describe("where someone goes after signing in", () => {
  it("sends each person to the first thing they haven't finished", () => {
    expect(nextStep(null)).toBe("/membership");
    expect(nextStep({ ...done, membership_status: "suspended" })).toBe("/membership");
    expect(nextStep({ ...done, committee_id: null })).toBe("/membership");
    expect(nextStep({ ...done, orientation_completed_at: null, details_confirmed_at: null })).toBe("/orientation");
    expect(nextStep({ ...done, details_confirmed_at: null })).toBe("/onboarding");
    expect(nextStep(done)).toBeNull();
  });
});
