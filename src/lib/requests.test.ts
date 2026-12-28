import { describe, expect, it } from "vitest";
import { byNeed, isOverdue } from "@/lib/requests";

const now = new Date("2026-12-28T12:00:00Z");
const issue = (id: string, created_at: string, urgent = false, first_reply_at: string | null = null) => ({ id, created_at, urgent, first_reply_at });

describe("students' issues", () => {
  it("are overdue after three days, or at once when urgent, until someone replies", () => {
    expect(isOverdue(issue("a", "2026-12-26T12:00:00Z"), now)).toBe(false);
    expect(isOverdue(issue("a", "2026-12-25T12:00:00Z"), now)).toBe(true);
    expect(isOverdue(issue("a", "2026-12-28T11:00:00Z", true), now)).toBe(true);
    expect(isOverdue(issue("a", "2026-12-01T12:00:00Z", true, "2026-12-02T12:00:00Z"), now)).toBe(false);
  });
  it("come urgent and unanswered first, then the longest wait", () => {
    const list = [issue("answered", "2026-12-01", true, "2026-12-02"), issue("new", "2026-12-27"), issue("old", "2026-12-20"), issue("urgent", "2026-12-28", true)];
    expect(byNeed(list).map((r) => r.id)).toEqual(["urgent", "old", "new", "answered"]);
  });
});
