import { describe, expect, it } from "vitest";
import { agendaForMinutes, parseMarks } from "@/lib/meeting-minutes";
import { chaseDue, chaseWho, daytime } from "./chase";
import { needsAnswer, statusLabel } from "./lifecycle";
import { agendaFor, nextDays, nextSlots, patternText, STANDARD_AGENDA, type MeetingPlan } from "./regular";
import { rhythmOf, type RhythmRow } from "./rhythm";

const plan: MeetingPlan = {
  committee_id: "c", every: "monthly", by_date: false, nth: 2, weekday: 6, month_day: null, starts_on: "2027-01-01", start_time: "18:30:00", duration_minutes: 90, timezone: "Africa/Accra",
  title: "Monthly meeting", provider: "in_person", location: "Hall", join_url: null, chair_id: null, secretary_id: null, agenda: [], topics: {}, updated_by: "u",
};

describe("which days a regular meeting falls on", () => {
  it("finds the second Saturday of each month", () => expect(nextDays(plan, "2027-01-01", 3)).toEqual(["2027-01-09", "2027-02-13", "2027-03-13"]));
  it("finds the last Friday, in months with four and five", () => expect(nextDays({ ...plan, nth: -1, weekday: 5 }, "2027-01-01", 4)).toEqual(["2027-01-29", "2027-02-26", "2027-03-26", "2027-04-30"]));
  it("uses the last day of a short month for the 31st", () => expect(nextDays({ ...plan, by_date: true, month_day: 31 }, "2027-01-15", 3)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]));
  it("skips a day this month that has gone", () => expect(nextDays(plan, "2027-01-10", 1)).toEqual(["2027-02-13"]));
  it("never starts before the date chosen", () => expect(nextDays({ ...plan, starts_on: "2027-03-01" }, "2027-01-01", 1)).toEqual(["2027-03-13"]));
  it("keeps every two weeks on the same rhythm whenever it is asked", () => {
    const f = { ...plan, every: "fortnightly" as const, weekday: 3 };
    const long = nextDays(f, "2027-01-01", 6);
    expect(long.slice(0, 3)).toEqual(["2027-01-06", "2027-01-20", "2027-02-03"]);
    expect(nextDays(f, "2027-01-21", 4)).toEqual(long.slice(2));
  });
  it("keeps the clock time through daylight saving", () => {
    const s = nextSlots({ ...plan, timezone: "Europe/London" }, 4, new Date("2027-02-20T00:00:00Z"));
    expect(s.map((x) => x.start)).toEqual(["2027-03-13T18:30:00.000Z", "2027-04-10T17:30:00.000Z", "2027-05-08T17:30:00.000Z", "2027-06-12T17:30:00.000Z"]);
    expect(s[0]!.end).toBe("2027-03-13T20:00:00.000Z");
  });
  it("leaves out today's meeting once it has begun", () => {
    expect(nextSlots(plan, 1, new Date("2027-01-09T18:29:00Z"))[0]!.day).toBe("2027-01-09");
    expect(nextSlots(plan, 1, new Date("2027-01-09T18:30:00Z"))[0]!.day).toBe("2027-02-13");
  });
  it("says it in words", () => {
    expect(patternText(plan)).toBe("The second Saturday of every month at 18:30");
    expect(patternText({ ...plan, by_date: true, month_day: 22 })).toBe("The 22nd of every month at 18:30");
    expect(patternText({ ...plan, every: "fortnightly", weekday: 3 })).toBe("Every second week on Wednesday at 18:30");
  });
});

describe("the agenda and the minutes", () => {
  it("puts the month's subject before any other business", () => {
    const a = agendaFor({ agenda: [], topics: { "2027-02": "Plan the Awareness Month" } }, "2027-02-13").map((x) => x.topic);
    expect(a[a.indexOf("Any other business") - 1]).toBe("Plan the Awareness Month");
    expect(agendaFor({ agenda: ["One"], topics: {} }, "2027-02-13")).toEqual([{ order: 1, topic: "One" }]);
  });
  it("keeps the items minutes were begun with", () => {
    expect(agendaForMinutes([], { agenda_items: [{ order: 1, topic: "General business", discussion: "x" }] }, STANDARD_AGENDA)).toEqual([{ order: 1, topic: "General business" }]);
    expect(agendaForMinutes([], null, STANDARD_AGENDA)).toHaveLength(STANDARD_AGENDA.length);
  });
  it("counts who has not been marked", () => {
    const f = new FormData();
    for (const id of ["a", "b", "c"]) f.append("person", id);
    f.set("att-a", "present");
    f.set("att-b", "nonsense");
    const { marks, blank } = parseMarks(f);
    expect([...marks]).toEqual([["a", "present"]]);
    expect(blank).toBe(2);
  });
});

