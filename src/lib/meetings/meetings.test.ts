import { describe, expect, it } from "vitest";
import { canMove, isFinal } from "./lifecycle";
import { expandRepeat } from "./recurrence";
import { formatMeetingTime, localInputToUtc, utcToLocalInput } from "./time";
import { suggestedProvider } from "./categories";

describe("meeting lifecycle", () => {
  it("allows the normal path and refuses jumps", () => {
    expect(canMove("draft", "scheduled")).toBe(true);
    expect(canMove("scheduled", "open")).toBe(true);
    expect(canMove("open", "completed")).toBe(true);
    expect(canMove("draft", "completed")).toBe(false);
    expect(canMove("completed", "scheduled")).toBe(false);
    expect(canMove("cancelled", "scheduled")).toBe(false);
    expect(canMove("live", "cancelled")).toBe(false);
    expect(isFinal("completed") && isFinal("cancelled") && !isFinal("open")).toBe(true);
  });
});

describe("time zones", () => {
  it("reads a local time in Accra as UTC", () => {
    expect(localInputToUtc("2027-01-14T18:30", "Africa/Accra")).toBe("2027-01-14T18:30:00.000Z");
  });
  it("reads a local time in London across daylight saving", () => {
    expect(localInputToUtc("2027-07-01T09:00", "Europe/London")).toBe("2027-07-01T08:00:00.000Z");
    expect(localInputToUtc("2027-01-01T09:00", "Europe/London")).toBe("2027-01-01T09:00:00.000Z");
  });
  it("round-trips to the input format", () => {
    expect(utcToLocalInput("2027-07-01T08:00:00.000Z", "Europe/London")).toBe("2027-07-01T09:00");
  });
  it("rejects malformed input", () => {
    expect(localInputToUtc("14/01/2027 18:30")).toBeNull();
  });
  it("formats a time range", () => {
    expect(formatMeetingTime("2027-01-14T18:30:00Z", "2027-01-14T20:00:00Z")).toBe("Thu, 14 Jan 2027, 18:30–20:00");
  });
});

describe("repeats", () => {
  it("makes one occurrence when not repeating", () => {
    expect(expandRepeat("2027-01-14T18:30:00Z", null, "none", 6)).toHaveLength(1);
  });
  it("steps weekly and keeps the length", () => {
    const r = expandRepeat("2027-01-14T18:30:00.000Z", "2027-01-14T20:00:00.000Z", "weekly", 3);
    expect(r.map((x) => x.start)).toEqual(["2027-01-14T18:30:00.000Z", "2027-01-21T18:30:00.000Z", "2027-01-28T18:30:00.000Z"]);
    expect(r[2].end).toBe("2027-01-28T20:00:00.000Z");
  });
  it("keeps month ends in short months", () => {
    const r = expandRepeat("2027-01-31T18:00:00.000Z", null, "monthly", 3);
    expect(r.map((x) => x.start.slice(0, 10))).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
  it("caps the series at 12", () => {
    expect(expandRepeat("2027-01-14T18:30:00Z", null, "fortnightly", 40)).toHaveLength(12);
  });
});

describe("provider suggestion", () => {
  it("suggests a link for institutional sessions and in person otherwise", () => {
    expect(suggestedProvider("institutional")).toBe("link");
    expect(suggestedProvider("executive")).toBe("in_person");
  });
});
