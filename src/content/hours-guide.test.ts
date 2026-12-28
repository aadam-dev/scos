import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { kindOf, longestLog, passedSendPoint, programmeHours, SERVICE_KINDS } from "./hours-guide";

describe("hours guide", () => {
  it("matches the orientation document", () => {
    expect(Object.fromEntries(SERVICE_KINDS.filter((k) => k.hours).map((k) => [k.name, k.hours]))).toEqual({
      "Jummah booth": 10, "Booth at a fair or conference": 10, "Flyer drop": 3, "Approved online event": 10, "IOU info session": 15,
      "Programme with a speaker": 15, "Presentation about IOU": 15, "Jummah announcement": 15, "IOU Insights article": 10, "Research paper or book": 36,
    });
    expect(["Degree", "Masters", "Higher Diploma", "Associate", "IAP"].map(programmeHours)).toEqual([216, 144, 108, 72, 72]);
    expect(programmeHours("Something else")).toBeNull();
  });

  it("notices each time 36 more hours are reached", () => {
    expect(passedSendPoint(35 * 60, 36 * 60 - 1)).toBe(false);
    expect(passedSendPoint(35 * 60, 36 * 60)).toBe(true);
    expect(passedSendPoint(36 * 60, 40 * 60)).toBe(false);
    expect(passedSendPoint(71 * 60, 72 * 60)).toBe(true);
  });

  it("lets every kind be logged at its guide hours", () => {
    for (const k of SERVICE_KINDS) expect(longestLog(k.name), k.name).toBeGreaterThanOrEqual(k.hours ?? 0);
  });

  // The rewards count logs by these names inside the database.
  it("uses the names the database rules use", () => {
    const dir = "supabase/migrations";
    const file = readdirSync(dir).find((f) => f.endsWith("_orientation_gaps.sql"))!;
    expect(existsSync(`${dir}/${file}`)).toBe(true);
    const sql = readFileSync(`${dir}/${file}`, "utf8");
    const named = [...sql.matchAll(/category (?:=|in) \(?((?:'[^']+'(?:, )?)+)/g)].flatMap((m) => [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!));
    expect(named.length).toBeGreaterThan(6);
    for (const n of named) expect(kindOf(n), n).toBeTruthy();
  });
});
