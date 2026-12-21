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

  it("routes global announcements and events to everyone, committee ones to the committee", () => {
    expect(buildNotification({ kind: "announcement.published", committeeId: null, title: "Eid", announcementId: "x" }).audience).toBe("everyone");
    expect(buildNotification({ kind: "announcement.published", committeeId: "c", title: "Eid", announcementId: "x" }).audience).toBe("committee");
    expect(buildNotification({ kind: "event.cancelled", committeeId: null, eventId: "e", title: "Fair" }).audience).toBe("everyone");
  });

  it("raises priority for returned Awareness reports and late deadlines", () => {
    expect(buildNotification({ kind: "awareness.reviewed", committeeId: "c", reportId: "r", outcome: "returned", note: "Add reach" }).priority).toBe("high");
    expect(buildNotification({ kind: "awareness.due", committeeId: "c", title: "Awareness Month", daysLeft: -1 }).title).toMatch(/late/);
  });
});
