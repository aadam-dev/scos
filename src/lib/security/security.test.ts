import { describe, expect, it } from "vitest";
import { buildCsp, securityHeaders } from "./csp";
import { cronAuthorized, hashMeetingCode, legacyMeetingCodeHash, meetingCodeMatches, safeEqual } from "./compare";
import { checkUpload, looksLike } from "./uploads";
import { knownMessage } from "@/lib/known-message";

describe("visit counts", () => {
  it("may be sent to the back office, and only there", () => {
    const connect = buildCsp({ isDev: false }).split("; ").find((d) => d.startsWith("connect-src"))!;
    expect(connect.split(" ")).toContain("https://aadambuilds.dev");
    expect(connect).not.toContain("localhost");
  });
});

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

describe("looksLike", () => {
  const bytes = (v: string | number[]) => (typeof v === "string" ? new TextEncoder().encode(v) : new Uint8Array(v));
  it("accepts real files", () => {
    expect(looksLike(bytes([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg")).toBe(true);
    expect(looksLike(bytes("%PDF-1.7"), "application/pdf")).toBe(true);
    expect(looksLike(bytes("RIFF0000WEBP"), "image/webp")).toBe(true);
    expect(looksLike(bytes("name,phone\nAma,1"), "text/csv")).toBe(true);
  });
  it("refuses a page or program dressed up as a photo or PDF", () => {
    for (const mime of ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf", "application/zip", "application/msword"]) {
      expect(looksLike(bytes("<html><script>alert(1)</script>"), mime), mime).toBe(false);
      expect(looksLike(bytes([]), mime), mime).toBe(false);
    }
  });
});

describe("knownMessage", () => {
  it("shows only sentences SCOS wrote", () => {
    expect(knownMessage("login", "Could not complete sign-in.")).toBe("Could not complete sign-in.");
    expect(knownMessage("login", "Your account is locked. Call 555 0100.")).toBeUndefined();
    expect(knownMessage("login", ["Could not complete sign-in."])).toBeUndefined();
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
