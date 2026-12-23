/** Times are stored in UTC and shown in the meeting's time zone. */
export const DEFAULT_TIMEZONE = "Africa/Accra";

function offsetMinutes(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - utcMs) / 60_000);
}

/** "2027-01-14T18:30" read as a wall-clock time in `timeZone` → ISO UTC. */
export function localInputToUtc(value: string, timeZone: string = DEFAULT_TIMEZONE): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const naive = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // Two passes settle the offset around daylight-saving changes.
  let utc = naive - offsetMinutes(naive, timeZone) * 60_000;
  utc = naive - offsetMinutes(utc, timeZone) * 60_000;
  return new Date(utc).toISOString();
}

/** ISO UTC → "2027-01-14T18:30" in `timeZone`, for a datetime-local input. */
export function utcToLocalInput(iso: string, timeZone: string = DEFAULT_TIMEZONE): string {
  const ms = new Date(iso).getTime();
  return new Date(ms + offsetMinutes(ms, timeZone) * 60_000).toISOString().slice(0, 16);
}

export function formatMeetingTime(startIso: string, endIso: string | null, timeZone: string = DEFAULT_TIMEZONE): string {
  const day = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" });
  const start = new Date(startIso);
  const label = `${day.format(start)}, ${clock.format(start)}`;
  return endIso ? `${label}–${clock.format(new Date(endIso))}` : label;
}

/** Calendar day key (YYYY-MM-DD) of an instant in `timeZone`. */
export function dayKey(iso: string, timeZone: string = DEFAULT_TIMEZONE): string {
  return utcToLocalInput(iso, timeZone).slice(0, 10);
}
