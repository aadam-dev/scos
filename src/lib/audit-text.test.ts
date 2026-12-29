import { describe, expect, it } from "vitest";
import { AREAS, areaOf, peopleIn, sentence, toLines, withoutRecord, type AuditRow, type People } from "./audit-text";
import { filterQuery, readFilters } from "./audit-log";

const people: People = new Map([
  ["amina", { name: "Amina Mensah", officer: false }],
  ["kwame", { name: "Kwame Boateng", officer: false }],
  ["noor", { name: "Sister Noor", officer: true }],
]);
let n = 0;
const row = (r: Partial<AuditRow>): AuditRow => ({
  id: `r${n++}`, created_at: "2026-12-05T14:02:00Z", actor_id: "kwame", committee_id: "accra", action: "update", entity_type: "activities", entity_id: "log1", parent_type: null, parent_id: null, subject_id: "amina", meta: { title: "Beach clean-up" }, ...r,
});
const one = (r: Partial<AuditRow>) => toLines([row(r)], people)[0]!;

describe("audit wording", () => {
  it("names who did it, what they did and what to", () => {
    expect(sentence(one({ actor_id: "amina", action: "create" }))).toBe("Amina Mensah logged Beach clean-up");
    expect(sentence(one({ entity_type: "meetings", action: "status:cancelled", meta: { title: "General meeting", changes: { status: { from: "scheduled", to: "cancelled" }, cancelled_reason: { from: null, to: "Hall closed" } } } }))).toBe("Kwame Boateng cancelled General meeting");
    expect(sentence(one({ actor_id: "noor", entity_type: "awareness_reports", action: "status:accepted", meta: { title: "Awareness Month 2026" } }))).toBe("Sister Noor accepted the report for Awareness Month 2026");
  });

  it("keeps two different acts apart, however close together", () => {
    const step = (action: string) => row({ actor_id: "noor", action, entity_type: "awareness_judging", entity_id: "j1", meta: { title: "Awareness Month", reason: "Missed the photos" } });
    expect(toLines([step("judging.published"), step("judging.score_changed")], people)).toHaveLength(2);
    expect(toLines([step("judging.published"), row({ actor_id: "noor", action: "status:published", entity_type: "awareness_judging", entity_id: "j1" })], people)).toHaveLength(1);
  });

  it("shows before and after in the units people use", () => {
    expect(one({ meta: { title: "x", changes: { duration_minutes: { from: 120, to: 90 } } } }).details).toEqual(["Time spent: 2 h → 1.5 h"]);
    expect(one({ entity_type: "finance_entries", meta: { title: "Posters", changes: { amount: { from: 500, to: 460 } } } }).details).toEqual(["Amount: 500.00 → 460.00"]);
  });

  // IOU decides on hours (docs/iou-sc-logbook-scope.md), so SCOS must never say it approved them.
  it("never says a log was approved", () => {
    for (const to of ["draft", "logged", "exported", "submitted_to_iou", "iou_reviewed"]) {
      const l = one({ meta: { title: "x", changes: { lifecycle_status: { from: "logged", to }, approved_minutes: { from: 0, to: 60 } } } });
      expect(`${sentence(l)} ${l.details.join(" ")}`).not.toMatch(/approv/i);
    }
  });

  it("does not show the contents of a field it does not know", () => {
    const l = one({ entity_type: "committee_invites", meta: { title: "a@b.c", changes: { secret_token: { from: "abc123", to: "def456" } } } });
    expect(l.details).toEqual(["Other details changed"]);
    expect(JSON.stringify(l)).not.toMatch(/abc123|def456/);
  });

  it("tells one action once, with the rest underneath", () => {
    const at = "2026-12-05T14:02:00.500Z";
    const lines = toLines(
      [
        ...[1, 2, 3].map((i) => row({ created_at: at, entity_type: "meeting_participants", entity_id: `p${i}`, parent_type: "meeting", parent_id: "meet1", action: "create" })),
        row({ created_at: at, entity_type: "meetings", entity_id: "meet1", action: "create", meta: { title: "General meeting" } }),
      ],
      people,
    );
    expect(lines).toHaveLength(1);
    expect(sentence(lines[0]!)).toBe("Kwame Boateng scheduled a meeting: General meeting");
    expect(lines[0]!.details).toEqual(["Invited 3 people"]);
  });

  it("keeps two people's work apart when it lands at the same moment", () => {
    const invite = (actor: string, meeting: string, i: number) => row({ actor_id: actor, entity_type: "meeting_participants", entity_id: `${meeting}${i}`, parent_type: "meeting", parent_id: meeting, action: "create" });
    const lines = toLines([invite("kwame", "m1", 1), invite("noor", "m2", 1), invite("kwame", "m1", 2), invite("noor", "m2", 2)], people);
    expect(lines.map((l) => l.actor)).toEqual(["Kwame Boateng", "Sister Noor"]);
    expect(lines[0]).toMatchObject({ did: "invited 2 people to", details: [] });
  });

  it("says how much went into the ledger", () => {
    expect(one({ entity_type: "finance_entries", action: "create", meta: { title: "Hall deposit", amount: 600, currency: "USD", entry_type: "out" } }).details).toEqual(["Money out: 600.00 USD"]);
  });

  it("keeps the reason when the database notes the same suspension", () => {
    const lines = toLines(
      [
        row({ entity_type: "profile", entity_id: "amina", action: "member.suspended", meta: { reason: "Missed three meetings" } }),
        row({ entity_type: "profiles", entity_id: "amina", action: "update", meta: { title: "Amina Mensah", changes: { membership_status: { from: "active", to: "suspended" } } } }),
      ],
      people,
    );
    expect(lines).toHaveLength(1);
    expect(sentence(lines[0]!)).toBe("Kwame Boateng suspended Amina Mensah");
    expect(lines[0]!.details).toEqual(["Reason: Missed three meetings"]);
  });

  it("keeps separate what different people did, or what happened later", () => {
    expect(toLines([row({}), row({ actor_id: "amina" })], people)).toHaveLength(2);
    expect(toLines([row({ created_at: "2026-12-05T15:00:00Z" }), row({})], people)).toHaveLength(2);
  });

  it("says so when it cannot name someone, and when SCOS did it", () => {
    expect(one({ actor_id: "gone" }).actor).toBe("Someone no longer listed");
    expect(one({ actor_id: null }).actor).toBe("SCOS");
  });

  it("asks for the names of people inside a change", () => {
    expect(peopleIn([row({ meta: { changes: { owner_id: { from: null, to: "noor" } } } })]).sort()).toEqual(["amina", "kwame", "noor"]);
  });

  it("reads well without the record's name", () => {
    expect(withoutRecord("asked for sign-off on the minutes for")).toBe("asked for sign-off on the minutes");
    expect(withoutRecord("marked as sent to IOU:")).toBe("marked as sent to IOU");
    expect(withoutRecord("logged")).toBe("logged it");
  });

  it("puts every kind of record in exactly one area", () => {
    const types = Object.values(AREAS).flatMap((a) => [...a.types]);
    expect(new Set(types).size).toBe(types.length);
    expect(areaOf("finance_entries")).toBe("money");
  });
});

