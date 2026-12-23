/**
 * When to remind someone about a task with a target date. Pure, so the daily job
 * and the tests agree. Dates are calendar days ("YYYY-MM-DD") in the committee's
 * day; the job passes today's date.
 *
 * Reminders: two days before, on the day, the first day overdue, then every 7 days
 * while it stays overdue. Never twice on one day.
 */
export type DueStage = "soon" | "today" | "overdue";

const DAY = 86_400_000;
const toDay = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);

export function daysUntil(targetDate: string, today: string): number {
  return toDay(targetDate) - toDay(today);
}

export function dueReminder(targetDate: string | null, today: string, lastRemindedOn: string | null): DueStage | null {
  if (!targetDate) return null;
  if (lastRemindedOn === today) return null;
  const left = daysUntil(targetDate, today);
  if (left === 2) return "soon";
  if (left === 0) return "today";
  if (left < 0) {
    const late = -left;
    if (late === 1) return "overdue";
    // Weekly after that, or straight away if the first overdue reminder was missed.
    if (!lastRemindedOn || daysUntil(lastRemindedOn, today) <= -7) return "overdue";
    return null;
  }
  return null;
}

/** "Due in 2 days", "Due today", "3 days overdue". */
export function dueLabel(targetDate: string, today: string): string {
  const left = daysUntil(targetDate, today);
  if (left === 0) return "due today";
  if (left === 1) return "due tomorrow";
  if (left > 1) return `due in ${left} days`;
  return left === -1 ? "1 day overdue" : `${-left} days overdue`;
}

/** Committee-local calendar date for an instant, e.g. Africa/Accra. */
export function localDate(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}
