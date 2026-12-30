import { APPS } from "@/lib/apps";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEMO_ROLES, USE_CASES } from "@/content/demo/use-cases";
import { currentStep, type AnyExercise } from "./engine";

const MODULES = {
  member: () => import("./member"),
  chair: () => import("./chair"),
  treasurer: () => import("./treasurer"),
  officer: () => import("./officer"),
  judge: () => import("./judge"),
  anyone: () => import("./anyone"),
};

describe("demo exercises", () => {
  it("has one for every use case, under the right role, and no extras", async () => {
    for (const role of DEMO_ROLES) {
      const { EXERCISES } = (await MODULES[role.key]()) as { EXERCISES: Record<string, AnyExercise> };
      expect(Object.keys(EXERCISES).sort(), role.key).toEqual(USE_CASES.filter((u) => u.role === role.key).map((u) => u.slug).sort());
    }
    expect(new Set(USE_CASES.map((u) => u.slug)).size).toBe(USE_CASES.length);
  }, 30_000);

  it("can finish every exercise one step at a time, and starts with nothing done", async () => {
    for (const role of DEMO_ROLES) {
      const { EXERCISES } = (await MODULES[role.key]()) as { EXERCISES: Record<string, AnyExercise> };
      for (const [slug, e] of Object.entries(EXERCISES)) {
        for (const story of [{}, { log: { title: "Beach clean", kind: "Outreach", hours: 2 } }]) {
          let s = e.initial(story);
          expect(currentStep(e, s), `${slug} starts at the beginning`).toBe(0);
          expect(e.steps.length, slug).toBeGreaterThan(1);
          for (let i = 0; i < e.steps.length; i++) {
            s = e.steps[currentStep(e, s)]!.auto(s);
            expect(currentStep(e, s), `${slug}, step ${i + 1}`).toBeGreaterThan(i);
            if (currentStep(e, s) === e.steps.length) break;
          }
          expect(currentStep(e, s), `${slug} finishes`).toBe(e.steps.length);
        }
      }
    }
  });

  it("carries the log from the member's exercise to the chair's", async () => {
    const { EXERCISES: member } = await import("./member");
    const { EXERCISES: chair } = await import("./chair");
    const left = member["log-your-hours"].remember!({ title: "Beach clean", hours: 2 });
    expect(chair["send-logs-to-iou"].initial(left).log.title).toBe("Beach clean");
  });

  it("ends with what the visitor chose", async () => {
    const { EXERCISES: member } = await import("./member");
    const { EXERCISES: chair } = await import("./chair");
    expect(member["reply-to-an-event"].ending!({ answer: "no" }).title).toMatch(/can't come/);
    expect(member["answer-a-message"].ending!({ reply: "No" }).told).toMatch(/can't come/);
    expect(member["answer-a-message"].ending!({ reply: "Yes" }).told).toMatch(/are coming/);
    expect(chair["publish-an-event"].ending!({ who: "members" }).text).toMatch(/Only your committee/);
  });

  it("points at something on the screen for every step", () => {
    const dir = path.resolve(__dirname);
    for (const f of readdirSync(dir).filter((x) => /^(member|chair|treasurer|officer|judge|anyone)\.tsx$/.test(x))) {
      const src = readFileSync(path.join(dir, f), "utf8");
      const spots = new Set([...src.matchAll(/<Spot name="([a-z]+)"/g)].map((m) => m[1]));
      for (const m of src.matchAll(/\{ key: "([a-z]+)", say:/g)) expect(spots, `${f}: ${m[1]}`).toContain(m[1]);
    }
  });
});

/** Everything the demo page loads, followed import by import. */
function reach(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  const src = readFileSync(file, "utf8");
  for (const m of src.matchAll(/(?:from|import\()\s*"([^"]+)"/g)) {
    const spec = m[1]!;
    if (/^import type/.test(src.slice(src.lastIndexOf("\n", m.index) + 1))) continue;
    if (!spec.startsWith("@/") && !spec.startsWith(".")) {
      seen.add(spec);
      continue;
    }
    const base = spec.startsWith("@/") ? path.resolve("src", spec.slice(2)) : path.resolve(path.dirname(file), spec);
    const hit = [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")].find((p) => existsSync(p) && /\.tsx?$/.test(p));
    if (hit) reach(hit, seen);
  }
  return seen;
}

describe("the demo is only practice", () => {
  it("never reaches the server, the database or anything that saves", () => {
    const all = [...reach(path.resolve("src/components/demo/player.tsx"))];
    expect(all.some((f) => f.endsWith("demo/anyone.tsx"))).toBe(true);
    for (const f of all) {
      expect(f).not.toMatch(/src\/actions\/|src\/lib\/supabase\/|supabase|server-only|next\/headers/);
      // The map fetches its own drawing from this site and the tile server. It sends nothing.
      // The visit counter sends only to the back office of aadambuilds.dev, never to SCOS: see below.
      if (f.startsWith("/") && !f.endsWith("map/base-map.ts") && !f.endsWith("src/lib/visit.ts")) expect(readFileSync(f, "utf8"), f).not.toMatch(/^["']use server["']|\bfetch\(/m);
    }
  });

  it("is counted as a visit without a sign-in, and only by which exercise it was", () => {
    const visit = readFileSync(path.resolve("src/lib/visit.ts"), "utf8");
    expect(visit.match(/\bfetch\(/g)).toHaveLength(1);
    expect(visit).toMatch(/fetch\(url, \{[^}]*credentials: "omit"/);
    const player = readFileSync(path.resolve(__dirname, "player.tsx"), "utf8");
    for (const m of player.matchAll(/\btrack\(([^)]*)\)/g)) expect(m[1]).toMatch(/^"scos\.exercise\.(started|finished)", [\w.]+\.slug$/);
  });
});

it("each exercise says where to find the real thing, in the menu's own words", () => {
  const elsewhere = ["check-in", "write-the-minutes", "score-a-report", "check-a-certificate", "find-a-committee"];
  for (const u of USE_CASES.filter((x) => !elsewhere.includes(x.slug))) {
    const [app, page] = u.where.split(", then ");
    const found = APPS.find((a) => a.label === app)?.destinations.some((d) => d.label === (page ?? app));
    expect(found, `${u.slug}: ${u.where}`).toBe(true);
  }
});
