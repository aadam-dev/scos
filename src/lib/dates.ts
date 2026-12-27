/** Dates as people read them, in the committee's time zone (Ghana unless told otherwise). */
const TZ = "Africa/Accra";
const DAY = 86_400_000;

/** A date-only value ("2026-12-05") is that calendar day everywhere; anything else is an instant. */
const at = (v: string | Date) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00Z`) : new Date(v));

export const shortDate = (v: string | Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: TZ }).format(at(v));
export const longDate = (v: string | Date) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: TZ }).format(at(v));
/** "5 December 2026", for documents. */
export const plainDate = (v: string | Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: TZ }).format(at(v));
export const dayTime = (v: string | Date) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(at(v));
export const monthName = (v: string | Date) => new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: TZ }).format(at(v));

const dayNumber = (d: Date) => Math.floor(d.getTime() / DAY);
/** Whole days from now to `v`: 0 today, negative in the past. */
export const daysTo = (v: string | Date, now = new Date()) => dayNumber(at(v)) - dayNumber(now);

/** "today", "tomorrow", "in 5 days", "3 days ago", then the date itself. */
export function whenText(v: string | Date, now = new Date()) {
  const n = daysTo(v, now);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  if (n > 1 && n <= 14) return `in ${n} days`;
  if (n < -1 && n >= -14) return `${-n} days ago`;
  return shortDate(v);
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** 7.5 h reads "7.5", 8 h reads "8". */
export const hours = (minutes: number) => (minutes / 60).toLocaleString("en-GB", { maximumFractionDigits: 1 });
