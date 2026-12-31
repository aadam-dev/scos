import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ after: (fn: () => void) => fn }));
vi.mock("@/lib/email", () => ({ sendEmailEvent: vi.fn() }));

import { buildNotification } from "./notify";
import { MANDATORY_CATEGORIES } from "./notification-categories";

describe("notification catalogue", () => {
  it("sends a log stage change to the member, as part of their record", () => {
    const n = buildNotification({ kind: "log.stage", committeeId: "c", memberId: "m", title: "Jummah booth", activityId: "a", stage: "submitted_to_iou" });
    expect(n.audience).toBe("member");
    expect(n.memberId).toBe("m");
    expect(n.category).toBe("record");
    expect(MANDATORY_CATEGORIES).toContain(n.category);
  });

  it("never speaks of in-platform hour approval", () => {
    const n = buildNotification({ kind: "log.recorded", committeeId: "c", memberName: "Ama", title: "Flyers", activityId: "a", hasEvidence: false });
    expect(`${n.title} ${n.body}`).not.toMatch(/approv/i);
    expect(n.audience).toBe("admins");
  });

  it("sends a form to the officers, and the answer to the student alone", () => {
    expect(buildNotification({ kind: "form.sent", formId: "f", name: "Ama", hours: "12.5" })).toMatchObject({ audience: "officers", href: "/officer/forms/f" });
    expect(buildNotification({ kind: "form.returned", committeeId: "c", memberId: "m", formId: "f", note: "Add the city" })).toMatchObject({ audience: "member", memberId: "m", body: "Add the city" });
    expect(buildNotification({ kind: "form.to_confirm", committeeId: "c", name: "Ama" }).audience).toBe("admins");
  });

  it("routes global events to everyone, committee ones to the committee", () => {
    expect(buildNotification({ kind: "event.cancelled", committeeId: null, eventId: "e", title: "Fair" }).audience).toBe("everyone");
  });

  it("raises priority for returned Awareness reports and late deadlines", () => {
    expect(buildNotification({ kind: "awareness.reviewed", committeeId: "c", reportId: "r", outcome: "returned", note: "Add reach" }).priority).toBe("high");
    expect(buildNotification({ kind: "awareness.due", committeeId: "c", title: "Awareness Month", daysLeft: -1 }).title).toMatch(/late/);
  });

  it("tells someone what they were just given, once however many", () => {
    const one = buildNotification({ kind: "task.assigned", committeeId: "c", memberId: "m", titles: ["Book the hall"], due: "4 Jan" });
    expect([one.audience, one.title, one.body, one.href]).toEqual(["member", "Yours to do: Book the hall", "Due 4 Jan. Mark it done when it is.", "/planning"]);
    const four = buildNotification({ kind: "task.assigned", committeeId: "c", memberId: "m", titles: ["A", "B", "C", "D"], due: null });
    expect([four.title, four.body]).toEqual(["4 things are yours to do", "A; B; C; and 1 more."]);
  });
});
