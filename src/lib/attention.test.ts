import { describe, expect, it } from "vitest";
import { attentionFrom, type AttentionFacts } from "./attention";
import { byNeed, standingOf, type StandingRow } from "./standing";
import { daysTo, whenText } from "./dates";

const now = new Date("2026-12-24T09:00:00Z");
const none: AttentionFacts = { openMeetings: [], invites: [], myLogsWithoutEvidence: 0, plans: [], orientationPending: false, quizPending: false, awareness: null, admin: null, finance: null, officer: null };

describe("needs you", () => {
  it("opens the Awareness Month the prizes belong to", () => {
    const [prizes] = attentionFrom({ ...none, officer: { waiting: [], late: [], quiet: [], prizes: 3, prizesIn: "spring" } }, new Date("2026-12-29"));
    expect(prizes!.href).toBe("/officer/awareness/judging?cycle=spring");
  });
  it("is empty when nothing is waiting", () => expect(attentionFrom(none, now)).toEqual([]));

  it("walks a supervisor form to whoever has the next step", () => {
    const list = attentionFrom({ ...none, forms: { mine: [{ id: "a", status: "signed" }, { id: "b", status: "returned" }], toSign: 0, toConfirm: 2 } }, now);
    expect(list.map((n) => n.href)).toEqual(["/service-forms/a", "/service-forms/b", "/admin/service-forms"]);
    expect(attentionFrom({ ...none, forms: { mine: [], toSign: 1, toConfirm: 0 } }, now)[0]!.title).toBe("1 supervisor form to sign");
  });

  it("puts an open meeting before everything else", () => {
    const list = attentionFrom({ ...none, orientationPending: true, myLogsWithoutEvidence: 2, openMeetings: [{ id: "m", title: "Executive" }], officer: { waiting: [{ id: "r", committee: "Accra", at: "2026-12-20" }], late: ["Lagos"], quiet: [] } }, now);
    expect(list[0]!.id).toBe("checkin:m");
    expect(list[1]!.id).toBe("report:r");
  });

  it("puts an urgent message above ordinary work, and an invitation below it", () => {
    const m = { ask: "coming" as const, urgent: false, happens_at: "2026-12-30T17:00:00Z", reply_by: null };
    const list = attentionFrom({ ...none, finance: { withoutReceipt: 1 }, messages: [{ ...m, id: "a", title: "Webinar" }, { ...m, id: "b", title: "Rules change", ask: "confirm", urgent: true, happens_at: null }] }, now);
    expect(list.map((n) => n.id)).toEqual(["message:b", "receipts", "message:a"]);
    expect(list[0]!.pill).toBe("Urgent");
  });

  it("leaves out plans that are not close, and marks late ones", () => {
    const list = attentionFrom({ ...none, plans: [{ id: "a", title: "Far", due: "2027-02-01" }, { id: "b", title: "Late", due: "2026-12-20" }] }, now);
    expect(list).toHaveLength(1);
    expect(list[0]!.due?.overdue).toBe(true);
  });

  it("asks a chair about a report only while it is theirs to finish", () => {
    const admin = { requests: 0, logsToSend: 0, minutesOwed: [], minutesToSign: [] };
    const has = (status: "draft" | "submitted" | "returned" | "accepted", deadline: string) => attentionFrom({ ...none, admin: { ...admin, report: { status, deadline } } }, now).length;
    expect(has("draft", "2026-12-30")).toBe(1);
    expect(has("draft", "2027-03-30")).toBe(0);
    expect(has("returned", "2027-03-30")).toBe(1);
    expect(has("submitted", "2026-12-01")).toBe(0);
    expect(has("accepted", "2026-12-01")).toBe(0);
  });
});

it("asks a chair to close a semester that is over, and to start the next", () => {
  const admin = { requests: 0, logsToSend: 0, minutesOwed: [], minutesToSign: [], report: null };
  const title = (semester: "over" | "closed" | null) => attentionFrom({ ...none, admin: { ...admin, semester } }, now)[0]?.title;
  expect([title("over"), title("closed"), title(null)]).toEqual(["Close the semester", "Start the next semester", undefined]);
});

describe("committee standing", () => {
  const good: StandingRow = { committee_id: "1", name: "A", slug: "a", city: "A", country: "GH", members: 10, members_on_track: 7, minutes_claimed: 6000, logs: 20, logs_with_evidence: 19, attendance_present: 80, attendance_expected: 100, meetings_held: 4, last_meeting_on: "2026-12-15", last_activity_on: "2026-12-20" };
  it("says nothing is wrong when every rule is met", () => expect(standingOf(good, now)).toMatchObject({ key: "well", reasons: [] }));
  it("names each rule that was missed", () => {
    const s = standingOf({ ...good, attendance_present: 40, last_meeting_on: "2026-11-10" }, now);
    expect(s.key).toBe("watch");
    expect(s.reasons).toEqual(["No meeting for 44 days", "Attendance 40%"]);
  });
  it("tells quiet apart from never started", () => {
    expect(standingOf({ ...good, last_meeting_on: "2026-10-01", last_activity_on: "2026-10-05" }, now).key).toBe("quiet");
    expect(standingOf({ ...good, members: 0, logs: 0, meetings_held: 0 }, now).key).toBe("not_started");
  });
  it("lists those who need help first", () => {
    const rows = [good, { ...good, name: "Q", last_meeting_on: null, last_activity_on: null }].map((row) => ({ row, standing: standingOf(row, now) }));
    expect(rows.sort(byNeed)[0]!.row.name).toBe("Q");
  });
});

describe("dates", () => {
  it("counts calendar days, not hours", () => {
    expect(daysTo("2026-12-25", now)).toBe(1);
    expect(daysTo("2026-12-24T23:00:00Z", now)).toBe(0);
    expect(whenText("2026-12-22", now)).toBe("2 days ago");
  });
});
