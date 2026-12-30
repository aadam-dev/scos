import { describe, expect, it } from "vitest";
import { APPS, viewerFrom } from "@/lib/apps";
import { attentionFrom, type AttentionFacts } from "@/lib/attention";
import { POSITION_KEYS } from "@/lib/positions";
import { JOBS, WHENS, jobTitle, jobsFor, missingJobs, roleKey } from "./duties";

const none: AttentionFacts = { openMeetings: [], invites: [], myLogsWithoutEvidence: 0, plans: [], orientationPending: false, quizPending: false, awareness: null, admin: null, finance: null, officer: null };

describe("who does what", () => {
  it("covers every role and position SCOS can give someone", () => {
    const keys = JOBS.map((j) => j.key);
    for (const k of ["member", "chair", "secretary", "officer", ...POSITION_KEYS.filter((p) => p !== "none")]) expect(keys, k).toContain(k);
  });

  it("only sends people to pages their job can open", () => {
    for (const job of JOBS) {
      const holder =
        job.key === "officer" ? { platform_role: "officer" } : job.key === "chair" || job.key === "secretary" ? { role: job.key } : { role: "member", position: job.key };
      const viewer = viewerFrom(holder, true);
      const open = new Set(APPS.filter((a) => a.visible(viewer)).flatMap((a) => a.destinations.filter((d) => d.visible?.(viewer) ?? true).map((d) => d.href)));
      for (const d of job.duties) {
        expect(WHENS).toContain(d.when);
        if (d.href && d.href !== "/contact") expect(open.has(d.href.split("?")[0]!), `${job.key}: ${d.title} → ${d.href}`).toBe(true);
      }
    }
  });

  it("gives someone every job they hold, and an officer only theirs", () => {
    expect(roleKey({ role: "chair", position: "treasurer" })).toBe("chair+treasurer+member");
    expect(jobTitle({ role: "chair", position: "treasurer" })).toBe("Chair and Treasurer");
    expect(jobsFor({ role: "chair", platform_role: "officer" }).map((j) => j.key)).toEqual(["officer"]);
    expect(jobTitle({ role: "member", position: "none" })).toBe("Member");
  });

  it("asks someone to read their role when it changes, and not before orientation", () => {
    expect(attentionFrom({ ...none, roleUnread: "Treasurer" })[0]).toMatchObject({ href: "/your-role", title: "Your role: Treasurer" });
    // High enough that a busy Home doesn't fold it away under "more".
    expect(attentionFrom({ ...none, roleUnread: "Chair", forms: { mine: [], toSign: 3, toConfirm: 0 }, finance: { withoutReceipt: 1 } })[0]!.id).toBe("your-role");
    expect(attentionFrom({ ...none, orientationPending: true, roleUnread: "Treasurer" }).map((n) => n.id)).toEqual(["orientation"]);
  });

  it("tells whoever runs the committee which job nobody has", () => {
    expect(missingJobs([{ role: "chair" }, { role: "member", position: "treasurer" }]).map((j) => j.key)).toEqual(["secretary"]);
    const admin = { requests: 0, logsToSend: 0, minutesOwed: [], minutesToSign: [], report: null, missing: [{ key: "secretary", why: "x" }] };
    expect(attentionFrom({ ...none, admin })[0]).toMatchObject({ title: "Your committee has no secretary", href: "/admin/members" });
  });

  it("puts what the chair wrote on the vice chair's Home", () => {
    const list = attentionFrom({ ...none, vice: { minutes: [{ id: "m", title: "June" }], report: { deadline: null } } });
    expect(list.map((n) => n.href)).toEqual(["/awareness/report", "/admin/meetings/m/minutes"]);
  });
});
