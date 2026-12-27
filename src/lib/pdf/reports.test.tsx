import { describe, expect, it } from "vitest";
import { buildCommunityServiceReport, type ServiceReportInput } from "@/lib/pdf/community-service-report";
import { buildMeetingMinutesPdf, type MeetingMinutesPdfInput } from "@/lib/pdf/meeting-minutes-report";
import { pdfText } from "@/lib/pdf/pdf-text";
import { fileSlug } from "@/lib/utils";

const activity = { date: "2026-11-02", title: "Tree planting", category: "Environment", location: "Accra", virtual: false, stage: "logged", minutes: 120 };
const report: ServiceReportInput = {
  memberName: "Āminah Ọlúwaṣeun", position: "Member", joined: "2026-09-04", committeeName: "Accra Student Committee", periodStart: "2026-09-01", periodEnd: "2027-01-31",
  attendanceRate: 83.3, chairName: "Kwame Boateng", secretaryName: "Zaynab Ḥusayn", activities: [activity, { ...activity, title: "Online tutoring", virtual: true, stage: "iou_reviewed", minutes: 90 }],
};
const minutes: MeetingMinutesPdfInput = {
  committeeName: "Accra Student Committee", meetingTitle: "Eid planning", scheduledAt: "Fri, 4 Dec, 18:00", location: "Room 2", publishedAt: "5 December 2026", secretaryName: "Zaynab Ḥusayn", attendees: ["Āminah Ọlúwaṣeun", "Kwame Boateng"], summary: "",
  structured: { agenda_items: [{ order: 1, topic: "Budget", discussion: "Opened with السلام عليكم ورحمة الله and went through the costs.", decisions: "Spend up to GHS 400." }] },
};

describe("committee documents", () => {
  it("print every letter of a name, and never claim the hours are approved", async () => {
    const text = pdfText(await buildCommunityServiceReport(report));
    for (const t of ["ĀminahỌlúwaṣeun", "ZaynabḤusayn", "Totalclaimed3.5", "ReviewedbyIOU", "Accra(online)", "Page1of1"]) expect(text).toContain(t);
    expect(text).not.toMatch(/approved|InternationalOpenUniversity/i);
    expect(text).toContain("SCOSisnotpartofIOU");
  }, 30_000);
  it("run over several pages with a footer on each", async () => {
    const text = pdfText(await buildCommunityServiceReport({ ...report, activities: Array.from({ length: 60 }, () => activity) }));
    expect(text).toMatch(/Page2of[2-6]/);
    expect(text).toContain("Totalclaimed120");
  }, 30_000);
  it("write minutes that hold Arabic without losing the words around it", async () => {
    const text = pdfText(await buildMeetingMinutesPdf(minutes));
    for (const t of ["Openedwith", "andwentthroughthecosts.", "SpenduptoGHS400.", "ĀminahỌlúwaṣeun,KwameBoateng"]) expect(text).toContain(t);
  }, 30_000);
  it("get file names any computer accepts", () => {
    expect(fileSlug("scos-minutes", "Eid planning! Āminah")).toBe("scos-minutes-eid-planning-aminah");
    expect(fileSlug("scos-minutes", "آمنة")).toBe("scos-minutes");
  });
});
