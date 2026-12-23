import { describe, expect, it } from "vitest";
import { daysUntil, dueLabel, dueReminder, localDate } from "./due";

describe("dueReminder", () => {
  const today = "2026-12-23";
  it("ignores tasks without a date", () => expect(dueReminder(null, today, null)).toBeNull());
  it("reminds two days before and on the day", () => {
    expect(dueReminder("2026-12-25", today, null)).toBe("soon");
    expect(dueReminder("2026-12-24", today, null)).toBeNull();
    expect(dueReminder("2026-12-23", today, "2026-12-21")).toBe("today");
    expect(dueReminder("2026-12-30", today, null)).toBeNull();
  });
  it("never reminds twice on one day", () => expect(dueReminder("2026-12-23", today, today)).toBeNull());
  it("reminds the first day overdue, then weekly", () => {
    expect(dueReminder("2026-12-22", today, "2026-12-22")).toBe("overdue");
    expect(dueReminder("2026-12-20", today, "2026-12-22")).toBeNull();
    expect(dueReminder("2026-12-10", today, "2026-12-16")).toBe("overdue");
    expect(dueReminder("2026-12-10", today, "2026-12-17")).toBeNull();
  });
  it("catches up on an overdue task never reminded", () => expect(dueReminder("2026-12-01", today, null)).toBe("overdue"));
});

describe("labels and dates", () => {
  it("counts calendar days", () => {
    expect(daysUntil("2027-01-01", "2026-12-31")).toBe(1);
    expect(dueLabel("2026-12-23", "2026-12-23")).toBe("due today");
    expect(dueLabel("2026-12-24", "2026-12-23")).toBe("due tomorrow");
    expect(dueLabel("2026-12-20", "2026-12-23")).toBe("3 days overdue");
  });
  it("uses the committee's day, not UTC", () => {
    expect(localDate(new Date("2026-12-23T23:30:00Z"), "Africa/Accra")).toBe("2026-12-23");
    expect(localDate(new Date("2026-12-23T23:30:00Z"), "Asia/Karachi")).toBe("2026-12-24");
  });
});
