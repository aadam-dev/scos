import { describe, expect, it } from "vitest";
import { criteriaSchema, DEFAULT_CRITERIA, farApart, mark, maxTotal, mentionIdeas, sheetTotal, type Standing } from "./judging";
import { hashLink, isLinkKey, newLinkKey } from "./judge-link";

const row = (id: string, place: number | null, averages: Record<string, number>): Standing => ({ report_id: id, committee_id: id, committee_name: id, judges: 3, total: 1, averages, spread: 0, place, level: place, level_size: 1, undecided: false });

describe("judging sums", () => {
  it("starts with five criteria worth 30, activities counting twice", () => {
    expect(criteriaSchema.safeParse(DEFAULT_CRITERIA).success).toBe(true);
    expect(DEFAULT_CRITERIA).toHaveLength(5);
    expect(maxTotal(DEFAULT_CRITERIA)).toBe(30);
    expect(sheetTotal(DEFAULT_CRITERIA, { activities: 4, reach: 3 })).toBe(11);
  });

  it("refuses criteria that repeat, are too few or leave a score undescribed", () => {
    const [a, b] = DEFAULT_CRITERIA;
    expect(criteriaSchema.safeParse([a, a]).success).toBe(false);
    expect(criteriaSchema.safeParse([a]).success).toBe(false);
    expect(criteriaSchema.safeParse([a, { ...b!, levels: ["", "1", "2", "3", "4", "5"] }]).success).toBe(false);
  });

  it("flags judges a quarter of the marks apart", () => {
    expect(farApart(7, DEFAULT_CRITERIA)).toBe(false);
    expect(farApart(7.5, DEFAULT_CRITERIA)).toBe(true);
    expect(farApart(null, DEFAULT_CRITERIA)).toBe(false);
  });

  it("shows at most one decimal", () => {
    expect(mark("24.3333")).toBe("24.3");
    expect(mark(24)).toBe("24");
  });

  it("suggests a mention only for a clear, good best outside the top", () => {
    const c = [{ key: "a", title: "Activities" }, { key: "b", title: "Teamwork" }, { key: "c", title: "Evidence" }];
    const ideas = mentionIdeas([row("top", 1, { a: 5, b: 5, c: 5 }), row("x", 2, { a: 4, b: 4.5, c: 3 }), row("y", 3, { a: 4, b: 4, c: 2 }), row("none", null, {})], 1, c);
    expect([...ideas]).toEqual([["x", ["Teamwork"]]]);
    expect(mentionIdeas([row("top", 1, { a: 5 })], 10, c).size).toBe(0);
  });
});

describe("a judge's link", () => {
  it("is long, random and kept only as a hash", () => {
    const key = newLinkKey();
    expect(isLinkKey(key)).toBe(true);
    expect(newLinkKey()).not.toBe(key);
    expect(hashLink(key)).toMatch(/^[0-9a-f]{64}$/);
    expect(isLinkKey("d3e00740-2cc2-4374-8fb5-849a16920e13")).toBe(false);
  });
});
