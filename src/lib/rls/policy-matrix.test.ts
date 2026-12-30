import { describe, expect, it } from "vitest";

/**
 * RLS policy matrix — pure expectations.
 *
 * Documents who may do what on the global-platform tables
 * (supabase/migrations/20261205190000_global_platform_foundation.sql).
 * It does NOT talk to Postgres: it encodes the intended allow/deny matrix so a
 * policy change forces a deliberate change here too. Live verification against
 * STAGING is a separate step (docs/testing/gauntlet.md, UC-X-*). Never run
 * destructive RLS probes on production.
 *
 * Actors map to docs/testing/use-cases.md:
 *   anon         signed-out visitor
 *   member       active member of committee A
 *   chair        committee_role 'chair' of committee A
 *   secretary    committee_role 'secretary' of committee A
 *   treasurer    member with position 'treasurer' in committee A
 *   officer      platform_role 'officer' (IOU SC Officer)
 *   chair_other  chair of a DIFFERENT committee B (cross-tenant probe)
 *
 * Rows in these rules belong to committee A unless stated otherwise.
 */

type Actor =
  | "anon"
  | "member"
  | "chair"
  | "secretary"
  | "treasurer"
  | "officer"
  | "chair_other";

type Op = "select" | "insert" | "update" | "delete";

type Rule = {
  table: string;
  op: Op;
  /** Optional row condition, e.g. "published", "accepted". */
  when?: string;
  allow: Actor[];
  note?: string;
};

const ALL: Actor[] = ["anon", "member", "chair", "secretary", "treasurer", "officer", "chair_other"];
const SIGNED_IN: Actor[] = ALL.filter((a) => a !== "anon");
/** Committee A's own admins (chair/secretary) plus officers. */
const MANAGERS: Actor[] = ["officer", "chair", "secretary"];
/** Everyone who belongs to committee A (or oversees it). */
const COMMITTEE_A_READERS: Actor[] = ["officer", "member", "chair", "secretary", "treasurer"];
/** Ledger writers: chair, secretary, treasurer (position). Officers read only. */
const LEDGER_WRITERS: Actor[] = ["chair", "secretary", "treasurer"];
const LEDGER_READERS: Actor[] = ["officer", "chair", "secretary", "treasurer"];

