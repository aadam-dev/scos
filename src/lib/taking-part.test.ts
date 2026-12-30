import { describe, expect, it } from "vitest";
import { byDistance, fallingText, kindWords, needsCall, partReasons, type PersonPart } from "@/lib/taking-part";

const now = new Date("2026-12-30T12:00:00Z");
const p = (over: Partial<PersonPart>): PersonPart => ({ profile_id: "1", full_name: "Amina", status: "taking_part", missed_in_a_row: 0, meetings_counted: 4, meetings_came: 4, last_came_on: "2026-12-20", last_service_on: "2026-12-21", away_until: null, contacted_at: null, contacted_by: null, contact_note: null, ...over });

describe("who is falling away, in words", () => {
  it("gives every reason that applies", () => {
    expect(partReasons(p({ status: "slipping", missed_in_a_row: 2, meetings_counted: 5, meetings_came: 2 }), now)).toEqual(["Missed the last 2 meetings", "Came to 2 of 5 this semester"]);
    expect(partReasons(p({ status: "fallen", missed_in_a_row: 3, last_service_on: "2026-10-25" }), now)).toEqual(["Missed the last 3 meetings", "No service for 66 days"]);
    expect(partReasons(p({ status: "fallen", missed_in_a_row: 3, last_service_on: null }), now)[1]).toBe("No service logged");
  });
  it("says what it can about everyone else", () => {
    expect(partReasons(p({}), now)).toEqual(["Last came on 20 Dec"]);
    expect(partReasons(p({ last_came_on: null }), now)).toEqual(["Last service on 21 Dec"]);
    expect(partReasons(p({ status: "away", away_until: "2027-01-15" }), now)).toEqual(["Away until 15 Jan"]);
  });
  it("doesn't ask for a second call within two weeks", () => {
    expect(needsCall(p({ status: "slipping" }), now)).toBe(true);
    expect(needsCall(p({ status: "slipping", contacted_at: "2026-12-20T12:00:00Z" }), now)).toBe(false);
    expect(needsCall(p({ status: "slipping", contacted_at: "2026-12-10T12:00:00Z" }), now)).toBe(true);
    expect(needsCall(p({ status: "away" }), now)).toBe(false);
  });
  it("puts those furthest gone first, and those already called after them", () => {
    const called = p({ full_name: "C", status: "fallen", contacted_at: new Date().toISOString() });
    expect([called, p({ full_name: "S", status: "slipping" }), p({ full_name: "F", status: "fallen" }), p({ full_name: "T" })].sort(byDistance).map((x) => x.full_name)).toEqual(["F", "S", "C", "T"]);
  });
  it("is kind to the member", () => {
    expect(kindWords(p({ status: "fallen", missed_in_a_row: 3 })).title).toBe("We've missed you");
    expect(kindWords(p({ status: "slipping", missed_in_a_row: 0, meetings_came: 2 })).title).toBe("We'd love to see you more");
  });
  it("counts in one short line", () => {
    expect(fallingText({ slipping: 2, fallen: 1 })).toBe("1 fallen away, 2 slipping");
    expect(fallingText({ slipping: 0, fallen: 0 })).toBeNull();
  });
});
