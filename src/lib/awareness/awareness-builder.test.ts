import { describe, expect, it } from "vitest";
import { composeReport, type EntryInput, type ReportInput } from "./compose";
import { reportChecklist } from "./checklist";
import { canWriteSection, lockActive, LOCK_TTL_MS } from "./locks";
import { DEFAULT_TEMPLATE, cycleTemplate } from "./template";
import { docFromText } from "./richtext";
import { daysUntil, reminderDue } from "./deadline";

const amina = { id: "a0000000-0000-0000-0000-000000000001", name: "Amina" };
const yusuf = { id: "b0000000-0000-0000-0000-000000000002", name: "Yusuf" };
const zara = { id: "c0000000-0000-0000-0000-000000000003", name: "Zara" };

function entry(over: Partial<EntryInput>): EntryInput {
  return {
    id: crypto.randomUUID(),
    kind: "team_activity",
    title: "School talk",
    happenedOn: "2026-11-02",
    description: "",
    place: "School",
    platform: null,
    reachEstimate: 40,
    status: "ready",
    excludeReason: null,
    sort: 0,
    author: amina,
    tags: [],
    images: [],
    ...over,
  };
}

function input(entries: EntryInput[], texts: Record<string, string> = {}): ReportInput {
  return {
    committeeName: "Accra SC",
    cycleTitle: "Awareness Month 2026 (Semester 1)",
    theme: null,
    consentRequired: true,
    funds: { collected: 200, spent: 150, currency: "GHS" },
    entries,
    sections: DEFAULT_TEMPLATE.map((s, i) => ({ ...s, position: i, body: texts[s.key] ? docFromText(texts[s.key]) : {} })),
  };
}

describe("composeReport", () => {
  it("numbers sections in template order and lists entries in the contents", () => {
    const m = composeReport(input([entry({ title: "Masjid talk", place: "Masjid" }), entry({ title: "School talk" })]));
    expect(m.toc.map((t) => t.number)).toEqual(DEFAULT_TEMPLATE.map((_, i) => i + 1));
    const team = m.toc.find((t) => t.title === "Team activities")!;
    expect(team.children.map((c) => c.title).sort()).toEqual(["Masjid talk", "School talk"]);
  });

  it("leaves drafts and excluded entries out, and counts them", () => {
    const m = composeReport(input([entry({}), entry({ status: "draft" }), entry({ status: "excluded", excludeReason: "Duplicate" })]));
    expect(m.figures.teamActivities).toBe(1);
    expect(m.counts).toMatchObject({ drafts: 1, excluded: 1 });
  });

  it("computes figures from included evidence", () => {
    const m = composeReport(
      input([
        entry({ reachEstimate: 40, tags: [{ ...yusuf, confirmed: true }] }),
        entry({ kind: "individual_outreach", author: yusuf, reachEstimate: 10, place: "Masjid" }),
        entry({ kind: "promo_post", author: zara, reachEstimate: 300, place: null, platform: "Instagram" }),
      ]),
    );
    expect(m.figures).toMatchObject({ teamActivities: 1, individualOutreach: 1, promoPosts: 1, estimatedReach: 350, membersInvolved: 3 });
    expect(m.figures.places).toEqual([
      { label: "Masjid", count: 1 },
      { label: "School", count: 1 },
    ]);
  });

  it("credits authors and confirmed tags but not declined ones", () => {
    const m = composeReport(input([entry({ tags: [{ ...yusuf, confirmed: true }, { ...zara, confirmed: false }] })]));
    expect(m.credits.map((c) => c.name)).toEqual(["Amina", "Yusuf"]);
  });

  it("groups individual outreach by member", () => {
    const m = composeReport(
      input([
        entry({ kind: "individual_outreach", author: yusuf, title: "Y1" }),
        entry({ kind: "individual_outreach", author: amina, title: "A1" }),
        entry({ kind: "individual_outreach", author: yusuf, title: "Y2" }),
      ]),
    );
    const s = m.sections.find((x) => x.source === "individual")!;
    expect(s.groups.map((g) => [g.member.name, g.entries.length])).toEqual([
      ["Amina", 1],
      ["Yusuf", 2],
    ]);
  });

  it("withholds photos of people without consent", () => {
    const img = { id: "i1", caption: "Talk", mime: "image/jpeg", width: 10, height: 10, showsPeople: true, consentConfirmed: false };
    const m = composeReport(input([entry({ images: [img, { ...img, id: "i2", consentConfirmed: true }] })]));
    const e = m.sections.find((s) => s.source === "team")!.entries[0];
    expect(e.images.map((i) => i.id)).toEqual(["i2"]);
    expect(m.counts.withheldImages).toBe(1);
  });
});

