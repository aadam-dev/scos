import { describe, expect, it } from "vitest";
import { buildCsp, securityHeaders } from "./csp";
import { cronAuthorized, hashMeetingCode, legacyMeetingCodeHash, meetingCodeMatches, safeEqual } from "./compare";
import { checkUpload } from "./uploads";

describe("safeEqual", () => {
  it("matches equal strings and rejects others", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual(null, "abc")).toBe(false);
  });
});

describe("meeting codes", () => {
  const meeting = "8f3c5a8e-0f0b-4a59-9c2a-5d4f0f1c2b3a";
  it("salts the hash with the meeting id", () => {
    expect(hashMeetingCode(meeting, "4821")).not.toBe(hashMeetingCode("other", "4821"));
    expect(meetingCodeMatches(meeting, "4821", hashMeetingCode(meeting, "4821"))).toBe(true);
    expect(meetingCodeMatches(meeting, "4822", hashMeetingCode(meeting, "4821"))).toBe(false);
  });
  it("still accepts hashes written before salting", () => {
    expect(meetingCodeMatches(meeting, "4821", legacyMeetingCodeHash("4821"))).toBe(true);
  });
  it("rejects empty input or no stored hash", () => {
    expect(meetingCodeMatches(meeting, "", hashMeetingCode(meeting, ""))).toBe(false);
    expect(meetingCodeMatches(meeting, "4821", null)).toBe(false);
  });
});

describe("cronAuthorized", () => {
  it("needs the configured secret", () => {
    process.env.CRON_SECRET = "s3cret";
    expect(cronAuthorized(new Request("http://x", { headers: { authorization: "Bearer s3cret" } }))).toBe(true);
    expect(cronAuthorized(new Request("http://x", { headers: { "x-scos-cron-secret": "s3cret" } }))).toBe(true);
    expect(cronAuthorized(new Request("http://x", { headers: { authorization: "Bearer nope" } }))).toBe(false);
    delete process.env.CRON_SECRET;
    expect(cronAuthorized(new Request("http://x", { headers: { authorization: "Bearer " } }))).toBe(false);
  });
});

describe("checkUpload", () => {
  it("takes the extension from the type, not the name", () => {
    const r = checkUpload({ name: "evil.php", size: 100, type: "image/png" }, "evidence");
    expect(r).toEqual({ ok: true, ext: "png", mime: "image/png" });
  });
  it("refuses unknown types, empty files and oversize files", () => {
    expect(checkUpload({ name: "a.html", size: 10, type: "text/html" }, "evidence").ok).toBe(false);
    expect(checkUpload({ name: "a.png", size: 10, type: "" }, "evidence").ok).toBe(false);
    expect(checkUpload({ name: "a.png", size: 0, type: "image/png" }, "image").ok).toBe(false);
    expect(checkUpload({ name: "a.png", size: 5 * 1024 * 1024, type: "image/png" }, "image").ok).toBe(false);
  });
});

describe("security headers", () => {
  it("refuses framing and limits connections to known services", () => {
    const csp = buildCsp({ isDev: false, supabaseUrl: "https://abc.supabase.co", livekitUrl: "wss://scos.livekit.cloud" });
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("https://abc.supabase.co");
    expect(csp).toContain("wss://abc.supabase.co");
    expect(csp).toContain("wss://scos.livekit.cloud");
    expect(csp).not.toContain("unsafe-eval");
    const keys = securityHeaders({ isDev: false }).map((h) => h.key);
    expect(keys).toEqual(expect.arrayContaining(["X-Frame-Options", "Strict-Transport-Security", "Permissions-Policy"]));
  });
});
