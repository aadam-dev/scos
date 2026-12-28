import { describe, expect, it, vi } from "vitest";
import { audienceLabel, isOpen, myState, needsMyReply, percent, waitingFor } from "./announcements";
import { pushPayload } from "./push";

const now = new Date("2026-12-28T12:00:00Z");
const m = { ask: "coming" as const, happens_at: "2026-12-30T17:00:00Z", withdrawn_at: null };
const mine = { opened_at: null, reply: null, note: null, replied_at: null };

describe("messages", () => {
  it("takes replies until it starts or is withdrawn", () => {
    expect(isOpen(m, now)).toBe(true);
    expect(isOpen({ ...m, happens_at: "2026-12-28T11:59:00Z" }, now)).toBe(false);
    expect(isOpen({ ...m, withdrawn_at: "2026-12-28T10:00:00Z" }, now)).toBe(false);
    expect(isOpen({ ...m, ask: "none" }, now)).toBe(false);
  });
  it("asks only the people it was sent to, and only once", () => {
    expect(needsMyReply(m, mine, now)).toBe(true);
    expect(needsMyReply(m, null, now)).toBe(false);
    expect(needsMyReply(m, { ...mine, reply: "no", replied_at: "x" }, now)).toBe(false);
  });
  it("says what the reader has done", () => {
    expect(myState(m, mine, now)?.label).toBe("Reply needed");
    expect(myState(m, { ...mine, reply: "yes" }, now)?.label).toBe("You said yes");
    expect(myState({ ...m, ask: "none" }, mine, now)?.label).toBe("New");
    expect(myState({ ...m, ask: "none" }, { ...mine, opened_at: "x" }, now)).toBeNull();
  });
  it("counts who is left by what was asked", () => {
    const r = { sent: 10, opened: 7, replied: 4 };
    expect(waitingFor("none", r)).toBe(3);
    expect(waitingFor("coming", r)).toBe(6);
    expect(percent(0, 0)).toBe(0);
  });
  it("names the audience", () => {
    expect(audienceLabel({ scope: "global", audience: "committees", committee_ids: ["a"] })).toBe("1 committee");
    expect(audienceLabel({ scope: "committee", audience: "everyone", committee_ids: [] })).toBe("Our committee");
  });
});

describe("phone alerts", () => {
  const n = { title: "Hello", body: "x", href: "/announcements/1", tag: "t", unread: 3 };
  it("carries the count for the icon", () => expect(JSON.parse(pushPayload(n))).toMatchObject({ title: "Hello", href: "/announcements/1", unread: 3 }));
  it("only ever opens a page of SCOS", () => {
    for (const href of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", null]) expect(JSON.parse(pushPayload({ ...n, href })).href).toBe("/notifications");
  });
  it("stays under what push services accept", () => expect(pushPayload({ ...n, title: "a".repeat(5000), body: "b".repeat(9000) }).length).toBeLessThan(1000));
  it("sends nothing until keys are set", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "");
    const { sendPushes, pushKey } = await import("./push");
    expect(await sendPushes()).toBe(0);
    expect(pushKey()).toBeNull();
    vi.unstubAllEnvs();
  });
});
