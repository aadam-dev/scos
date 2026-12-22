/** Reminder days before an Awareness deadline, and the wording for each. */
export const REMINDER_DAYS = [14, 7, 2, 0] as const;

export function effectiveDeadline(cycleDeadline: string | null, override: string | null): string | null {
  return override ?? cycleDeadline;
}

/** Whole days from `now` until the deadline (negative once it has passed), in UTC days. */
export function daysUntil(deadlineIso: string, now = new Date()): number {
  const day = 24 * 60 * 60 * 1000;
  const d = new Date(deadlineIso);
  const a = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const b = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((a - b) / day);
}

/** The reminder due today, if any. -1 means "overdue", sent once on the first day late. */
export function reminderDue(deadlineIso: string, now = new Date()): number | null {
  const days = daysUntil(deadlineIso, now);
  if ((REMINDER_DAYS as readonly number[]).includes(days)) return days;
  if (days === -1) return -1;
  return null;
}
