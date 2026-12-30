import { describe, expect, it } from "vitest";
import { draftDescription, exactHours, formStage } from "./service-form";
import { signatureFrom } from "./signature";

const png = (w: number, h: number) => {
  const head = Buffer.alloc(200);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(head);
  head.write("IHDR", 12, "latin1");
  head.writeUInt32BE(w, 16);
  head.writeUInt32BE(h, 20);
  return head.toString("base64");
};

describe("supervisor form", () => {
  it("writes the job description from the logs, biggest kind first, and never too long", () => {
    expect(draftDescription([{ kind: "Flyer drop", minutes: 180 }, { kind: "Jummah booth", minutes: 600 }, { kind: "Flyer drop", minutes: 45 }], "Accra SC")).toBe("Volunteer with Accra SC. Work done: Jummah booth (10 h) and Flyer drop (3.75 h).");
    expect(draftDescription([], "Accra SC")).toBe("");
    expect(draftDescription(Array.from({ length: 40 }, (_, i) => ({ kind: `Kind ${i} ${"x".repeat(200)}`, minutes: 60 })), "Accra SC").length).toBeLessThanOrEqual(1200);
  });

  it("states hours exactly", () => {
    expect(exactHours(645)).toBe("10.75");
    expect(exactHours(600)).toBe("10");
  });

  it("does not call hours approved until someone else has confirmed", () => {
    expect(formStage({ status: "accepted", confirmed_at: null }).label).toBe("Approval to confirm");
    expect(formStage({ status: "accepted", confirmed_at: "2026-12-30" }).label).toBe("Approved by IOU");
  });
});

describe("signature", () => {
  it("takes a small PNG, with or without its prefix", () => {
    expect(signatureFrom(`data:image/png;base64,${png(900, 300)}`)).toBe(png(900, 300));
    expect(signatureFrom(png(400, 100))).not.toBeNull();
  });
  it("refuses anything else", () => {
    expect(signatureFrom("")).toBeNull();
    expect(signatureFrom(Buffer.from(`<svg onload="alert(1)">${"x".repeat(200)}</svg>`).toString("base64"))).toBeNull();
    expect(signatureFrom(png(60_000, 60_000))).toBeNull();
    expect(signatureFrom(png(900, 300) + "A".repeat(300_000))).toBeNull();
  });
});
