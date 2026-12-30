import { createHash, timingSafeEqual } from "crypto";

/** Constant-time string comparison. Lengths are hashed first so they don't leak either. */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb) && a.length === b.length;
}

/** Capitals don't matter: phones add them by themselves. Codes are salted with the meeting id so a hash can't be reused across meetings. */
export function hashMeetingCode(meetingId: string, code: string): string {
  return createHash("sha256").update(`${meetingId}:${code.trim().toLowerCase()}`).digest("hex");
}

/** Hashes written before salting (unsalted sha256 of the code). Read-only compatibility. */
export function legacyMeetingCodeHash(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

export function meetingCodeMatches(meetingId: string, input: string, storedHash: string | null): boolean {
  if (!storedHash || !input) return false;
  return safeEqual(hashMeetingCode(meetingId, input), storedHash) || safeEqual(legacyMeetingCodeHash(input), storedHash);
}

/** Bearer or header secret check for cron and webhook-style routes. */
export function cronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET || process.env.SCOS_CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("x-scos-cron-secret");
  const bearer = request.headers.get("authorization");
  return safeEqual(header, secret) || safeEqual(bearer, `Bearer ${secret}`);
}