const RULES: Rule[] = [
  // certificates: read only, with no write rule for anyone. Issuing, checking and withdrawing go through database functions.
  { table: "certificates", op: "select", when: "own row", allow: SIGNED_IN },
  { table: "certificates", op: "select", when: "someone else's row", allow: MANAGERS },

  // Judging: only officers read it, nobody writes it directly. Scores stay hidden from officers too until judging closes,
  // and committees see their own results through awareness_results_for_me().
  { table: "awareness_judging", op: "select", allow: ["officer"] },
  { table: "awareness_judges", op: "select", when: "all but the link's hash", allow: ["officer"] },
  { table: "awareness_scores", op: "select", when: "once judging has closed", allow: ["officer"] },
  { table: "awareness_honours", op: "select", allow: ["officer"] },
  { table: "awareness_results", op: "select", allow: ["officer"] },

  // Prizes, requests, All Rep meetings and rewards: read only. Every change goes through a database function.
  { table: "prize_awards", op: "select", when: "own row", allow: SIGNED_IN },
  { table: "prize_awards", op: "select", when: "someone else's row", allow: MANAGERS },
  { table: "officer_requests", op: "select", when: "own row", allow: SIGNED_IN },
  { table: "officer_requests", op: "select", when: "someone else's row", allow: MANAGERS },
  // Funding: read only for everyone, and money stays with those who run it. A draft is the committee's own until it is sent.
  { table: "funding_requests", op: "select", when: "own row, a draft", allow: ["chair", "secretary", "treasurer"] },
  { table: "funding_requests", op: "select", when: "sent", allow: LEDGER_READERS },
  { table: "funding_lines", op: "select", when: "sent", allow: LEDGER_READERS },
  { table: "funding_pots", op: "select", allow: ["officer"] },
  { table: "committee_rates", op: "select", allow: LEDGER_READERS },
  { table: "officer_messages", op: "select", when: "on someone else's issue", allow: MANAGERS },
  { table: "officer_messages", op: "select", when: "on a sent budget", allow: LEDGER_READERS },
  { table: "rep_meetings", op: "select", allow: SIGNED_IN },
  { table: "rep_meeting_codes", op: "select", allow: ["officer"] },
  { table: "rep_attendance", op: "select", when: "own row", allow: SIGNED_IN },
  { table: "rep_attendance", op: "select", when: "someone else's row", allow: MANAGERS },
  { table: "reward_checks", op: "select", when: "own row", allow: SIGNED_IN },
  { table: "reward_checks", op: "select", when: "someone else's row", allow: MANAGERS },
  { table: "reward_claims", op: "select", when: "own row", allow: SIGNED_IN },
  { table: "reward_claims", op: "select", when: "someone else's row", allow: MANAGERS },
  // Chairs' names and addresses. Not even another chair.
  { table: "committee_contacts", op: "select", allow: ["officer"] },

  // When a committee meets: its chair and secretary set it, everyone in it and the officers can read it.
  { table: "committee_meeting_plans", op: "select", allow: COMMITTEE_A_READERS },
  { table: "committee_meeting_plans", op: "insert", when: "own row, their committee's", allow: ["chair", "secretary"] },
  { table: "committee_meeting_plans", op: "update", when: "own row, their committee's", allow: ["chair", "secretary"] },

  // committee_semesters: read only. Closing, setting and reopening go through database functions.
  { table: "committee_semesters", op: "select", allow: COMMITTEE_A_READERS },

  // calendar_feeds: each person's own link, and nobody else's, not even an officer's to see.
  { table: "calendar_feeds", op: "select", when: "own row", allow: SIGNED_IN },

  // Visits: the whole committee sees where it went. The people met are kept to whoever met them, whoever
  // follows up, and those who run outreach (chair, secretary, outreach lead). Not officers: they have no need of it.
  { table: "outreach_visits", op: "select", allow: ["member", "chair", "secretary", "treasurer"] },
  { table: "outreach_contacts", op: "select", when: "someone else's row", allow: ["chair", "secretary"] },
  { table: "outreach_contacts", op: "update", when: "someone else's row", allow: ["chair", "secretary"] },
  { table: "outreach_contacts", op: "delete", when: "someone else's row", allow: ["chair", "secretary"] },
  { table: "outreach_follow_ups", op: "select", when: "someone else's row", allow: ["chair", "secretary"] },

  // evidence: officers see it once the log has gone to IOU.
  { table: "activity_media", op: "select", when: "log sent to IOU", allow: MANAGERS },

  // events
  { table: "events", op: "select", when: "published", allow: ALL },
  { table: "events", op: "select", when: "draft", allow: MANAGERS, note: "managers see drafts" },
  { table: "events", op: "insert", allow: MANAGERS },
  { table: "events", op: "update", allow: MANAGERS },
  { table: "events", op: "delete", allow: MANAGERS },

  // event_rsvps
  { table: "event_rsvps", op: "insert", when: "own row, published event", allow: SIGNED_IN },
  { table: "event_rsvps", op: "update", when: "own row", allow: SIGNED_IN },
  { table: "event_rsvps", op: "delete", when: "own row", allow: SIGNED_IN },
  { table: "event_rsvps", op: "select", when: "someone else's row", allow: MANAGERS },

  // awareness_cycles
  { table: "awareness_cycles", op: "select", allow: SIGNED_IN },
  { table: "awareness_cycles", op: "insert", allow: ["officer"] },
  { table: "awareness_cycles", op: "update", allow: ["officer"] },
  { table: "awareness_cycles", op: "delete", allow: ["officer"] },

  // awareness_reports
  { table: "awareness_reports", op: "select", when: "draft/submitted/returned", allow: MANAGERS },
  { table: "awareness_reports", op: "select", when: "accepted", allow: COMMITTEE_A_READERS },
  { table: "awareness_reports", op: "insert", when: "status draft|submitted", allow: MANAGERS },
  { table: "awareness_reports", op: "update", when: "status draft|returned", allow: MANAGERS },
  {
    table: "awareness_reports",
    op: "update",
    when: "set status returned|accepted",
    allow: ["officer"],
    note: "guard trigger raises for committees",
  },
  { table: "awareness_reports", op: "update", when: "edit officer_notes", allow: ["officer"] },

  // announcements: sending, opening, replying and reminding go through database functions, so nobody writes these directly. push_devices is read by the server alone.
  { table: "announcements", op: "select", when: "published global", allow: SIGNED_IN },
  { table: "announcements", op: "select", when: "published committee", allow: COMMITTEE_A_READERS },
  { table: "announcement_recipients", op: "select", when: "own row", allow: SIGNED_IN },
  { table: "announcement_recipients", op: "select", when: "someone else's row", allow: MANAGERS },

  // finance_entries — 20261205192000_treasurer_finance.sql
  { table: "finance_entries", op: "select", allow: LEDGER_READERS },
  { table: "finance_entries", op: "insert", allow: LEDGER_WRITERS, note: "officers read only" },
  { table: "finance_entries", op: "update", allow: LEDGER_WRITERS },
  { table: "finance_entries", op: "delete", allow: LEDGER_WRITERS },

  // officer_invites
  { table: "officer_invites", op: "select", allow: ["officer"] },
  { table: "officer_invites", op: "insert", allow: ["officer"], note: "only through name_officer()" },
  { table: "officer_invites", op: "delete", when: "not used yet", allow: ["officer"] },

  // member_away and member_contacts: nobody reads or writes them directly. People go through my_standing(),
  // people_standing(), set_away() and note_contact(), checked in supabase/tests/taking_part.sql.

  // committee_invites
  { table: "committee_invites", op: "select", allow: MANAGERS },
  { table: "committee_invites", op: "insert", allow: MANAGERS },

  // audit_log
  { table: "audit_log", op: "select", allow: MANAGERS, note: "policy 'audit log read'; only the server adds to it, and no one may update or delete" },
  { table: "audit_log", op: "select", when: "ledger entry or its receipt", allow: LEDGER_READERS },
  { table: "audit_log", op: "select", when: "about yourself", allow: SIGNED_IN },
];