describe("asking again", () => {
  const since = "2027-01-09T20:00:00Z";
  const after = (h: number) => new Date(Date.parse(since) + h * 3_600_000);
  it("asks an hour after the meeting, and for minutes the next day", () => {
    expect(chaseDue({ stage: "confirm", since, last_at: null, times: null }, after(0.9))).toBe(false);
    expect(chaseDue({ stage: "confirm", since, last_at: null, times: null }, after(1))).toBe(true);
    expect(chaseDue({ stage: "minutes", since, last_at: null, times: null }, after(17))).toBe(false);
    expect(chaseDue({ stage: "minutes", since, last_at: null, times: null }, after(18))).toBe(true);
  });
  it("waits 1, 2, 4, then 7 days, and never stops", () => {
    for (const [times, days] of [[1, 1], [2, 2], [3, 4], [4, 7], [30, 7]] as const) {
      expect(chaseDue({ stage: "minutes", since, last_at: since, times }, after(days * 24 - 2)), `${times}`).toBe(false);
      expect(chaseDue({ stage: "minutes", since, last_at: since, times }, after(days * 24)), `${times}`).toBe(true);
    }
  });
  it("writes only in the daytime, where the committee is", () => {
    const at = new Date("2027-01-09T21:30:00Z");
    expect(daytime("Africa/Accra", at)).toBe(false);
    expect(daytime("America/New_York", at)).toBe(true);
    expect(daytime("Asia/Kuala_Lumpur", at)).toBe(false);
  });
  it("asks the person responsible, then the chair and secretary from the third time", () => {
    const m = { stage: "minutes" as const, chair_id: "chair", secretary_id: "writer" };
    expect(chaseWho({ ...m, times: null }, ["chair", "sec"], [])).toEqual(["writer"]);
    expect(chaseWho({ ...m, times: 2 }, ["chair", "sec"], [])).toEqual(["writer", "chair", "sec"]);
    expect(chaseWho({ ...m, secretary_id: null, times: null }, ["chair", "sec"], [])).toEqual(["chair", "sec"]);
  });
  it("never asks the writer to sign their own minutes when someone else can", () => expect(chaseWho({ stage: "sign", chair_id: "chair", secretary_id: "writer", times: 9 }, ["chair", "writer"], ["chair"])).toEqual(["chair"]));
});

describe("how a meeting and a committee read", () => {
  it("tells a meeting that never took place from one called off", () => {
    expect(statusLabel({ status: "cancelled", did_not_happen: true }).label).toBe("Didn't happen");
    expect(statusLabel({ status: "cancelled" }).label).toBe("Cancelled");
  });
  it("asks only once the time is over", () => {
    const m = { status: "scheduled" as const, scheduled_at: "2027-01-09T18:30:00Z", ends_at: null };
    expect(needsAnswer(m, Date.parse("2027-01-09T19:30:00Z"))).toBe(false);
    expect(needsAnswer(m, Date.parse("2027-01-09T20:01:00Z"))).toBe(true);
    expect(needsAnswer({ ...m, status: "completed" }, Date.parse("2027-01-09T20:01:00Z"))).toBe(false);
  });
  const now = new Date("2027-01-20T12:00:00Z");
  const row: RhythmRow = { committee_id: "c", name: "Accra", slug: null, country: null, members: 5, has_plan: true, last_held_at: "2027-01-09T18:30:00Z", next_at: "2027-02-13T18:30:00Z", held_this_month: 1, not_held: 0, to_confirm: 0, minutes_owed: 0, owed_since: null };
  it("calls a committee that meets and writes it down on track", () => expect(rhythmOf(row, now)).toMatchObject({ key: "on_track", reasons: [] }));
  it("calls minutes over two weeks late behind", () => {
    expect(rhythmOf({ ...row, minutes_owed: 1, owed_since: "2027-01-09T18:30:00Z" }, now).key).toBe("waiting");
    expect(rhythmOf({ ...row, minutes_owed: 1, owed_since: "2027-01-01T18:30:00Z" }, now).key).toBe("behind");
  });
  it("calls no meeting and none planned behind", () => expect(rhythmOf({ ...row, has_plan: false, last_held_at: null, next_at: null }, now)).toMatchObject({ key: "behind", reasons: ["No regular day set", "No meeting held yet"] }));
});
