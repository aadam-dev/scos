import { describe, expect, it } from "vitest";
import { looseEnds, nextSemester, reached, semesterStage } from "./semester";

const term = { semester_start: "2026-09-01", semester_end: "2027-01-31" };
const closed = { starts_on: "2026-09-01", ends_on: "2027-01-31", reopened_at: null };

describe("semester", () => {
  it("knows where it is", () => {
    expect(semesterStage(term, [], "2026-08-01")).toBe("upcoming");
    expect(semesterStage(term, [], "2027-01-31")).toBe("running");
    expect(semesterStage(term, [], "2027-02-01")).toBe("over");
    expect(semesterStage(term, [closed], "2027-01-15")).toBe("closed");
    expect(semesterStage(term, [{ ...closed, reopened_at: "2027-01-16" }], "2027-01-17")).toBe("running");
    expect(semesterStage({ semester_start: "2027-02-01", semester_end: "2027-06-30" }, [closed], "2027-02-10")).toBe("running");
  });
  it("suggests the next one straight after the last", () => expect(nextSemester("2027-01-31")).toEqual({ from: "2027-02-01", to: "2027-06-30" }));
  it("needs both the hours and the attendance", () => {
    const p = { name: "A", claimed: 600, reviewed: 0, present: 6, expected: 10 };
    expect(reached(p)).toBe(true);
    expect(reached({ ...p, claimed: 599 })).toBe(false);
    expect(reached({ ...p, present: 5 })).toBe(false);
    expect(reached({ ...p, present: 0, expected: 0 })).toBe(false);
  });
  it("lists only what is loose", () => {
    expect(looseEnds({ unsent_logs: 0, logs: 4, logs_with_evidence: 4, minutes_missing: 0, sent: 0 })).toEqual([]);
    expect(looseEnds({ unsent_logs: 1, logs: 4, logs_with_evidence: 2, minutes_missing: 0, sent: 90 }).map((l) => l.label)).toEqual(["1 log not yet sent to IOU", "2 logs without evidence", "1.5 hours still with IOU"]);
  });
});
