import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildReportPackWorkbook } from "@/lib/export/report-pack";
import { renderReportPackPdf } from "@/lib/pdf/report-pack";
import { pdfText } from "@/lib/pdf/pdf-text";
import { buildPack, commonSemester, readPeriod, type PackAwareness, type PackCommittee, type PackFigures } from "@/lib/report-pack-model";

const semester = { from: "2026-09-01", to: "2027-01-31" };
const row = (over: Partial<PackCommittee>): PackCommittee => ({
  committee_id: over.name ?? "x", name: "Accra Student Committee", slug: "accra-sc", city: "Accra", country: "Ghana", members: 10, members_on_track: 6,
  minutes_claimed: 6000, minutes_sent: 4800, minutes_reviewed: 3000, logs: 40, logs_with_evidence: 36, attendance_present: 80, attendance_expected: 100,
  meetings_held: 5, last_meeting_on: "2026-12-20", last_activity_on: "2026-12-20", ...over,
});
const figures: PackFigures = {
  committees: [
    row({}),
    row({ name: "Lagos Student Committee", members: 5, members_on_track: 0, minutes_claimed: 600, minutes_sent: 0, minutes_reviewed: 0, logs: 10, logs_with_evidence: 2, attendance_present: 10, attendance_expected: 50, meetings_held: 1, last_meeting_on: "2026-10-01", last_activity_on: "2026-10-02" }),
    row({ name: "Rabat Student Committee", members: 0, members_on_track: 0, minutes_claimed: 0, minutes_sent: 0, minutes_reviewed: 0, logs: 0, logs_with_evidence: 0, attendance_present: 0, attendance_expected: 0, meetings_held: 0, last_meeting_on: null, last_activity_on: null }),
  ],
  months: ["2026-11-01", "2026-12-01", "2027-01-01"].map((month, i) => ({ month, minutes_claimed: [3000, 3600, 0][i]!, logs: 1, meetings_held: 1, attendance_present: 1, attendance_expected: 2 })),
  kinds: [{ category: "Teaching", logs: 30, minutes_claimed: 4950 }, { category: null, logs: 20, minutes_claimed: 1650 }],
};
const awareness: PackAwareness[] = [
  { title: "Awareness Month 2026", deadline: "2026-12-31T23:00:00Z", rows: [
    { committeeId: "a", committee: "Accra Student Committee", stage: "Accepted", stageKey: "accepted", late: false, submittedAt: "2026-12-10T10:00:00Z", activities: 7, reach: 1200, people: 9 },
    { committeeId: "l", committee: "Lagos Student Committee", stage: "Submitted", stageKey: "submitted", late: false, submittedAt: "2026-12-12T10:00:00Z", activities: 3, reach: 300, people: 4 },
  ] },
];
const pack = (today = "2026-12-26") => buildPack({ figures, awareness, period: semester, today });

describe("the period", () => {
  it("defaults to the semester most committees are in", () => {
    const a = { semester_start: "2026-09-01", semester_end: "2027-01-31" };
    expect(commonSemester([a, { semester_start: "2026-01-01", semester_end: "2026-06-30" }, a], "2026-12-26")).toEqual(semester);
    expect(commonSemester([], "2026-12-26")).toEqual({ from: "2026-01-01", to: "2026-12-26" });
    expect(readPeriod({}, semester)).toEqual({ ...semester, problem: null });
  });
  it("takes any sensible dates and explains the rest", () => {
    expect(readPeriod({ from: "2026-02-01", to: "2026-06-30" }, semester)).toEqual({ from: "2026-02-01", to: "2026-06-30", problem: null });
    for (const bad of [{ from: "2026-02-01" }, { from: "2026-02-30", to: "2026-06-30" }, { from: "2026-06-30", to: "2026-02-01" }, { from: "2020-01-01", to: "2026-01-01" }, { from: ["2026-01-01", "x"], to: "2026-02-01" }]) {
      expect(readPeriod(bad, semester)).toMatchObject({ ...semester, problem: expect.any(String) });
    }
  });
});

describe("the figures", () => {
  it("adds committees up, those who need help first, and names the silent ones apart", () => {
    const p = pack();
    expect(p.committees.map((c) => c.row.name)).toEqual(["Lagos Student Committee", "Accra Student Committee"]);
    expect(p.silent).toEqual(["Rabat"]);
    expect(p.totals).toMatchObject({ members: 15, minutes_claimed: 6600, logs: 50, meetings_held: 6 });
    // Shares come from the totals, not from averaging percentages.
    expect(p.attendance).toBe(60);
    expect(p.evidence).toBe(76);
    expect(p.kinds).toEqual([{ label: "Teaching", logs: 30, minutes: 4950, share: 75 }, { label: "Not said", logs: 20, minutes: 1650, share: 25 }]);
  });
  it("calls a period before any records empty, not a programme gone quiet", () => {
    const none = figures.committees.map((c) => ({ ...c, logs: 0, meetings_held: 0, minutes_claimed: 0, last_meeting_on: null, last_activity_on: null }));
    const p = buildPack({ figures: { committees: none, months: [], kinds: [] }, awareness: [], period: { from: "2020-02-01", to: "2020-06-30" }, today: "2026-12-26" });
    expect(p).toMatchObject({ committees: [], headlines: [], counts: { quiet: 0 } });
  });
  it("leaves out months that have not begun", () => {
    expect(pack().months.map((m) => m.month)).toEqual(["2026-11-01", "2026-12-01"]);
  });
  it("judges a finished semester as it stood on its last day", () => {
    const later = pack("2027-06-01");
    expect(later.running).toBe(false);
    // 42 days after its last meeting, not half a year: one missed rule.
    expect(later.committees.find((c) => c.row.name.startsWith("Accra"))!.standing).toMatchObject({ key: "watch", reasons: ["No meeting for 42 days", "No service logged for 42 days"] });
  });
  it("says hours are claimed, never approved", () => {
    const text = pack().headlines.join(" ");
    expect(text).toContain("15 members in 2 committees claimed 110 hours of service so far, in 50 logs.");
    expect(text).toContain("IOU has reviewed 50 of those hours and has another 30 to look at.");
    expect(text).toContain("Awareness Month 2026: 1 of 2 reports accepted, 1 waiting for a decision.");
    expect(text).not.toMatch(/approved/i);
  });
});

describe("the files", () => {
  const made = { preparedBy: "Sister Noor", generatedAt: "Sat, 26 Dec 2026" };
  it("makes a PDF, even for an empty period", async () => {
    const empty = buildPack({ figures: { committees: [], months: [], kinds: [] }, awareness: [], period: semester, today: "2026-12-26" });
    for (const p of [pack(), empty]) expect((await renderReportPackPdf({ pack: p, ...made })).subarray(0, 5).toString()).toBe("%PDF-");
    const text = pdfText(await renderReportPackPdf({ pack: pack(), ...made }));
    for (const t of ["Preparedby", "SisterNoor", "Hoursareclaimed;IOUgivesfinalapproval", "Page2of5"]) expect(text).toContain(t);
  }, 30_000);
  it("puts real numbers in the spreadsheet", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await buildReportPackWorkbook({ pack: pack(), ...made })) as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Summary", "Committees", "Months", "Kinds of service", "Awareness Month", "How it was counted"]);
    const last = wb.getWorksheet("Committees")!.lastRow!;
    expect([last.getCell(1).value, last.getCell(7).value, last.getCell(13).value]).toEqual(["All committees", 110, 0.6]);
  });
});