describe("reportChecklist", () => {
  it("blocks until required sections, captions and comments are done", () => {
    const img = { id: "i1", caption: "", mime: "image/jpeg", width: 1, height: 1, showsPeople: false, consentConfirmed: false };
    const notReady = reportChecklist(composeReport(input([entry({ images: [img] })])), 2);
    expect(notReady.ready).toBe(false);
    expect(notReady.items.filter((i) => !i.ok).map((i) => i.key)).toEqual(
      expect.arrayContaining(["section:summary", "section:lessons", "captions", "comments"]),
    );

    const ready = reportChecklist(
      composeReport(input([entry({ images: [{ ...img, caption: "Opening talk" }] })], { summary: "We reached 40 pupils.", lessons: "Start earlier." })),
      0,
    );
    expect(ready.ready).toBe(true);
  });

  it("needs a team activity", () => {
    const r = reportChecklist(composeReport(input([], { summary: "x", lessons: "y" })), 0);
    expect(r.items.find((i) => i.key === "section:team")?.ok).toBe(false);
    expect(r.ready).toBe(false);
  });
});

describe("section locks", () => {
  const now = Date.parse("2026-12-22T10:00:00Z");
  const held = { locked_by: "u1", locked_at: new Date(now - 30_000).toISOString() };
  it("lets only the holder write while the lock is fresh", () => {
    expect(canWriteSection(held, "u1", { now })).toBe(true);
    expect(canWriteSection(held, "u2", { now })).toBe(false);
    expect(canWriteSection(held, "u2", { now, takeOver: true })).toBe(true);
  });
  it("expires after two idle minutes", () => {
    expect(lockActive(new Date(now - LOCK_TTL_MS - 1).toISOString(), now)).toBe(false);
    expect(canWriteSection({ locked_by: "u1", locked_at: new Date(now - LOCK_TTL_MS - 1).toISOString() }, "u2", { now })).toBe(true);
  });
});

describe("cycleTemplate", () => {
  it("falls back to the default and drops malformed sections", () => {
    expect(cycleTemplate(null)).toBe(DEFAULT_TEMPLATE);
    const t = cycleTemplate([{ key: "summary", title: "Summary", source: "narrative", required: true }, { key: "BAD KEY", title: "x" }, { key: "summary", title: "dup" }]);
    expect(t.map((s) => s.key)).toEqual(["summary"]);
  });
});

describe("reminders", () => {
  it("fires 14, 7, 2 and 0 days before, and once when overdue", () => {
    const deadline = "2026-12-31T23:59:00Z";
    expect(daysUntil(deadline, new Date("2026-12-17T08:00:00Z"))).toBe(14);
    expect(reminderDue(deadline, new Date("2026-12-17T08:00:00Z"))).toBe(14);
    expect(reminderDue(deadline, new Date("2026-12-18T08:00:00Z"))).toBeNull();
    expect(reminderDue(deadline, new Date("2026-12-31T08:00:00Z"))).toBe(0);
    expect(reminderDue(deadline, new Date("2027-01-01T08:00:00Z"))).toBe(-1);
    expect(reminderDue(deadline, new Date("2027-01-02T08:00:00Z"))).toBeNull();
  });
});

import { diffVersions } from "./versions";

describe("diffVersions", () => {
  it("reports changed sections and added, removed and updated evidence", () => {
    const v1 = {
      sections: [{ key: "summary", title: "Executive summary", body: docFromText("Old") }, { key: "lessons", title: "Lessons", body: docFromText("Same") }],
      entries: [
        { id: "1", title: "School talk", status: "included", kind: "team_activity", updated_at: "a" },
        { id: "2", title: "Flyer", status: "ready", kind: "promo_post", updated_at: "a" },
      ],
    };
    const v2 = {
      sections: [{ key: "summary", title: "Executive summary", body: docFromText("New") }, { key: "lessons", title: "Lessons", body: docFromText("Same") }],
      entries: [
        { id: "1", title: "School talk", status: "included", kind: "team_activity", updated_at: "b" },
        { id: "2", title: "Flyer", status: "excluded", kind: "promo_post", updated_at: "b" },
        { id: "3", title: "Masjid visit", status: "ready", kind: "team_activity", updated_at: "b" },
      ],
    };
    expect(diffVersions(v1, v2)).toEqual({
      changedSections: ["Executive summary"],
      addedEntries: ["Masjid visit"],
      removedEntries: ["Flyer"],
      updatedEntries: ["School talk"],
    });
    expect(diffVersions(null, v2)).toBeNull();
  });
});
