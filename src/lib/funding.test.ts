import { describe, expect, it } from "vitest";
import { givenIn, halfLabel, halfOf, nextHalf, reportDue, reportIsLate } from "@/lib/funding";

const r = (status: "approved" | "closed" | "declined" | "sent" | "received", approved: number | null, returned = 0, half_year = "2027-S1", received_amount: number | null = null) => ({ status, approved, returned, half_year, received_amount });

describe("funding", () => {
  it("frees what never arrived, once the request is finished", () => {
    expect(givenIn([r("closed", 200, 20, "2027-S1", 150)], "2027-S1")).toBe(130);
    expect(givenIn([r("received", 200, 0, "2027-S1", 150)], "2027-S1")).toBe(200);
  });
  it("counts approvals in the half-year and gives back what was returned", () => {
    expect(givenIn([r("approved", 100), r("closed", 50, 12.5), r("declined", null), r("sent", null), r("approved", 40, 0, "2026-S2")], "2027-S1")).toBe(137.5);
  });
  it("puts dates in the right half-year", () => {
    expect([halfOf("2026-06-30"), halfOf("2026-07-01"), nextHalf("2026-S2"), nextHalf("2027-S1")]).toEqual(["2026-S1", "2026-S2", "2027-S1", "2027-S2"]);
    expect(halfLabel("2027-S1")).toBe("January to June 2027");
  });
  it("wants the report two weeks after the programme, once the money has come", () => {
    expect(reportDue({ programme_on: "2026-12-10" })).toBe("2026-12-24");
    expect(reportIsLate({ programme_on: "2026-12-10", status: "received" }, "2026-12-24")).toBe(false);
    expect(reportIsLate({ programme_on: "2026-12-10", status: "received" }, "2026-12-25")).toBe(true);
    expect(reportIsLate({ programme_on: "2026-12-10", status: "approved" }, "2027-02-01")).toBe(false);
  });
});