function key(rule: Rule): string {
  return `${rule.table}.${rule.op}${rule.when ? ` [${rule.when}]` : ""}`;
}

function rule(table: string, op: Op, when?: string): Rule {
  const found = RULES.find((r) => r.table === table && r.op === op && r.when === when);
  if (!found) throw new Error(`No rule for ${table}.${op}${when ? ` [${when}]` : ""}`);
  return found;
}

describe("RLS policy matrix (documented expectations)", () => {
  it.each(RULES.map((r) => [key(r), r] as const))(
    "%s lists only known actors and at least one allowed actor",
    (_name, r) => {
      expect(r.allow.length).toBeGreaterThan(0);
      for (const actor of r.allow) expect(ALL).toContain(actor);
    },
  );

  it("declares every rule at most once per table/op/condition", () => {
    const keys = RULES.map(key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("never lets anonymous visitors write anything (UC-X-04)", () => {
    expect(RULES.filter((r) => r.op !== "select" && r.allow.includes("anon"))).toEqual([]);
  });

  it("only exposes published events to anonymous visitors (UC-X-03)", () => {
    const anonEventReads = RULES.filter(
      (r) => r.table === "events" && r.op === "select" && r.allow.includes("anon"),
    );
    expect(anonEventReads.map((r) => r.when)).toEqual(["published"]);
    expect(rule("events", "select", "draft").allow).not.toContain("anon");
  });

  it("lets nobody write a certificate directly, not even an officer", () => {
    expect(RULES.filter((r) => r.table === "certificates" && r.op !== "select")).toEqual([]);
  });

  it("lets nobody write a semester or a calendar link directly", () => {
    const viaFunctions = ["committee_semesters", "calendar_feeds"];
    expect(RULES.filter((r) => viaFunctions.includes(r.table) && r.op !== "select")).toEqual([]);
  });

  it("never grants anon access to finance, reports, invites or audit tables", () => {
    const sensitive = new Set([
      "finance_entries",
      "awareness_reports",
      "officer_invites",
      "committee_invites",
      "audit_log",
      "certificates",
      "committee_semesters",
      "calendar_feeds",
      "activity_media",
      "outreach_visits",
      "outreach_contacts",
      "outreach_follow_ups",
    ]);
    expect(RULES.filter((r) => sensitive.has(r.table) && r.allow.includes("anon"))).toEqual([]);
  });

  it("lets nobody write judging directly, and only officers read it", () => {
    const judging = RULES.filter((r) => /^awareness_(judging|judges|scores|honours|results)$/.test(r.table));
    expect(judging).toHaveLength(5);
    for (const r of judging) expect([r.op, r.allow], key(r)).toEqual(["select", ["officer"]]);
  });

  it("reserves cycles, review transitions and review notes for officers (UC-X-05/06)", () => {
    for (const r of RULES.filter((x) => x.table === "awareness_cycles" && x.op !== "select")) {
      expect(r.allow, key(r)).toEqual(["officer"]);
    }
    expect(rule("awareness_reports", "update", "set status returned|accepted").allow).toEqual(["officer"]);
    expect(rule("awareness_reports", "update", "edit officer_notes").allow).toEqual(["officer"]);
  });

  it("keeps non-accepted reports private to managers (UC-M-08)", () => {
    const r = rule("awareness_reports", "select", "draft/submitted/returned");
    for (const a of ["anon", "member", "treasurer", "chair_other"] as Actor[]) {
      expect(r.allow, a).not.toContain(a);
    }
  });

  it("lets members read only accepted reports of their own committee", () => {
    expect(rule("awareness_reports", "select", "accepted").allow).toContain("member");
    expect(rule("awareness_reports", "select", "accepted").allow).not.toContain("chair_other");
    expect(rule("awareness_reports", "select", "accepted").allow).not.toContain("anon");
  });

  it("denies cross-tenant writes: another committee's chair is never an admin of committee A (UC-X-01/09)", () => {
    const committeeScoped = RULES.filter(
      (r) =>
        ["finance_entries", "committee_invites", "events", "awareness_reports"].includes(r.table) &&
        r.op !== "select",
    );
    for (const r of committeeScoped) expect(r.allow, key(r)).not.toContain("chair_other");
  });

  it("denies cross-tenant reads of finance for chair_other (UC-X-02)", () => {
    expect(rule("finance_entries", "select").allow).not.toContain("chair_other");
    expect(rule("finance_entries", "select").allow).not.toContain("member");
  });

  it("gives officers read-only access to finance (UC-O-07/08)", () => {
    expect(rule("finance_entries", "select").allow).toContain("officer");
    for (const op of ["insert", "update", "delete"] as Op[]) {
      expect(rule("finance_entries", op).allow, op).not.toContain("officer");
    }
  });

  it("lets treasurers read and write their own committee ledger (UC-T-01/02/04)", () => {
    for (const op of ["select", "insert", "update", "delete"] as Op[]) {
      expect(rule("finance_entries", op).allow, op).toContain("treasurer");
    }
  });

  it("denies plain members any finance write (UC-T-03)", () => {
    for (const op of ["insert", "update", "delete"] as Op[]) {
      expect(rule("finance_entries", op).allow, op).not.toContain("member");
    }
  });

  it("limits RSVP reads of other people's rows to managers (UC-X-08)", () => {
    expect(rule("event_rsvps", "select", "someone else's row").allow).toEqual(MANAGERS);
  });

  it("lets officers into every rule except own-row RSVPs and committee-only ledger writes", () => {
    for (const r of RULES) {
      if (r.table === "finance_entries" && r.op !== "select") {
        expect(r.allow, key(r)).not.toContain("officer");
      } else if (r.table.startsWith("outreach_")) {
        expect(r.allow, key(r)).not.toContain("officer");
      } else if (!r.when?.startsWith("own row")) {
        expect(r.allow, key(r)).toContain("officer");
      }
    }
  });
});
