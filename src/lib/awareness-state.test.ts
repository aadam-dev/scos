import { describe, expect, it } from "vitest";
import {
  allowedTransitions,
  assertTransition,
  AWARENESS_STATUSES,
  canActorTransition,
  canTransition,
  isEditableByCommittee,
  isLate,
  isTerminal,
  requiresOfficerNote,
  type AwarenessReportStatus,
} from "./awareness-state";

describe("awareness report state machine", () => {
  it("allows draft → submitted", () => {
    expect(canTransition("draft", "submitted")).toBe(true);
  });

  it("allows submitted → returned or accepted", () => {
    expect(canTransition("submitted", "returned")).toBe(true);
    expect(canTransition("submitted", "accepted")).toBe(true);
  });

  it("allows returned → submitted (resubmission)", () => {
    expect(canTransition("returned", "submitted")).toBe(true);
  });

  it("blocks accepted → anything", () => {
    expect(canTransition("accepted", "draft")).toBe(false);
    expect(() => assertTransition("accepted", "submitted")).toThrow(/Invalid/);
  });

  it("walks the full happy path with a return in the middle", () => {
    const path: AwarenessReportStatus[] = [
      "draft",
      "submitted",
      "returned",
      "submitted",
      "accepted",
    ];
    for (let i = 0; i < path.length - 1; i++) {
      expect(() => assertTransition(path[i], path[i + 1])).not.toThrow();
    }
  });

  it("rejects skipping review: draft → accepted and draft → returned", () => {
    expect(canTransition("draft", "accepted")).toBe(false);
    expect(canTransition("draft", "returned")).toBe(false);
  });

  it("rejects self-transitions and backwards moves", () => {
    for (const s of AWARENESS_STATUSES) expect(canTransition(s, s)).toBe(false);
    expect(canTransition("submitted", "draft")).toBe(false);
    expect(canTransition("returned", "accepted")).toBe(false);
  });

  it("lists allowed transitions and terminal states", () => {
    expect(allowedTransitions("submitted").sort()).toEqual(["accepted", "returned"]);
    expect(isTerminal("accepted")).toBe(true);
    expect(isTerminal("draft")).toBe(false);
  });

  it("returns a copy so callers cannot mutate the table", () => {
    allowedTransitions("draft").push("accepted");
    expect(canTransition("draft", "accepted")).toBe(false);
  });
});

describe("actor permissions", () => {
  it("lets committees submit but not review", () => {
    expect(canActorTransition("committee", "draft", "submitted")).toBe(true);
    expect(canActorTransition("committee", "returned", "submitted")).toBe(true);
    expect(canActorTransition("committee", "submitted", "accepted")).toBe(false);
    expect(canActorTransition("committee", "submitted", "returned")).toBe(false);
  });

  it("lets officers return and accept submitted reports", () => {
    expect(canActorTransition("officer", "submitted", "returned")).toBe(true);
    expect(canActorTransition("officer", "submitted", "accepted")).toBe(true);
  });

  it("still blocks officers from illegal moves", () => {
    expect(canActorTransition("officer", "draft", "accepted")).toBe(false);
    expect(canActorTransition("officer", "accepted", "returned")).toBe(false);
  });

  it("only lets committees edit draft or returned reports", () => {
    expect(isEditableByCommittee("draft")).toBe(true);
    expect(isEditableByCommittee("returned")).toBe(true);
    expect(isEditableByCommittee("submitted")).toBe(false);
    expect(isEditableByCommittee("accepted")).toBe(false);
  });

  it("requires an officer note when returning", () => {
    expect(requiresOfficerNote("returned")).toBe(true);
    expect(requiresOfficerNote("accepted")).toBe(false);
  });
});

describe("deadlines", () => {
  it("detects late submissions", () => {
    expect(isLate("2000-01-01T00:00:00.000Z", new Date("2020-01-01"))).toBe(true);
    expect(isLate("2099-01-01T00:00:00.000Z", new Date("2020-01-01"))).toBe(false);
  });

  it("treats the exact deadline instant as on time", () => {
    const d = "2026-12-31T23:59:59.000Z";
    expect(isLate(d, new Date(d))).toBe(false);
    expect(isLate(d, new Date("2027-01-01T00:00:00.000Z"))).toBe(true);
  });
});