describe("certificates in the audit trail", () => {
  const row = { id: "1", created_at: "2026-12-27T10:00:00Z", actor_id: "k", committee_id: "c", entity_type: "certificates", entity_id: "x", parent_type: null, parent_id: null, subject_id: "a" };
  const people = new Map([["k", { name: "Kwame", officer: false }], ["a", { name: "Amina", officer: false }]]);
  it("says who withdrew whose, and why", () => {
    const [line] = toLines([{ ...row, action: "update", meta: { changes: { withdrawn_at: { from: null, to: "2026-12-27" }, withdrawn_by: { from: null, to: "k" }, withdrawn_reason: { from: null, to: "Wrong hours" } } } }], people);
    expect(line).toMatchObject({ actor: "Kwame", did: "withdrew the certificate of", record: "Amina", details: ["Reason: Wrong hours"], tone: "neg" });
  });
  it("reads naturally when a member gets their own", () => {
    expect(toLines([{ ...row, actor_id: "a", action: "create", meta: { title: null } }], people)[0]).toMatchObject({ actor: "Amina", did: "was issued a certificate", record: null });
  });
});

describe("audit filters", () => {
  it("drops anything that is not a real filter value", () => {
    expect(readFilters({ area: "toString", committee: "1 or 1=1", from: "2026-13-45", to: "yesterday", who: "  Ama  " })).toEqual({ area: null, committee: null, who: "Ama", from: null, to: null });
  });
  it("round-trips through the address", () => {
    const f = readFilters({ area: "money", from: "2026-12-01", to: "", who: "" });
    expect(filterQuery(f, { page: "2" })).toBe("?area=money&from=2026-12-01&page=2");
  });
});
