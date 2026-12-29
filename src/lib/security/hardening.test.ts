import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { limitFor } from "./limits";
import { buildCalendar } from "@/lib/ics";
import { safePath } from "@/lib/return-to";

describe("things found in test round 1", () => {
  it("loads the spreadsheet library where require() of ESM is refused, as on Vercel", () => {
    expect(execFileSync(process.execPath, ["--no-experimental-require-module", "-e", "require('exceljs');process.stdout.write('ok')"]).toString()).toBe("ok");
  }, 60_000);

  it("never returns someone to another site after sign-in", () => {
    for (const bad of ["/.//evil.example", "/..//evil.example", "//evil.example", "/\\evil.example", "/x/..//evil.example"]) expect(safePath(bad), bad).toBeNull();
    expect(safePath("/meetings?tab=past")).toBe("/meetings?tab=past");
  });

  it("keeps a typed line break from adding lines to a calendar", () => {
    const ics = buildCalendar([{ id: "1", title: "A\rATTACH:x", summary: "", starts_at: "2026-12-29T10:00:00Z", ends_at: null, location: null, join_url: "https://a.example/\r\nATTACH:y" }], "SC");
    expect(ics).not.toMatch(/[\r\n]ATTACH/);
  });

  it("limits exports, codes and private links, not ordinary pages", () => {
    expect(["/api/exports/audit", "/api/reports/x", "/verify/ABC", "/judge/k", "/api/judge/k/photos/1", "/api/calendar/t"].map((p) => limitFor(p)?.name)).toEqual(["export", "export", "verify", "judge", "judge", "calendar"]);
    for (const p of ["/", "/verify", "/meetings", "/api/push"]) expect(limitFor(p)).toBeNull();
  });

  it("gives every workflow only the access it needs, from fixed versions", () => {
    for (const f of readdirSync(".github/workflows")) {
      const text = readFileSync(`.github/workflows/${f}`, "utf8");
      expect(text, f).toMatch(/^permissions:/m);
      for (const [, ref] of text.matchAll(/uses: \S+@(\S+)/g)) expect(ref, f).toMatch(/^[0-9a-f]{40}$/);
    }
  });
});

describe("minutes with a summary and no item-by-item notes", () => {
  it("opens instead of crashing", async () => {
    const { extractPlanningActionCandidates } = await import("@/lib/planning-sync");
    expect(extractPlanningActionCandidates({} as never, "Monthly meeting")).toEqual([]);
  });
});

describe("links that would do work before anyone presses them", () => {
  it("sends downloads through ButtonLink or a plain link, never Next's own", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx"));
    const bad = files.filter((f) => /<Link\b[^>]*href=\{?["'`]\/api\//.test(readFileSync(`src/${f}`, "utf8")));
    expect(bad).toEqual([]);
  });
});
