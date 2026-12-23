export type Repeat = "none" | "weekly" | "fortnightly" | "monthly";
export const MAX_OCCURRENCES = 12;

/**
 * The start/end instants of each occurrence. Weekly steps keep the clock time
 * in UTC (Accra has no daylight saving). Monthly keeps the day of the month,
 * or the month's last day when it is shorter.
 */
export function expandRepeat(startIso: string, endIso: string | null, repeat: Repeat, count: number): { start: string; end: string | null }[] {
  const n = repeat === "none" ? 1 : Math.max(1, Math.min(MAX_OCCURRENCES, Math.floor(count)));
  const start = new Date(startIso);
  const length = endIso ? new Date(endIso).getTime() - start.getTime() : null;
  const out: { start: string; end: string | null }[] = [];
  for (let i = 0; i < n; i++) {
    let s: Date;
    if (repeat === "monthly") {
      const y = start.getUTCFullYear();
      const mo = start.getUTCMonth() + i;
      const lastDay = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
      s = new Date(Date.UTC(y, mo, Math.min(start.getUTCDate(), lastDay), start.getUTCHours(), start.getUTCMinutes()));
    } else {
      const step = repeat === "weekly" ? 7 : repeat === "fortnightly" ? 14 : 0;
      s = new Date(start.getTime() + i * step * 86_400_000);
    }
    out.push({ start: s.toISOString(), end: length === null ? null : new Date(s.getTime() + length).toISOString() });
  }
  return out;
}
